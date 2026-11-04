"""The wanted board: a buyer says what they are looking for, and cooperatives see it beside their own stock.

Buyers see only their own requests. Operators and administrators see every open request with the buyer's
name and email (to reply, as with inquiries). An operator also sees how many kilograms of the same crop
their own cooperative has available, so a good match is easy to spot. No farmer or phone number is involved.
"""
import logging
import sqlite3
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.database import get_db
from app.errors import FieldError
from app.schemas.user import UserOut
from app.services.auth_service import require_role

router = APIRouter(prefix="/api/v1/buyer-requests", tags=["buyer-requests"])
BUYER = require_role("BUYER")
ANY = require_role("OPERATOR", "ADMIN", "BUYER")
audit = logging.getLogger("kilimosmart.security")
MAX_OPEN = 5  # open requests one buyer may have at once

_SELECT = """
SELECT r.request_id, r.volume_kg, r.max_price_ssp_per_kg, r.needed_by, r.note, r.status, r.created_at,
       cr.crop_code, cr.crop_name, g.county_name, u.full_name AS buyer_name, u.email AS buyer_email
FROM buyer_requests r
JOIN crops cr ON cr.crop_id = r.crop_id
LEFT JOIN geographic_regions g ON g.region_id = r.region_id
JOIN users u ON u.user_id = r.buyer_user_id
"""


class RequestIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    crop_code: str = Field(..., pattern=r"^[A-Z_]{3,30}$")
    county_name: str | None = Field(None, max_length=60)
    volume_kg: float = Field(..., gt=0, le=1_000_000)
    max_price_ssp_per_kg: float | None = Field(None, gt=0, le=1_000_000)
    needed_by: date
    note: str = Field("", max_length=200)

    @field_validator("note")
    @classmethod
    def _note(cls, v: str) -> str:
        return v.strip()


class RequestPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["OPEN", "CLOSED"]


def _shape(conn: sqlite3.Connection, row: sqlite3.Row, user: UserOut) -> dict:
    d = dict(row)
    if user.role == "BUYER":
        d.pop("buyer_name"); d.pop("buyer_email")
    elif user.role == "OPERATOR":
        # How much of this crop the operator's own cooperative has on offer, in the county asked for (or anywhere).
        mine = conn.execute(
            "SELECT COALESCE(SUM(l.volume_kg), 0) FROM market_listings l "
            "JOIN cooperatives c ON c.cooperative_id = l.cooperative_id "
            "JOIN geographic_regions g ON g.region_id = c.region_id JOIN crops cr ON cr.crop_id = l.crop_id "
            "WHERE l.cooperative_id = ? AND l.status = 'AVAILABLE' AND cr.crop_code = ? AND (? IS NULL OR g.county_name = ?)",
            (user.cooperative_id, d["crop_code"], d["county_name"], d["county_name"])).fetchone()[0]
        d["my_matching_volume_kg"] = mine
    return d


@router.post("", status_code=status.HTTP_201_CREATED)
def post_request(body: RequestIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(BUYER)):
    crop = conn.execute("SELECT crop_id FROM crops WHERE crop_code = ?", (body.crop_code,)).fetchone()
    if crop is None:
        raise FieldError("crop_code", "Choose one of the crops in the list.")
    region_id = None
    if body.county_name:
        reg = conn.execute("SELECT region_id FROM geographic_regions WHERE county_name = ?", (body.county_name,)).fetchone()
        if reg is None:
            raise FieldError("county_name", "Choose one of the counties in the list.")
        region_id = reg["region_id"]
    today = date.today()
    if body.needed_by < today:
        raise FieldError("needed_by", "Choose today or a later date.")
    if body.needed_by > today + timedelta(days=365):
        raise FieldError("needed_by", "Choose a date within the next year.")
    open_now = conn.execute("SELECT COUNT(*) FROM buyer_requests WHERE buyer_user_id = ? AND status = 'OPEN'", (user.user_id,)).fetchone()[0]
    if open_now >= MAX_OPEN:
        raise HTTPException(status.HTTP_409_CONFLICT, f"You already have {MAX_OPEN} open requests. Close one before posting another.")
    cur = conn.execute(
        "INSERT INTO buyer_requests(buyer_user_id, crop_id, region_id, volume_kg, max_price_ssp_per_kg, needed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (user.user_id, crop["crop_id"], region_id, body.volume_kg, body.max_price_ssp_per_kg, body.needed_by.isoformat(), body.note))
    conn.commit()
    audit.info("buyer_request_posted request=%s by_buyer=%s", cur.lastrowid, user.user_id)
    return _shape(conn, conn.execute(_SELECT + " WHERE r.request_id = ?", (cur.lastrowid,)).fetchone(), user)


@router.get("")
def list_requests(conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(ANY)):
    where, params = " WHERE r.status = 'OPEN'", []
    if user.role == "BUYER":
        where, params = " WHERE r.buyer_user_id = ?", [user.user_id]
    rows = conn.execute(_SELECT + where + " ORDER BY (r.status = 'OPEN') DESC, r.needed_by, r.request_id DESC", params).fetchall()
    return [_shape(conn, r, user) for r in rows]


@router.patch("/{request_id}")
def update_request(request_id: int, body: RequestPatch, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(BUYER)):
    row = conn.execute("SELECT buyer_user_id, status FROM buyer_requests WHERE request_id = ?", (request_id,)).fetchone()
    if row is None or row["buyer_user_id"] != user.user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found.")
    if body.status == "OPEN" and row["status"] == "CLOSED":
        open_now = conn.execute("SELECT COUNT(*) FROM buyer_requests WHERE buyer_user_id = ? AND status = 'OPEN'", (user.user_id,)).fetchone()[0]
        if open_now >= MAX_OPEN:
            raise HTTPException(status.HTTP_409_CONFLICT, f"You already have {MAX_OPEN} open requests. Close one first.")
    conn.execute("UPDATE buyer_requests SET status = ? WHERE request_id = ?", (body.status, request_id))
    conn.commit()
    audit.info("buyer_request_%s request=%s by_buyer=%s", body.status.lower(), request_id, user.user_id)
    return _shape(conn, conn.execute(_SELECT + " WHERE r.request_id = ?", (request_id,)).fetchone(), user)
