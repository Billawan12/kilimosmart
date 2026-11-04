import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from app.database import get_db
from app.errors import FieldError
from app.schemas.listing import ListingIn, ListingPatch
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.routers.buyer_watches import notify_matches
from app.services.scope import create_scope, crop_id_for, read_scope

router = APIRouter(prefix="/api/v1/listings", tags=["listings"])
STAFF = require_role("OPERATOR", "ADMIN")
ANY = require_role("OPERATOR", "ADMIN", "BUYER")

_FROM = """
FROM market_listings l
JOIN cooperatives c ON c.cooperative_id = l.cooperative_id
JOIN geographic_regions g ON g.region_id = c.region_id
JOIN crops cr ON cr.crop_id = l.crop_id
LEFT JOIN farmers f ON f.farmer_id = l.farmer_id
"""
# Buyers get a deliberately smaller shape: no farmer, no phone number, no internal ids beyond the listing.
_STAFF_COLS = ("l.listing_id, l.cooperative_id, c.name AS cooperative_name, g.county_name, g.state_name, l.farmer_id, "
               "f.full_name AS farmer_name, cr.crop_code, cr.crop_name, l.volume_kg, l.asking_price_ssp_per_kg, l.status, l.created_at")
_BUYER_COLS = ("l.listing_id, c.name AS cooperative_name, g.county_name, g.state_name, cr.crop_code, cr.crop_name, "
               "l.volume_kg, l.asking_price_ssp_per_kg, l.status, l.created_at")
_CODE = "^[A-Z_]{3,30}$"


