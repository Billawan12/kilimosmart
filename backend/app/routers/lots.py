"""Lots and reservations.

An operator groups several of the cooperative's AVAILABLE listings of one crop into a lot. A buyer asks to reserve
part of it. The cooperative confirms or declines. A request nobody answers lapses by itself after 48 hours, so
stock is never held by someone who has gone quiet. No money moves here: this records agreement, not payment.
"""
import logging
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.database import get_db
from app.errors import FieldError
from app.schemas.node import CROP_CODE
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.scope import create_scope, crop_id_for, read_scope

router = APIRouter(prefix="/api/v1", tags=["lots"])
STAFF = require_role("OPERATOR", "ADMIN")
BUYER = require_role("BUYER")
ANY = require_role("OPERATOR", "ADMIN", "BUYER")
audit = logging.getLogger("kilimosmart.security")
RESERVATION_HOURS = 48


class LotIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    crop_code: str
    title: str = Field(..., min_length=2, max_length=80)
    listing_ids: list[int] = Field(..., min_length=2, max_length=50)
    cooperative_id: int | None = Field(None, gt=0)

    @field_validator("crop_code")
    @classmethod
    def _crop(cls, v: str) -> str:
        if not CROP_CODE.match(v):
            raise ValueError("Choose a crop from the list.")
        return v

    @field_validator("title")
    @classmethod
    def _trim(cls, v: str) -> str:
        return v.strip()


class ReserveIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    volume_kg: float = Field(..., gt=0, le=1_000_000)


class DecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: str = Field(..., pattern="^(CONFIRMED|DECLINED)$")


def expire_stale(conn: sqlite3.Connection) -> int:
    """Lapse every pending reservation whose time is up. Called before anything reads or changes reservations."""
    n = conn.execute("UPDATE reservations SET status = 'EXPIRED' WHERE status = 'PENDING' AND expires_at <= datetime('now')").rowcount
    if n:
        conn.commit()
    return n


def _lot_row(conn: sqlite3.Connection, lot_id: int) -> dict | None:
    r = conn.execute(
        "SELECT l.lot_id, l.cooperative_id, c.name AS cooperative_name, g.county_name, cr.crop_code, cr.crop_name, l.title, l.status, l.created_at, "
        "COALESCE(SUM(m.volume_kg), 0) AS total_kg, "
        "CASE WHEN SUM(m.volume_kg) > 0 THEN ROUND(SUM(m.volume_kg * m.asking_price_ssp_per_kg) / SUM(m.volume_kg), 2) END AS average_price_ssp_per_kg, "
        "COUNT(m.listing_id) AS listing_count "
        "FROM lots l JOIN cooperatives c ON c.cooperative_id = l.cooperative_id JOIN geographic_regions g ON g.region_id = c.region_id "
        "JOIN crops cr ON cr.crop_id = l.crop_id LEFT JOIN lot_items i ON i.lot_id = l.lot_id LEFT JOIN market_listings m ON m.listing_id = i.listing_id "
        "WHERE l.lot_id = ? GROUP BY l.lot_id", (lot_id,)).fetchone()
    if r is None:
        return None
    d = dict(r)
    held = conn.execute("SELECT status, COALESCE(SUM(volume_kg), 0) FROM reservations WHERE lot_id = ? AND status IN ('PENDING', 'CONFIRMED') GROUP BY status", (lot_id,)).fetchall()
    by = {row[0]: row[1] for row in held}
    d["confirmed_kg"], d["pending_kg"] = by.get("CONFIRMED", 0.0), by.get("PENDING", 0.0)
    d["remaining_kg"] = round(max(d["total_kg"] - d["confirmed_kg"] - d["pending_kg"], 0), 3)
    return d


def _visible_lot_ids(conn: sqlite3.Connection, user: UserOut) -> list[int]:
    coop = read_scope(user)
    sql = "SELECT lot_id FROM lots"
    params: list = []
    if user.role == "BUYER":
        sql += " WHERE status = 'OPEN'"
    elif coop is not None:
        sql += " WHERE cooperative_id = ?"
        params.append(coop)
    return [r[0] for r in conn.execute(sql + " ORDER BY lot_id DESC", params)]


