import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from app.database import get_db
from app.errors import FieldError
from app.schemas.node import NodeCreatedOut, NodeIn, NodeKeyOut, NodeOut, NodePatch, ReadingOut
from app.schemas.user import UserOut
from app.security.node_keys import generate_node_key, hash_node_key
from app.services.auth_service import require_role
from app.services.scope import crop_id_for

router = APIRouter(prefix="/api/v1/nodes", tags=["nodes"])
STAFF = require_role("OPERATOR", "ADMIN")

_SELECT = """
SELECT n.node_id, n.device_uid, n.farmer_id, f.full_name AS farmer_name, f.cooperative_id, g.county_name,
       cr.crop_code, cr.crop_name, n.status,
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
            "INSERT INTO sensor_nodes(device_uid, node_key_hash, farmer_id, crop_id) VALUES (?, ?, ?, ?)",
            (body.device_uid, hash_node_key(key), body.farmer_id, crop_id),
        )
    except sqlite3.IntegrityError:
        raise HTTPException(status.HTTP_409_CONFLICT, "A field node with this device ID already exists.")
    conn.commit()
    return {**dict(_in_scope(conn, user, cur.lastrowid)), "node_key": key}


@router.patch("/{node_id}", response_model=NodeOut)
def update_node(node_id: int, body: NodePatch, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    _in_scope(conn, user, node_id)
    conn.execute("UPDATE sensor_nodes SET status = ? WHERE node_id = ?", (body.status, node_id))
    conn.commit()
    return dict(_in_scope(conn, user, node_id))


@router.post("/{node_id}/rotate-key", response_model=NodeKeyOut)
def rotate_key(node_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    node = _in_scope(conn, user, node_id)
    key = generate_node_key()
    conn.execute("UPDATE sensor_nodes SET node_key_hash = ? WHERE node_id = ?", (hash_node_key(key), node_id))
    conn.commit()
    return {"node_id": node_id, "device_uid": node["device_uid"], "node_key": key}


@router.delete("/{node_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_node(node_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    _in_scope(conn, user, node_id)
    if conn.execute("SELECT 1 FROM telemetry_readings WHERE node_id = ? LIMIT 1", (node_id,)).fetchone():
        raise HTTPException(status.HTTP_409_CONFLICT, "This node has readings on record. Set it to inactive instead.")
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
