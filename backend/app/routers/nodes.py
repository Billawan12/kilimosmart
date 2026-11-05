import logging
import sqlite3
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from pydantic import BaseModel, ConfigDict, Field

from app.config import get_settings
from app.database import get_db
from app.errors import FieldError
from app.schemas.node import NodeCreatedOut, NodeIn, NodeKeyOut, NodeOut, NodePatch, ReadingOut
from app.schemas.user import UserOut
from app.security.node_keys import generate_node_key, hash_node_key
from app.services.auth_service import require_role
from app.routers.telemetry import store_reading
from app.services.drill import SCENARIOS, drill_values
from app.services.rules_engine import OPS, VALUE_COLUMN
from app.services.scope import crop_id_for
from app.services.sms import SmsProvider, get_sms_provider

router = APIRouter(prefix="/api/v1/nodes", tags=["nodes"])
STAFF = require_role("OPERATOR", "ADMIN")
audit = logging.getLogger("kilimosmart.security")

_SELECT = """
SELECT n.node_id, n.device_uid, n.farmer_id, f.full_name AS farmer_name, f.cooperative_id, g.county_name,
       cr.crop_code, cr.crop_name, n.status, n.site_name,
       (SELECT COUNT(*) FROM node_farmers nf WHERE nf.node_id = n.node_id) AS covered_farmers,
       r.recorded_at AS last_reading_at,
       r.soil_moisture_percentage AS last_soil_moisture_percentage,
       r.ambient_temperature_c AS last_ambient_temperature_c,
       r.agronomic_index AS last_agronomic_index
FROM sensor_nodes n
JOIN farmers f ON f.farmer_id = n.farmer_id
JOIN cooperatives c ON c.cooperative_id = f.cooperative_id
JOIN geographic_regions g ON g.region_id = c.region_id
JOIN crops cr ON cr.crop_id = n.crop_id
LEFT JOIN telemetry_readings r ON r.reading_id = (
    SELECT reading_id FROM telemetry_readings WHERE node_id = n.node_id ORDER BY recorded_at DESC, reading_id DESC LIMIT 1)
"""