@router.get("/lots")
def list_lots(conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(ANY)):
    expire_stale(conn)
    out = []
    for lid in _visible_lot_ids(conn, user):
        d = _lot_row(conn, lid)
        if user.role == "BUYER":
            d["my_reservations"] = [dict(r) for r in conn.execute(
                "SELECT reservation_id, volume_kg, status, expires_at FROM reservations WHERE lot_id = ? AND buyer_user_id = ? ORDER BY reservation_id DESC", (lid, user.user_id))]
        else:
            d["items"] = [dict(r) for r in conn.execute(
                "SELECT m.listing_id, m.volume_kg, m.asking_price_ssp_per_kg, f.full_name AS farmer_name FROM lot_items i "
                "JOIN market_listings m ON m.listing_id = i.listing_id LEFT JOIN farmers f ON f.farmer_id = m.farmer_id WHERE i.lot_id = ? ORDER BY m.listing_id", (lid,))]
        out.append(d)
    return out


@router.post("/lots", status_code=status.HTTP_201_CREATED)
def create_lot(body: LotIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    coop = create_scope(conn, user, body.cooperative_id)
    crop_id = crop_id_for(conn, body.crop_code)
    ids = sorted(set(body.listing_ids))
    if len(ids) < 2:
        raise FieldError("listing_ids", "Choose at least two different listings.")
    for lid in ids:
        m = conn.execute("SELECT cooperative_id, crop_id, status FROM market_listings WHERE listing_id = ?", (lid,)).fetchone()
        if m is None or m["cooperative_id"] != coop:
            raise FieldError("listing_ids", "Choose listings from your cooperative.")
        if m["crop_id"] != crop_id:
            raise FieldError("listing_ids", "Every listing in a lot must be the same crop.")
        if m["status"] != "AVAILABLE":
            raise FieldError("listing_ids", "Only available listings can go in a lot.")
        if conn.execute("SELECT 1 FROM lot_items WHERE listing_id = ?", (lid,)).fetchone():
            raise FieldError("listing_ids", "One of these listings is already in a lot.")
    cur = conn.execute("INSERT INTO lots(cooperative_id, crop_id, title, created_by_user_id) VALUES (?, ?, ?, ?)", (coop, crop_id, body.title, user.user_id))
    conn.executemany("INSERT INTO lot_items(lot_id, listing_id) VALUES (?, ?)", [(cur.lastrowid, i) for i in ids])
    conn.commit()
    audit.info("lot_created lot=%s listings=%s by_user=%s", cur.lastrowid, len(ids), user.user_id)
    return _lot_row(conn, cur.lastrowid)


def _own_lot(conn: sqlite3.Connection, user: UserOut, lot_id: int) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM lots WHERE lot_id = ?", (lot_id,)).fetchone()
    if row is None or (user.role == "OPERATOR" and row["cooperative_id"] != user.cooperative_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lot not found.")
    return row


@router.delete("/lots/{lot_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_lot(lot_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    expire_stale(conn)
    _own_lot(conn, user, lot_id)
    if conn.execute("SELECT 1 FROM reservations WHERE lot_id = ? AND status IN ('PENDING', 'CONFIRMED')", (lot_id,)).fetchone():
        raise HTTPException(status.HTTP_409_CONFLICT, "This lot has reservations that are waiting or confirmed. Answer or cancel them first.")
    conn.execute("DELETE FROM reservations WHERE lot_id = ?", (lot_id,))
    conn.execute("DELETE FROM lot_items WHERE lot_id = ?", (lot_id,))
    conn.execute("DELETE FROM lots WHERE lot_id = ?", (lot_id,))
    conn.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/lots/{lot_id}/reservations", status_code=status.HTTP_201_CREATED)
def reserve(lot_id: int, body: ReserveIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(BUYER)):
    expire_stale(conn)
    lot = _lot_row(conn, lot_id)
    if lot is None or lot["status"] != "OPEN":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This lot is not open.")
    if body.volume_kg > lot["remaining_kg"]:
        raise FieldError("volume_kg", f"Only {lot['remaining_kg']:g} kg of this lot is still free.")
    if conn.execute("SELECT 1 FROM reservations WHERE lot_id = ? AND buyer_user_id = ? AND status = 'PENDING'", (lot_id, user.user_id)).fetchone():
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have a request waiting on this lot. Cancel it first to change the amount.")
    cur = conn.execute("INSERT INTO reservations(lot_id, buyer_user_id, volume_kg, expires_at) VALUES (?, ?, ?, datetime('now', ?))",
                       (lot_id, user.user_id, body.volume_kg, f"+{RESERVATION_HOURS} hours"))
    conn.commit()
    return dict(conn.execute("SELECT reservation_id, lot_id, volume_kg, status, expires_at FROM reservations WHERE reservation_id = ?", (cur.lastrowid,)).fetchone())


@router.get("/reservations")
def list_reservations(conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(ANY)):
    expire_stale(conn)
    where, params = [], []
    if user.role == "BUYER":
        where.append("r.buyer_user_id = ?")
        params.append(user.user_id)
    elif user.role == "OPERATOR":
        where.append("l.cooperative_id = ?")
        params.append(user.cooperative_id)
    sql = ("SELECT r.reservation_id, r.lot_id, l.title AS lot_title, cr.crop_name, c.name AS cooperative_name, r.volume_kg, r.status, r.expires_at, r.created_at, "
           "u.full_name AS buyer_name, u.email AS buyer_email FROM reservations r JOIN lots l ON l.lot_id = r.lot_id JOIN crops cr ON cr.crop_id = l.crop_id "
           "JOIN cooperatives c ON c.cooperative_id = l.cooperative_id JOIN users u ON u.user_id = r.buyer_user_id"
           + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY r.reservation_id DESC LIMIT 200")
    rows = [dict(r) for r in conn.execute(sql, params)]
    if user.role == "BUYER":  # a buyer needs no one's contact details, including their own echoed back
        for r in rows:
            r.pop("buyer_name"), r.pop("buyer_email")
    return rows


def _reservation(conn: sqlite3.Connection, rid: int) -> sqlite3.Row:
    row = conn.execute("SELECT r.*, l.cooperative_id FROM reservations r JOIN lots l ON l.lot_id = r.lot_id WHERE r.reservation_id = ?", (rid,)).fetchone()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reservation not found.")
    return row


@router.post("/reservations/{reservation_id}/decision")
def decide(reservation_id: int, body: DecisionIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    expire_stale(conn)
    r = _reservation(conn, reservation_id)
    if user.role == "OPERATOR" and r["cooperative_id"] != user.cooperative_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reservation not found.")
    if r["status"] == "EXPIRED":
        raise HTTPException(status.HTTP_409_CONFLICT, "This request lapsed because it was not answered in time. The buyer can ask again.")
    if r["status"] != "PENDING":
        raise HTTPException(status.HTTP_409_CONFLICT, "This request has already been dealt with.")
    conn.execute("UPDATE reservations SET status = ?, decided_by_user_id = ?, decided_at = datetime('now') WHERE reservation_id = ?",
                 (body.decision, user.user_id, reservation_id))
    lot = _lot_row(conn, r["lot_id"])
    if body.decision == "CONFIRMED" and lot["remaining_kg"] <= 0 and lot["pending_kg"] <= 0:
        # Every kilogram is now confirmed: close the lot and mark its listings reserved.
        conn.execute("UPDATE lots SET status = 'CLOSED' WHERE lot_id = ?", (r["lot_id"],))
        conn.execute("UPDATE market_listings SET status = 'RESERVED' WHERE listing_id IN (SELECT listing_id FROM lot_items WHERE lot_id = ?) AND status = 'AVAILABLE'", (r["lot_id"],))
    conn.commit()
    audit.info("reservation_%s reservation=%s by_user=%s", body.decision.lower(), reservation_id, user.user_id)
    return {"reservation_id": reservation_id, "status": body.decision}


@router.post("/reservations/{reservation_id}/cancel")
def cancel(reservation_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(BUYER)):
    expire_stale(conn)
    r = _reservation(conn, reservation_id)
    if r["buyer_user_id"] != user.user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reservation not found.")
    if r["status"] not in ("PENDING", "CONFIRMED"):
        raise HTTPException(status.HTTP_409_CONFLICT, "This request can no longer be cancelled.")
    conn.execute("UPDATE reservations SET status = 'CANCELLED' WHERE reservation_id = ?", (reservation_id,))
    conn.execute("UPDATE lots SET status = 'OPEN' WHERE lot_id = ? AND status = 'CLOSED'", (r["lot_id"],))
    conn.execute("UPDATE market_listings SET status = 'AVAILABLE' WHERE status = 'RESERVED' AND listing_id IN (SELECT listing_id FROM lot_items WHERE lot_id = ?)", (r["lot_id"],))
    conn.commit()
    return {"reservation_id": reservation_id, "status": "CANCELLED"}
