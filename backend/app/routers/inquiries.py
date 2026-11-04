"""Buyer inquiries: a buyer asks a cooperative about one listing, and the cooperative answers by email.

Buyers never see farmers or phone numbers. The cooperative sees the buyer's name and email, because
that is how it replies. The system itself sends no email.
"""
import logging
import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.database import get_db
from app.errors import FieldError
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.email import send_notice

router = APIRouter(tags=["inquiries"])
BUYER = require_role("BUYER")
STAFF = require_role("OPERATOR", "ADMIN")
ANY = require_role("OPERATOR", "ADMIN", "BUYER")
audit = logging.getLogger("kilimosmart.security")
MAX_OPEN_PER_LISTING = 3  # a buyer cannot flood one cooperative with repeat questions

_SELECT = """
SELECT i.inquiry_id, i.listing_id, i.volume_kg, i.message, i.status, i.created_at,
       cr.crop_code, cr.crop_name, c.name AS cooperative_name, c.cooperative_id, g.county_name,
       l.volume_kg AS listing_volume_kg, l.asking_price_ssp_per_kg, l.status AS listing_status,
       u.full_name AS buyer_name, u.email AS buyer_email,
       d.decision, d.reason AS decision_reason, d.decided_at
FROM buyer_inquiries i
JOIN market_listings l ON l.listing_id = i.listing_id
JOIN crops cr ON cr.crop_id = l.crop_id
JOIN cooperatives c ON c.cooperative_id = l.cooperative_id
JOIN geographic_regions g ON g.region_id = c.region_id
JOIN users u ON u.user_id = i.buyer_user_id
LEFT JOIN inquiry_decisions d ON d.inquiry_id = i.inquiry_id
"""


class InquiryIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(..., max_length=500)
    volume_kg: float | None = Field(None, gt=0, le=1_000_000)

    @field_validator("message")
    @classmethod
    def _message(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Write a short message for the cooperative.")
        return v


class InquiryPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["NEW", "HANDLED"]


def _shape(row: sqlite3.Row, user: UserOut) -> dict:
    d = dict(row)
    if user.role == "BUYER":  # a buyer sees their own question and the listing, nothing about anyone else
        d.pop("buyer_name"); d.pop("buyer_email"); d.pop("cooperative_id")
    return d


@router.post("/api/v1/listings/{listing_id}/inquiries", status_code=status.HTTP_201_CREATED)
def ask(listing_id: int, body: InquiryIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(BUYER)):
    listing = conn.execute("SELECT listing_id, volume_kg, status FROM market_listings WHERE listing_id = ?", (listing_id,)).fetchone()
    if listing is None or listing["status"] not in ("AVAILABLE", "RESERVED"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    if listing["status"] != "AVAILABLE":
        raise HTTPException(status.HTTP_409_CONFLICT, "This listing is reserved for another buyer right now.")
    if body.volume_kg is not None and body.volume_kg > listing["volume_kg"]:
        raise FieldError("volume_kg", f"Ask for no more than the {listing['volume_kg']:g} kg available.")
    open_now = conn.execute("SELECT COUNT(*) FROM buyer_inquiries WHERE listing_id = ? AND buyer_user_id = ? AND status = 'NEW'",
                            (listing_id, user.user_id)).fetchone()[0]
    if open_now >= MAX_OPEN_PER_LISTING:
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have several questions waiting on this listing. Wait for the cooperative to reply.")
    cur = conn.execute("INSERT INTO buyer_inquiries(listing_id, buyer_user_id, volume_kg, message) VALUES (?, ?, ?, ?)",
                       (listing_id, user.user_id, body.volume_kg, body.message))
    conn.commit()
    audit.info("inquiry_sent inquiry=%s listing=%s by_buyer=%s", cur.lastrowid, listing_id, user.user_id)
    return _shape(conn.execute(_SELECT + " WHERE i.inquiry_id = ?", (cur.lastrowid,)).fetchone(), user)


@router.get("/api/v1/inquiries")
def list_inquiries(conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(ANY)):
    where, params = "", []
    if user.role == "BUYER":
        where, params = " WHERE i.buyer_user_id = ?", [user.user_id]
    elif user.role == "OPERATOR":
        where, params = " WHERE l.cooperative_id = ?", [user.cooperative_id]
    rows = conn.execute(_SELECT + where + " ORDER BY (i.status = 'NEW') DESC, i.created_at DESC, i.inquiry_id DESC", params).fetchall()
    return [_shape(r, user) for r in rows]


@router.patch("/api/v1/inquiries/{inquiry_id}")
def update_inquiry(inquiry_id: int, body: InquiryPatch, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    row = conn.execute(_SELECT + " WHERE i.inquiry_id = ?", (inquiry_id,)).fetchone()
    if row is None or (user.role == "OPERATOR" and row["cooperative_id"] != user.cooperative_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Inquiry not found.")
    conn.execute("UPDATE buyer_inquiries SET status = ? WHERE inquiry_id = ?", (body.status, inquiry_id))
    conn.commit()
    audit.info("inquiry_%s inquiry=%s by_user=%s", body.status.lower(), inquiry_id, user.user_id)
    return _shape(conn.execute(_SELECT + " WHERE i.inquiry_id = ?", (inquiry_id,)).fetchone(), user)


class DecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: str = Field("", max_length=200)

    @field_validator("reason")
    @classmethod
    def _reason(cls, v: str) -> str:
        return v.strip()


def _decide(conn: sqlite3.Connection, inquiry_id: int, user: UserOut, decision: str, reason: str) -> dict:
    row = conn.execute(_SELECT + " WHERE i.inquiry_id = ?", (inquiry_id,)).fetchone()
    if row is None or (user.role == "OPERATOR" and row["cooperative_id"] != user.cooperative_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Inquiry not found.")
    if row["decision"] is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This offer already has an answer.")
    if row["status"] != "NEW":
        raise HTTPException(status.HTTP_409_CONFLICT, "This inquiry is already marked handled.")
    if decision == "ACCEPTED":
        if row["listing_status"] != "AVAILABLE":
            raise HTTPException(status.HTTP_409_CONFLICT, "The listing is no longer available, so this offer cannot be accepted.")
        conn.execute("UPDATE market_listings SET status = 'RESERVED' WHERE listing_id = ?", (row["listing_id"],))
    conn.execute("INSERT INTO inquiry_decisions(inquiry_id, decision, reason, decided_by_user_id) VALUES (?, ?, ?, ?)", (inquiry_id, decision, reason, user.user_id))
    conn.execute("UPDATE buyer_inquiries SET status = 'HANDLED' WHERE inquiry_id = ?", (inquiry_id,))
    conn.commit()
    audit.info("inquiry_%s inquiry=%s listing=%s by_user=%s", decision.lower(), inquiry_id, row["listing_id"], user.user_id)
    what = f"{row['crop_name']} from {row['cooperative_name']}"
    if decision == "ACCEPTED":
        send_notice(row["buyer_email"], "Your offer was accepted",
                    f"{row['cooperative_name']} accepted your offer on {what}. The listing is reserved for you. The cooperative will contact you at this email address." + (f" Note: {reason}" if reason else ""))
    else:
        send_notice(row["buyer_email"], "Your offer was declined",
                    f"{row['cooperative_name']} could not accept your offer on {what}." + (f" Reason: {reason}" if reason else "") + " You can look at other listings in KilimoSmart.")
    return _shape(conn.execute(_SELECT + " WHERE i.inquiry_id = ?", (inquiry_id,)).fetchone(), user)


@router.post("/api/v1/inquiries/{inquiry_id}/accept")
def accept(inquiry_id: int, body: DecisionIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    """Accept a buyer's offer: the listing is reserved for them and they are told by email."""
    return _decide(conn, inquiry_id, user, "ACCEPTED", body.reason)


@router.post("/api/v1/inquiries/{inquiry_id}/decline")
def decline(inquiry_id: int, body: DecisionIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    return _decide(conn, inquiry_id, user, "DECLINED", body.reason)
