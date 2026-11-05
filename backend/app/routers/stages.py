"""Growth stages and planting dates.

Stages are entered by the administrator from the cooperative's own guide; the system ships none. A rule can then
carry a different threshold for one stage. Operators record when each farmer planted, so the system knows the stage.
"""
import logging
import sqlite3
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.database import get_db
from app.errors import FieldError
from app.schemas.node import CROP_CODE
from app.schemas.rule import threshold_problem
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.scope import crop_id_for
from app.services.stages import current_stage, days_since_planting

router = APIRouter(prefix="/api/v1", tags=["stages"])
STAFF = require_role("OPERATOR", "ADMIN")
ADMIN = require_role("ADMIN")
audit = logging.getLogger("kilimosmart.security")


class StageIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    crop_code: str
    stage_name: str = Field(..., min_length=2, max_length=40)
    from_day: int = Field(..., ge=0, le=400)
    to_day: int = Field(..., ge=0, le=400)
    source_note: str = Field("", max_length=300)

    @field_validator("crop_code")
    @classmethod
    def _crop(cls, v: str) -> str:
        if not CROP_CODE.match(v):
            raise ValueError("Choose a crop from the list.")
        return v

    @field_validator("stage_name", "source_note")
    @classmethod
    def _trim(cls, v: str) -> str:
        return v.strip()


class OverrideIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rule_id: int = Field(..., gt=0)
    stage_id: int = Field(..., gt=0)
    threshold: float = Field(..., allow_inf_nan=False)


class PlantingIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    farmer_id: int = Field(..., gt=0)
    crop_code: str
    planted_on: date

    @field_validator("crop_code")
    @classmethod
    def _crop(cls, v: str) -> str:
        if not CROP_CODE.match(v):
            raise ValueError("Choose a crop from the list.")
        return v


@router.get("/stages")
def list_stages(conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(STAFF)):
    stages = [dict(r) for r in conn.execute(
        "SELECT s.stage_id, cr.crop_code, cr.crop_name, s.stage_name, s.from_day, s.to_day, s.source_note "
        "FROM crop_stages s JOIN crops cr ON cr.crop_id = s.crop_id ORDER BY cr.crop_code, s.from_day")]
    overrides = [dict(r) for r in conn.execute(
        "SELECT o.rule_id, o.stage_id, o.threshold, r.metric, r.operator, r.severity FROM rule_stage_overrides o "
        "JOIN alert_rules r ON r.rule_id = o.rule_id ORDER BY o.rule_id, o.stage_id")]
    return {"stages": stages, "overrides": overrides}


@router.post("/stages", status_code=status.HTTP_201_CREATED)
def create_stage(body: StageIn, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(ADMIN)):
    if body.to_day < body.from_day:
        raise FieldError("to_day", "The last day must not be before the first day.")
    crop_id = crop_id_for(conn, body.crop_code)
    clash = conn.execute("SELECT stage_name FROM crop_stages WHERE crop_id = ? AND NOT (to_day < ? OR from_day > ?)",
                         (crop_id, body.from_day, body.to_day)).fetchone()
    if clash:
        raise FieldError("from_day", f"These days overlap the stage “{clash['stage_name']}”.")
    try:
        cur = conn.execute("INSERT INTO crop_stages(crop_id, stage_name, from_day, to_day, source_note) VALUES (?, ?, ?, ?, ?)",
                           (crop_id, body.stage_name, body.from_day, body.to_day, body.source_note))
    except sqlite3.IntegrityError:
        raise HTTPException(status.HTTP_409_CONFLICT, "This crop already has a stage with that name.")
    conn.commit()
    audit.info("stage_created stage=%s by_admin=%s", cur.lastrowid, admin.user_id)
    return {"stage_id": cur.lastrowid}


