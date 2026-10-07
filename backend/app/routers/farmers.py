import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from app.database import get_db
from app.errors import FieldError
from app.schemas.farmer import FarmerIn, FarmerOut, FarmerPatch
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.scope import create_scope, like_pattern, read_scope

router = APIRouter(prefix="/api/v1/farmers", tags=["farmers"])
STAFF = require_role("OPERATOR", "ADMIN")

_SELECT = """
SELECT f.farmer_id, f.full_name, f.phone_number, f.preferred_language, f.cooperative_id,
       c.name AS cooperative_name, g.county_name,
       (SELECT COUNT(*) FROM sensor_nodes n WHERE n.farmer_id = f.farmer_id) AS node_count
FROM farmers f
JOIN cooperatives c ON c.cooperative_id = f.cooperative_id
JOIN geographic_regions g ON g.region_id = c.region_id
"""
# columns a PATCH may change: a fixed whitelist, never names taken from the request
_COLUMNS = {"full_name": "full_name", "phone_number": "phone_number", "preferred_language": "preferred_language"}


def _in_scope(conn: sqlite3.Connection, user: UserOut, farmer_id: int) -> sqlite3.Row:
    row = conn.execute(_SELECT + " WHERE f.farmer_id = ?", (farmer_id,)).fetchone()
    if row is None or (user.role == "OPERATOR" and row["cooperative_id"] != user.cooperative_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Farmer not found.")
    return row


@router.get("", response_model=list[FarmerOut])
def list_farmers(
    search: str | None = Query(None, max_length=50),
    cooperative_id: int | None = Query(None, gt=0),
    limit: int = Query(100, ge=1, le=200),
    offset: int = Query(0, ge=0),
    conn: sqlite3.Connection = Depends(get_db),
    user: UserOut = Depends(STAFF),
):
    where, params = [], []
    coop = read_scope(user, cooperative_id)
    if coop is not None:
        where.append("f.cooperative_id = ?")
        params.append(coop)
    if search and search.strip():
        where.append("(f.full_name LIKE ? ESCAPE '\\' OR f.phone_number LIKE ? ESCAPE '\\')")
        params += [like_pattern(search.strip())] * 2
    sql = _SELECT + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY f.full_name COLLATE NOCASE, f.farmer_id LIMIT ? OFFSET ?"
    return [dict(r) for r in conn.execute(sql, (*params, limit, offset)).fetchall()]


@router.post("", response_model=FarmerOut, status_code=status.HTTP_201_CREATED)
def create_farmer(body: FarmerIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    coop = create_scope(conn, user, body.cooperative_id)
    try:
        cur = conn.execute(
            "INSERT INTO farmers(cooperative_id, full_name, phone_number, preferred_language, created_by_user_id) VALUES (?, ?, ?, ?, ?)",
            (coop, body.full_name, body.phone_number, body.preferred_language, user.user_id),
        )
    except sqlite3.IntegrityError:
        raise HTTPException(status.HTTP_409_CONFLICT, "A farmer with this phone number is already registered.")
    conn.commit()
    return dict(_in_scope(conn, user, cur.lastrowid))


@router.patch("/{farmer_id}", response_model=FarmerOut)
def update_farmer(farmer_id: int, body: FarmerPatch, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    _in_scope(conn, user, farmer_id)
    changes = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    if not changes:
        raise FieldError("full_name", "Send at least one field to change.")
    sets = ", ".join(f"{_COLUMNS[k]} = ?" for k in changes)
    try:
        conn.execute(f"UPDATE farmers SET {sets} WHERE farmer_id = ?", (*changes.values(), farmer_id))
    except sqlite3.IntegrityError:
        raise HTTPException(status.HTTP_409_CONFLICT, "A farmer with this phone number is already registered.")
    conn.commit()
    return dict(_in_scope(conn, user, farmer_id))


@router.delete("/{farmer_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_farmer(farmer_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    _in_scope(conn, user, farmer_id)
    uses = {
        "field nodes": "SELECT COUNT(*) FROM sensor_nodes WHERE farmer_id = ?",
        "listings": "SELECT COUNT(*) FROM market_listings WHERE farmer_id = ?",
        "alert history": "SELECT COUNT(*) FROM alert_events WHERE farmer_id = ?",
    }
    blocking = [name for name, sql in uses.items() if conn.execute(sql, (farmer_id,)).fetchone()[0]]
    if blocking:
        raise HTTPException(status.HTTP_409_CONFLICT, f"This farmer still has {', '.join(blocking)} on record, so they cannot be deleted.")
    conn.execute("DELETE FROM farmers WHERE farmer_id = ?", (farmer_id,))
    conn.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
