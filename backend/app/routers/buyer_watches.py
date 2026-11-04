"""Saved alerts: a buyer says "tell me when this crop is listed" and gets an email when a matching listing appears.

A saved alert is checked when a cooperative posts a new listing. The email goes to the buyer only, names the
cooperative and county, and carries no farmer or phone details. One alert emails a buyer at most once a day.
"""
import logging
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, Field

from app.database import get_db
from app.errors import FieldError
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.email import send_notice

router = APIRouter(prefix="/api/v1/watches", tags=["watches"])
BUYER = require_role("BUYER")
audit = logging.getLogger("kilimosmart.security")
MAX_WATCHES = 5
QUIET_HOURS = 24

_SELECT = """
SELECT w.watch_id, w.min_volume_kg, w.last_notified_at, w.created_at, cr.crop_code, cr.crop_name, g.county_name
FROM buyer_watches w JOIN crops cr ON cr.crop_id = w.crop_id LEFT JOIN geographic_regions g ON g.region_id = w.region_id
"""


class WatchIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    crop_code: str = Field(..., pattern=r"^[A-Z_]{3,30}$")
    county_name: str | None = Field(None, max_length=60)
    min_volume_kg: float = Field(..., gt=0, le=1_000_000)


@router.get("")
def mine(conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(BUYER)):
    return [dict(r) for r in conn.execute(_SELECT + " WHERE w.buyer_user_id = ? ORDER BY w.watch_id DESC", (user.user_id,)).fetchall()]


@router.post("", status_code=status.HTTP_201_CREATED)
def save(body: WatchIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(BUYER)):
    crop = conn.execute("SELECT crop_id FROM crops WHERE crop_code = ?", (body.crop_code,)).fetchone()
    if crop is None:
        raise FieldError("crop_code", "Unknown crop.")
    region_id = None
    if body.county_name:
        region = conn.execute("SELECT region_id FROM geographic_regions WHERE county_name = ?", (body.county_name,)).fetchone()
        if region is None:
            raise FieldError("county_name", "Unknown county.")
        region_id = region["region_id"]
    if conn.execute("SELECT COUNT(*) FROM buyer_watches WHERE buyer_user_id = ?", (user.user_id,)).fetchone()[0] >= MAX_WATCHES:
        raise HTTPException(status.HTTP_409_CONFLICT, f"You can keep {MAX_WATCHES} saved alerts. Remove one first.")
    cur = conn.execute("INSERT INTO buyer_watches(buyer_user_id, crop_id, region_id, min_volume_kg) VALUES (?, ?, ?, ?)",
                       (user.user_id, crop["crop_id"], region_id, body.min_volume_kg))
    conn.commit()
    return dict(conn.execute(_SELECT + " WHERE w.watch_id = ?", (cur.lastrowid,)).fetchone())


@router.delete("/{watch_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove(watch_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(BUYER)):
    cur = conn.execute("DELETE FROM buyer_watches WHERE watch_id = ? AND buyer_user_id = ?", (watch_id, user.user_id))
    if cur.rowcount == 0:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Saved alert not found.")
    conn.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def notify_matches(conn: sqlite3.Connection, listing_id: int) -> int:
    """Email every buyer whose saved alert matches this new listing. Returns how many were emailed."""
    l = conn.execute(
        "SELECT l.listing_id, l.crop_id, l.volume_kg, l.asking_price_ssp_per_kg, c.name AS coop, c.region_id, g.county_name, cr.crop_name "
        "FROM market_listings l JOIN cooperatives c ON c.cooperative_id = l.cooperative_id JOIN geographic_regions g ON g.region_id = c.region_id "
        "JOIN crops cr ON cr.crop_id = l.crop_id WHERE l.listing_id = ?", (listing_id,)).fetchone()
    if l is None:
        return 0
    rows = conn.execute(
        "SELECT w.watch_id, u.email FROM buyer_watches w JOIN users u ON u.user_id = w.buyer_user_id "
        "WHERE u.is_active = 1 AND w.crop_id = ? AND (w.region_id IS NULL OR w.region_id = ?) AND w.min_volume_kg <= ? "
        "AND (w.last_notified_at IS NULL OR w.last_notified_at < datetime('now', ?))",
        (l["crop_id"], l["region_id"], l["volume_kg"], f"-{QUIET_HOURS} hours")).fetchall()
    sent = 0
    for w in rows:
        ok = send_notice(w["email"], f"New {l['crop_name']} listed in {l['county_name']}",
                         f"{l['coop']} listed {l['volume_kg']:g} kg of {l['crop_name']} at {l['asking_price_ssp_per_kg']:g} SSP per kg in {l['county_name']}. "
                         "Sign in to KilimoSmart to ask about it. You get at most one email a day for each saved alert.")
        if ok:
            conn.execute("UPDATE buyer_watches SET last_notified_at = datetime('now') WHERE watch_id = ?", (w["watch_id"],))
            sent += 1
    conn.commit()
    if sent:
        audit.info("watch_emails listing=%s sent=%s", listing_id, sent)
    return sent