@router.delete("/stages/{stage_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_stage(stage_id: int, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(ADMIN)):
    if conn.execute("SELECT 1 FROM crop_stages WHERE stage_id = ?", (stage_id,)).fetchone() is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Stage not found.")
    conn.execute("DELETE FROM crop_stages WHERE stage_id = ?", (stage_id,))  # its overrides go with it
    conn.commit()
    audit.info("stage_deleted stage=%s by_admin=%s", stage_id, admin.user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/stages/overrides")
def set_override(body: OverrideIn, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(ADMIN)):
    rule = conn.execute("SELECT rule_id, crop_id, metric FROM alert_rules WHERE rule_id = ?", (body.rule_id,)).fetchone()
    stage = conn.execute("SELECT stage_id, crop_id FROM crop_stages WHERE stage_id = ?", (body.stage_id,)).fetchone()
    if rule is None:
        raise FieldError("rule_id", "Choose a rule from the list.")
    if stage is None or stage["crop_id"] != rule["crop_id"]:
        raise FieldError("stage_id", "Choose a stage of the same crop as the rule.")
    problem = threshold_problem(rule["metric"], body.threshold)
    if problem:
        raise FieldError("threshold", problem)
    conn.execute("INSERT INTO rule_stage_overrides(rule_id, stage_id, threshold) VALUES (?, ?, ?) "
                 "ON CONFLICT(rule_id, stage_id) DO UPDATE SET threshold = excluded.threshold", (body.rule_id, body.stage_id, body.threshold))
    conn.commit()
    audit.info("stage_override_set rule=%s stage=%s by_admin=%s", body.rule_id, body.stage_id, admin.user_id)
    return {"rule_id": body.rule_id, "stage_id": body.stage_id, "threshold": body.threshold}


@router.delete("/stages/overrides/{rule_id}/{stage_id}", status_code=status.HTTP_204_NO_CONTENT)
def clear_override(rule_id: int, stage_id: int, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(ADMIN)):
    conn.execute("DELETE FROM rule_stage_overrides WHERE rule_id = ? AND stage_id = ?", (rule_id, stage_id))
    conn.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _planting_rows(conn: sqlite3.Connection, user: UserOut, farmer_id: int | None) -> list[dict]:
    where, params = [], []
    if user.role == "OPERATOR":
        where.append("f.cooperative_id = ?")
        params.append(user.cooperative_id)
    if farmer_id:
        where.append("p.farmer_id = ?")
        params.append(farmer_id)
    rows = conn.execute(
        "SELECT p.planting_id, p.farmer_id, f.full_name AS farmer_name, p.crop_id, cr.crop_code, cr.crop_name, p.planted_on "
        "FROM plantings p JOIN farmers f ON f.farmer_id = p.farmer_id JOIN crops cr ON cr.crop_id = p.crop_id"
        + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY f.full_name, cr.crop_code", params).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["days_since_planting"] = days_since_planting(d["planted_on"])
        st = current_stage(conn, d["farmer_id"], d.pop("crop_id"))
        d["stage_name"] = st["stage_name"] if st else None
        out.append(d)
    return out


@router.get("/plantings")
def list_plantings(farmer_id: int | None = None, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    return _planting_rows(conn, user, farmer_id)


@router.put("/plantings")
def set_planting(body: PlantingIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    farmer = conn.execute("SELECT cooperative_id FROM farmers WHERE farmer_id = ?", (body.farmer_id,)).fetchone()
    if farmer is None or (user.role == "OPERATOR" and farmer["cooperative_id"] != user.cooperative_id):
        raise FieldError("farmer_id", "Choose a farmer from your cooperative.")
    if body.planted_on > date.today():
        raise FieldError("planted_on", "The planting date cannot be in the future.")
    if (date.today() - body.planted_on).days > 400:
        raise FieldError("planted_on", "That date is more than a year ago. Check it.")
    crop_id = crop_id_for(conn, body.crop_code)
    conn.execute("INSERT INTO plantings(farmer_id, crop_id, planted_on) VALUES (?, ?, ?) "
                 "ON CONFLICT(farmer_id, crop_id) DO UPDATE SET planted_on = excluded.planted_on",
                 (body.farmer_id, crop_id, body.planted_on.isoformat()))
    conn.commit()
    return _planting_rows(conn, user, body.farmer_id)


@router.delete("/plantings/{planting_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_planting(planting_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    row = conn.execute("SELECT f.cooperative_id FROM plantings p JOIN farmers f ON f.farmer_id = p.farmer_id WHERE p.planting_id = ?", (planting_id,)).fetchone()
    if row is None or (user.role == "OPERATOR" and row["cooperative_id"] != user.cooperative_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Planting not found.")
    conn.execute("DELETE FROM plantings WHERE planting_id = ?", (planting_id,))
    conn.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
