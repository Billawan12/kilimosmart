"""Field reports (what people saw in the soil) and the call list (alerts staff deliver by phone)."""
import logging
import sqlite3
from datetime import datetime, timezone
from statistics import mean
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.database import get_db
from app.errors import FieldError
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.scope import read_scope
from app.services.soil_reports import needs_attention, nearest_node_reading, save_report

router = APIRouter(prefix="/api/v1", tags=["fieldwork"])
STAFF = require_role("OPERATOR", "ADMIN")
audit = logging.getLogger("kilimosmart.security")


class ReportIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    farmer_id: int = Field(..., gt=0)
    soil_state: Literal["DRY", "OK", "WET"] | None = None
    moisture_percentage: float | None = Field(None, ge=0, le=100, allow_inf_nan=False)
    note: str = Field("", max_length=200)

    @model_validator(mode="after")
    def _something_seen(self):
        if self.soil_state is None and self.moisture_percentage is None:
            raise ValueError("Choose dry, fine or wet, or enter a moisture number.")
        return self


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


@router.get("/field-reports")
def list_reports(cooperative_id: int | None = Query(None, gt=0), limit: int = Query(100, ge=1, le=500),
                 conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    """Recent reports, newest first, each with the nearest node reading, and a summary of how well they agree."""
    coop = read_scope(user, cooperative_id)
    rows = conn.execute(
        "SELECT r.report_id, r.farmer_id, f.full_name AS farmer_name, r.soil_state, r.moisture_percentage, r.source, r.note, r.recorded_at "
        "FROM field_reports r JOIN farmers f ON f.farmer_id = r.farmer_id"
        + (" WHERE r.cooperative_id = ?" if coop is not None else "") + " ORDER BY r.recorded_at DESC, r.report_id DESC LIMIT ?",
        ([coop] if coop is not None else []) + [limit]).fetchall()
    out, gaps = [], []
    for r in rows:
        d = dict(r)
        d["needs_attention"] = needs_attention(conn, d["farmer_id"], d["soil_state"], d["moisture_percentage"])
        near = nearest_node_reading(conn, d["farmer_id"], d["recorded_at"])
        d["node"] = near
        if near and d["moisture_percentage"] is not None:
            d["difference"] = round(d["moisture_percentage"] - near["node_moisture"], 1)
            gaps.append(abs(d["difference"]))
        out.append(d)
    summary = {"reports": len(out), "needing_attention": sum(1 for d in out if d["needs_attention"]), "compared": len(gaps),
               "mean_absolute_difference": round(mean(gaps), 1) if gaps else None}
    return {"summary": summary, "reports": out}


@router.post("/field-reports", status_code=status.HTTP_201_CREATED)
def create_report(body: ReportIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    farmer = conn.execute("SELECT cooperative_id FROM farmers WHERE farmer_id = ?", (body.farmer_id,)).fetchone()
    if farmer is None or (user.role == "OPERATOR" and farmer["cooperative_id"] != user.cooperative_id):
        raise FieldError("farmer_id", "Choose a farmer from your cooperative.")
    rid = save_report(conn, body.farmer_id, farmer["cooperative_id"], body.soil_state, body.moisture_percentage, "OPERATOR", _now(), user.user_id, body.note.strip())
    conn.commit()
    return {"report_id": rid, "needs_attention": needs_attention(conn, body.farmer_id, body.soil_state, body.moisture_percentage)}


@router.get("/calls")
def list_calls(status_: Literal["OPEN", "DONE"] = Query("OPEN", alias="status"), cooperative_id: int | None = Query(None, gt=0),
               conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    """Alerts for farmers who cannot read texts. Staff phone the farmer and read out the message."""
    coop = read_scope(user, cooperative_id)
    rows = conn.execute(
        "SELECT c.call_id, c.farmer_id, f.full_name AS farmer_name, f.phone_number, f.preferred_language, c.script, c.status, c.created_at, c.done_at "
        "FROM call_tasks c JOIN farmers f ON f.farmer_id = c.farmer_id WHERE c.status = ?"
        + (" AND c.cooperative_id = ?" if coop is not None else "") + " ORDER BY c.created_at, c.call_id LIMIT 200",
        [status_] + ([coop] if coop is not None else [])).fetchall()
    return [dict(r) for r in rows]


@router.post("/calls/{call_id}/done")
def mark_called(call_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    row = conn.execute("SELECT cooperative_id, status FROM call_tasks WHERE call_id = ?", (call_id,)).fetchone()
    if row is None or (user.role == "OPERATOR" and row["cooperative_id"] != user.cooperative_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Call not found.")
    if row["status"] == "DONE":
        raise HTTPException(status.HTTP_409_CONFLICT, "This call is already marked done.")
    conn.execute("UPDATE call_tasks SET status = 'DONE', done_at = datetime('now'), done_by_user_id = ? WHERE call_id = ?", (user.user_id, call_id))
    conn.commit()
    return {"call_id": call_id, "status": "DONE"}
