"""Staff-chosen bulk texts: tell farmers a buyer wants their crop, and send the weekly price text."""
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field

from app.database import get_db
from app.errors import FieldError
from app.schemas.user import UserOut
from app.services import broadcast
from app.services.auth_service import require_role
from app.services.scope import create_scope, read_scope
from app.services.sms import SmsProvider, get_sms_provider

router = APIRouter(prefix="/api/v1/broadcasts", tags=["broadcasts"])
STAFF = require_role("OPERATOR", "ADMIN")


class DemandIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: int = Field(..., gt=0)
    cooperative_id: int | None = Field(None, gt=0)
    preview: bool = True


class PricesIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    cooperative_id: int | None = Field(None, gt=0)
    preview: bool = True


@router.post("/demand")
def demand(body: DemandIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF), provider: SmsProvider = Depends(get_sms_provider)):
    """Text the cooperative's farmers who grow the crop that a buyer wants. The buyer is never named.

    With preview true (the default) nothing is sent: the reply says how many farmers would get it and what it says.
    """
    coop = create_scope(conn, user, body.cooperative_id)
    req = conn.execute("SELECT r.*, cr.crop_name FROM buyer_requests r JOIN crops cr ON cr.crop_id = r.crop_id WHERE r.request_id = ?", (body.request_id,)).fetchone()
    if req is None or req["status"] != "OPEN":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That request is not open.")
    region = conn.execute("SELECT region_id FROM cooperatives WHERE cooperative_id = ?", (coop,)).fetchone()["region_id"]
    if req["region_id"] is not None and req["region_id"] != region:
        raise FieldError("request_id", "This request is for another county.")
    return broadcast.send_demand(conn, provider, req, req["crop_name"], coop, user.user_id, body.preview)


@router.post("/prices")
def prices(body: PricesIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF), provider: SmsProvider = Depends(get_sms_provider)):
    """Send the weekly price text to farmers who turned it on. Each farmer gets at most one every six days."""
    coop = create_scope(conn, user, body.cooperative_id)
    return broadcast.send_prices(conn, provider, coop, user.user_id, body.preview)


@router.get("/history")
def history(cooperative_id: int | None = Query(None, gt=0), conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    coop = read_scope(user, cooperative_id)
    rows = conn.execute(
        "SELECT o.kind, DATE(o.created_at) AS day, COUNT(*) AS texts, SUM(o.status = 'SENT') AS sent, SUM(o.status = 'FAILED') AS failed "
        "FROM outbound_texts o" + (" WHERE o.cooperative_id = ?" if coop is not None else "") +
        " GROUP BY o.kind, DATE(o.created_at) ORDER BY day DESC, o.kind LIMIT 30", [coop] if coop is not None else []).fetchall()
    return [dict(r) for r in rows]