def _staff_row(conn: sqlite3.Connection, user: UserOut, listing_id: int) -> sqlite3.Row:
    row = conn.execute(f"SELECT {_STAFF_COLS} {_FROM} WHERE l.listing_id = ?", (listing_id,)).fetchone()
    if row is None or (user.role == "OPERATOR" and row["cooperative_id"] != user.cooperative_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    return row


@router.get("", response_model=None)
def list_listings(
    county_name: str | None = Query(None, max_length=60),
    crop_code: str | None = Query(None, pattern=_CODE),
    status_: str | None = Query(None, alias="status", pattern="^(AVAILABLE|RESERVED|SOLD|WITHDRAWN)$"),
    cooperative_id: int | None = Query(None, gt=0),
    conn: sqlite3.Connection = Depends(get_db),
    user: UserOut = Depends(ANY),
):
    where, params = [], []
    if user.role == "BUYER":
        where.append("l.status IN ('AVAILABLE', 'RESERVED')")
    coop = read_scope(user, cooperative_id if user.role != "BUYER" else None)
    if coop is not None:
        where.append("l.cooperative_id = ?")
        params.append(coop)
    for clause, value in (("g.county_name = ?", county_name), ("cr.crop_code = ?", crop_code), ("l.status = ?", status_)):
        if value:
            where.append(clause)
            params.append(value)
    cols = _BUYER_COLS if user.role == "BUYER" else _STAFF_COLS
    sql = f"SELECT {cols} {_FROM}" + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY l.created_at DESC, l.listing_id DESC"
    return [dict(r) for r in conn.execute(sql, params).fetchall()]


@router.get("/summary", response_model=None)
def listing_summary(
    county_name: str | None = Query(None, max_length=60),
    crop_code: str | None = Query(None, pattern=_CODE),
    conn: sqlite3.Connection = Depends(get_db),
    user: UserOut = Depends(ANY),
):
    """Available volume by county and crop, with a volume-weighted average asking price."""
    where, params = ["l.status = 'AVAILABLE'"], []
    coop = read_scope(user)
    if coop is not None:
        where.append("l.cooperative_id = ?")
        params.append(coop)
    for clause, value in (("g.county_name = ?", county_name), ("cr.crop_code = ?", crop_code)):
        if value:
            where.append(clause)
            params.append(value)
    sql = ("SELECT g.county_name, cr.crop_code, cr.crop_name, SUM(l.volume_kg) AS total_volume_kg, COUNT(*) AS listing_count, "
           "SUM(l.volume_kg * l.asking_price_ssp_per_kg) / SUM(l.volume_kg) AS average_price_ssp_per_kg "
           f"{_FROM} WHERE " + " AND ".join(where) + " GROUP BY g.county_name, cr.crop_code ORDER BY g.county_name, cr.crop_code")
    return [dict(r) for r in conn.execute(sql, params).fetchall()]


@router.get("/price-trend", response_model=None)
def price_trend(days: int = Query(90, ge=7, le=365), crop_code: str | None = Query(None, pattern=_CODE),
                conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(ANY)):
    """Average asking price per crop per day listings were posted (volume-weighted). Market-wide and anonymous.

    Sold and withdrawn listings are included because they were real asking prices. A price that was edited
    after posting counts at its current value, because the database keeps one row per listing.
    """
    where, params = ["date(l.created_at) >= date('now', ?)"], [f"-{days} days"]
    if crop_code:
        where.append("cr.crop_code = ?")
        params.append(crop_code)
    sql = ("SELECT cr.crop_code, cr.crop_name, date(l.created_at) AS day, COUNT(*) AS listings, SUM(l.volume_kg) AS volume_kg, "
           "SUM(l.volume_kg * l.asking_price_ssp_per_kg) / SUM(l.volume_kg) AS average_price_ssp_per_kg "
           "FROM market_listings l JOIN crops cr ON cr.crop_id = l.crop_id WHERE " + " AND ".join(where) +
           " GROUP BY cr.crop_code, date(l.created_at) ORDER BY cr.crop_code, day")
    out: dict[str, dict] = {}
    for r in conn.execute(sql, params).fetchall():
        c = out.setdefault(r["crop_code"], {"crop_code": r["crop_code"], "crop_name": r["crop_name"], "points": []})
        c["points"].append({"day": r["day"], "listings": r["listings"], "volume_kg": r["volume_kg"],
                            "average_price_ssp_per_kg": round(r["average_price_ssp_per_kg"], 2)})
    return list(out.values())


@router.post("", response_model=None, status_code=status.HTTP_201_CREATED)
def create_listing(body: ListingIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    coop = create_scope(conn, user, body.cooperative_id)
    crop_id = crop_id_for(conn, body.crop_code)
    if body.farmer_id is not None:
        farmer = conn.execute("SELECT cooperative_id FROM farmers WHERE farmer_id = ?", (body.farmer_id,)).fetchone()
        if farmer is None or farmer["cooperative_id"] != coop:
            raise FieldError("farmer_id", "Choose a farmer from this cooperative.")
    cur = conn.execute(
        "INSERT INTO market_listings(cooperative_id, farmer_id, crop_id, volume_kg, asking_price_ssp_per_kg, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?)",
        (coop, body.farmer_id, crop_id, body.volume_kg, body.asking_price_ssp_per_kg, user.user_id),
    )
    conn.commit()
    try:
        notify_matches(conn, cur.lastrowid)  # buyers with a saved alert for this crop and county hear about it by email
    except Exception:  # noqa: BLE001  a mail problem must never undo a listing that is already saved
        pass
    return dict(_staff_row(conn, user, cur.lastrowid))


@router.patch("/{listing_id}", response_model=None)
def update_listing(listing_id: int, body: ListingPatch, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    row = _staff_row(conn, user, listing_id)
    if row["status"] == "SOLD":
        raise HTTPException(status.HTTP_409_CONFLICT, "A sold listing cannot be changed.")
    changes = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    columns = {"volume_kg": "volume_kg", "asking_price_ssp_per_kg": "asking_price_ssp_per_kg", "status": "status"}
    sets = ", ".join(f"{columns[k]} = ?" for k in changes)
    conn.execute(f"UPDATE market_listings SET {sets} WHERE listing_id = ?", (*changes.values(), listing_id))
    conn.commit()
    return dict(_staff_row(conn, user, listing_id))


@router.delete("/{listing_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_listing(listing_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    row = _staff_row(conn, user, listing_id)
    if row["status"] not in ("AVAILABLE", "WITHDRAWN"):
        raise HTTPException(status.HTTP_409_CONFLICT, "Reserved and sold listings are kept on record. Withdraw it first if it should come down.")
    if conn.execute("SELECT 1 FROM buyer_inquiries WHERE listing_id = ? LIMIT 1", (listing_id,)).fetchone():
        raise HTTPException(status.HTTP_409_CONFLICT, "Buyers have asked about this listing, so it is kept on record. Withdraw it instead.")
    conn.execute("DELETE FROM market_listings WHERE listing_id = ?", (listing_id,))
    conn.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