def _in_scope(conn: sqlite3.Connection, user: UserOut, node_id: int) -> sqlite3.Row:
    row = conn.execute(_SELECT + " WHERE n.node_id = ?", (node_id,)).fetchone()
    if row is None or (user.role == "OPERATOR" and row["cooperative_id"] != user.cooperative_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Field node not found.")
    return row


@router.get("", response_model=list[NodeOut])
def list_nodes(
    farmer_id: int | None = Query(None, gt=0),
    status_: str | None = Query(None, alias="status", pattern="^(ACTIVE|INACTIVE)$"),
    conn: sqlite3.Connection = Depends(get_db),
    user: UserOut = Depends(STAFF),
):
    where, params = [], []
    if user.role == "OPERATOR":
        where.append("f.cooperative_id = ?")
        params.append(user.cooperative_id)
    if farmer_id:
        where.append("n.farmer_id = ?")
        params.append(farmer_id)
    if status_:
        where.append("n.status = ?")
        params.append(status_)
    sql = _SELECT + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY n.device_uid"
    return [dict(r) for r in conn.execute(sql, params).fetchall()]


@router.post("", response_model=NodeCreatedOut, status_code=status.HTTP_201_CREATED)
def register_node(body: NodeIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    farmer = conn.execute("SELECT cooperative_id FROM farmers WHERE farmer_id = ?", (body.farmer_id,)).fetchone()
    if farmer is None or (user.role == "OPERATOR" and farmer["cooperative_id"] != user.cooperative_id):
        raise FieldError("farmer_id", "Choose a farmer from your cooperative.")
    crop_id = crop_id_for(conn, body.crop_code)
    key = generate_node_key()
    try:
        cur = conn.execute(
            "INSERT INTO sensor_nodes(device_uid, node_key_hash, farmer_id, crop_id, site_name) VALUES (?, ?, ?, ?, ?)",
            (body.device_uid, hash_node_key(key), body.farmer_id, crop_id, body.site_name.strip()),
        )
    except sqlite3.IntegrityError:
        raise HTTPException(status.HTTP_409_CONFLICT, "A field node with this device ID already exists.")
    conn.commit()
    return {**dict(_in_scope(conn, user, cur.lastrowid)), "node_key": key}


@router.patch("/{node_id}", response_model=NodeOut)
def update_node(node_id: int, body: NodePatch, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    _in_scope(conn, user, node_id)
    if body.status is not None:
        conn.execute("UPDATE sensor_nodes SET status = ? WHERE node_id = ?", (body.status, node_id))
    if body.site_name is not None:
        conn.execute("UPDATE sensor_nodes SET site_name = ? WHERE node_id = ?", (body.site_name.strip(), node_id))
    conn.commit()
    return dict(_in_scope(conn, user, node_id))


@router.post("/{node_id}/rotate-key", response_model=NodeKeyOut)
def rotate_key(node_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    node = _in_scope(conn, user, node_id)
    key = generate_node_key()
    conn.execute("UPDATE sensor_nodes SET node_key_hash = ? WHERE node_id = ?", (hash_node_key(key), node_id))
    conn.commit()
    audit.info("node_key_rotated node=%s by_user=%s", node["device_uid"], user.user_id)
    return {"node_id": node_id, "device_uid": node["device_uid"], "node_key": key}


@router.delete("/{node_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_node(node_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    _in_scope(conn, user, node_id)
    if conn.execute("SELECT 1 FROM telemetry_readings WHERE node_id = ? LIMIT 1", (node_id,)).fetchone():
        raise HTTPException(status.HTTP_409_CONFLICT, "This node has readings on record. Set it to inactive instead.")
    conn.execute("DELETE FROM node_farmers WHERE node_id = ?", (node_id,))
    conn.execute("DELETE FROM sensor_nodes WHERE node_id = ?", (node_id,))
    conn.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{node_id}/readings", response_model=list[ReadingOut])
def node_readings(node_id: int, limit: int = Query(100, ge=1, le=1000), conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    _in_scope(conn, user, node_id)
    rows = conn.execute(
        "SELECT reading_id, soil_moisture_percentage, ambient_temperature_c, agronomic_index, recorded_at "
        "FROM telemetry_readings WHERE node_id = ? ORDER BY recorded_at DESC, reading_id DESC LIMIT ?",
        (node_id, limit),
    ).fetchall()
    return [dict(r) for r in rows]


class CoverageIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    farmer_ids: list[int] = Field(..., max_length=100)


def _covered(conn: sqlite3.Connection, node_id: int) -> list[dict]:
    return [dict(r) for r in conn.execute(
        "SELECT f.farmer_id, f.full_name, f.phone_number FROM node_farmers nf JOIN farmers f ON f.farmer_id = nf.farmer_id "
        "WHERE nf.node_id = ? ORDER BY f.full_name", (node_id,))]


@router.get("/coverage")
def coverage(unit_cost: float | None = Query(None, ge=0, le=1_000_000_000), conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    """How many farmers the stations cover, and what one sensor per farmer would cost against shared stations.

    The system knows no sensor prices. The cost appears only when the caller types a unit cost.
    """
    where, params = ("WHERE f.cooperative_id = ?", [user.cooperative_id]) if user.role == "OPERATOR" else ("", [])
    farmers = conn.execute(f"SELECT COUNT(*) FROM farmers f {where}", params).fetchone()[0]
    stations = conn.execute(f"SELECT COUNT(*) FROM sensor_nodes n JOIN farmers f ON f.farmer_id = n.farmer_id {where}" + (" AND" if where else " WHERE") + " n.status = 'ACTIVE'", params).fetchone()[0]
    covered = conn.execute(
        f"SELECT COUNT(*) FROM (SELECT n.farmer_id AS fid FROM sensor_nodes n JOIN farmers f ON f.farmer_id = n.farmer_id {where}"
        f"{' AND' if where else ' WHERE'} n.status = 'ACTIVE' UNION SELECT nf.farmer_id FROM node_farmers nf JOIN sensor_nodes n ON n.node_id = nf.node_id "
        f"JOIN farmers f ON f.farmer_id = nf.farmer_id {where}{' AND' if where else ' WHERE'} n.status = 'ACTIVE')", params + params).fetchone()[0]
    out = {"farmers": farmers, "active_stations": stations, "farmers_covered": covered,
           "farmers_per_station": round(covered / stations, 1) if stations else None, "unit_cost": unit_cost,
           "cost_one_per_farmer": None, "cost_shared_stations": None, "saving": None}
    if unit_cost is not None:
        out["cost_one_per_farmer"] = round(unit_cost * farmers, 2)
        out["cost_shared_stations"] = round(unit_cost * stations, 2)
        out["saving"] = round(unit_cost * (farmers - stations), 2)
    return out


@router.get("/{node_id}/farmers")
def node_farmers(node_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    node = _in_scope(conn, user, node_id)
    return {"host": {"farmer_id": node["farmer_id"], "full_name": node["farmer_name"]}, "covered": _covered(conn, node_id)}


@router.put("/{node_id}/farmers")
def set_node_farmers(node_id: int, body: CoverageIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    """Choose which other farmers this station covers. They get the station's alerts. Replaces the earlier list."""
    node = _in_scope(conn, user, node_id)
    ids = sorted({i for i in body.farmer_ids if i != node["farmer_id"]})
    for fid in ids:
        row = conn.execute("SELECT cooperative_id FROM farmers WHERE farmer_id = ?", (fid,)).fetchone()
        if row is None or row["cooperative_id"] != node["cooperative_id"]:
            raise FieldError("farmer_ids", "Choose farmers from the same cooperative as the station.")
    conn.execute("DELETE FROM node_farmers WHERE node_id = ?", (node_id,))
    conn.executemany("INSERT INTO node_farmers(node_id, farmer_id) VALUES (?, ?)", [(node_id, i) for i in ids])
    conn.commit()
    audit.info("node_coverage_set node=%s farmers=%s by_user=%s", node["device_uid"], len(ids), user.user_id)
    return {"host": {"farmer_id": node["farmer_id"], "full_name": node["farmer_name"]}, "covered": _covered(conn, node_id)}


class DrillIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    scenario: Literal["NORMAL", "DRY_SPELL", "HEAT_WAVE", "LOW_NUTRIENTS"]


@router.get("/drill/scenarios")
def drill_scenarios(_: UserOut = Depends(STAFF)):
    return [{"scenario": k, "description": v} for k, v in SCENARIOS.items()]


@router.post("/{node_id}/drill", status_code=status.HTTP_201_CREATED)
def run_drill(node_id: int, body: DrillIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF),
              provider: SmsProvider = Depends(get_sms_provider)):
    """Send one simulated reading for this node through the real pipeline and report what happened."""
    node = _in_scope(conn, user, node_id)
    if node["status"] != "ACTIVE":
        raise HTTPException(status.HTTP_409_CONFLICT, "This node is switched off. Set it active before running a drill.")
    crop_id = crop_id_for(conn, node["crop_code"])
    soil, temp, index = drill_values(conn, crop_id, body.scenario)
    stamp = datetime.now(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")
    if conn.execute("SELECT 1 FROM telemetry_readings WHERE node_id = ? AND recorded_at = ?", (node_id, stamp)).fetchone():
        raise HTTPException(status.HTTP_409_CONFLICT, "A reading for this second already exists. Wait a moment and run it again.")
    result = store_reading(conn, node_id, soil, temp, index, stamp, provider, get_settings())
    sent = []
    for a in result["alerts"]:
        row = conn.execute("SELECT phone_number, body, status FROM sms_messages WHERE sms_id = ?", (a["sms_id"],)).fetchone()
        sent.append({**a, "body": row["body"], "phone_number": row["phone_number"]})
    # Rules the reading broke that sent nothing because the same rule already texted this farmer recently.
    values = {"SOIL_MOISTURE": soil, "TEMPERATURE": temp, "AGRONOMIC_INDEX": index}
    fired = {a["rule_id"] for a in result["alerts"]}
    held = sum(1 for r in conn.execute("SELECT rule_id, metric, operator, threshold FROM alert_rules WHERE crop_id = ? AND is_active = 1", (crop_id,))
               if r["rule_id"] not in fired and OPS[r["operator"]](values[r["metric"]], r["threshold"]))
    audit.info("drill_run node=%s scenario=%s by_user=%s alerts=%s held_back=%s", node["device_uid"], body.scenario, user.user_id, len(sent), held)
    return {"scenario": body.scenario, "reading_id": result["reading_id"], "recorded_at": stamp, "soil_moisture_percentage": soil,
            "ambient_temperature_c": temp, "agronomic_index": index, "alerts": sent, "held_back_by_cooldown": held}
