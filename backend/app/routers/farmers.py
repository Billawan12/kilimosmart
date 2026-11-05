import csv
import io
import sqlite3

from pydantic import BaseModel, ConfigDict, Field, ValidationError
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
       (SELECT COUNT(*) FROM sensor_nodes n WHERE n.farmer_id = f.farmer_id) AS node_count,
       EXISTS (SELECT 1 FROM sms_optouts o WHERE o.farmer_id = f.farmer_id) AS sms_opted_out,
       f.contact_channel, f.consent_at, f.consent_source, f.weekly_prices
FROM farmers f
JOIN cooperatives c ON c.cooperative_id = f.cooperative_id
JOIN geographic_regions g ON g.region_id = c.region_id
"""
# columns a PATCH may change: a fixed whitelist, never names taken from the request
_COLUMNS = {"full_name": "full_name", "phone_number": "phone_number", "preferred_language": "preferred_language",
            "contact_channel": "contact_channel", "weekly_prices": "weekly_prices"}


def _in_scope(conn: sqlite3.Connection, user: UserOut, farmer_id: int) -> sqlite3.Row:
    row = conn.execute(_SELECT + " WHERE f.farmer_id = ?", (farmer_id,)).fetchone()
    if row is None or (user.role == "OPERATOR" and row["cooperative_id"] != user.cooperative_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Farmer not found.")
    return row


MAX_IMPORT_ROWS = 200


class ImportIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    csv_text: str = Field(..., min_length=1, max_length=60_000)
    cooperative_id: int | None = None
    dry_run: bool = False
    consent_confirmed: bool = False   # the cooperative confirms every farmer in the file agreed to receive messages


@router.post("/import")
def import_farmers(body: ImportIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    """Add many farmers from CSV text. Columns: full_name, phone_number, optional preferred_language (en or ar).

    Good rows are added and bad rows are reported with their line number, so a typo in one row does not
    block the other 199. With dry_run, nothing is saved and the same report is returned.
    """
    coop = create_scope(conn, user, body.cooperative_id)
    reader = csv.DictReader(io.StringIO(body.csv_text.strip().lstrip("\ufeff")))
    fields = [(f or "").strip().lower() for f in (reader.fieldnames or [])]
    if "full_name" not in fields or "phone_number" not in fields:
        raise FieldError("csv_text", "The first line must name the columns: full_name, phone_number (and optionally preferred_language).")
    reader.fieldnames = fields
    rows = list(reader)
    if len(rows) > MAX_IMPORT_ROWS:
        raise FieldError("csv_text", f"Import at most {MAX_IMPORT_ROWS} farmers at a time.")
    if not rows:
        raise FieldError("csv_text", "There are no farmers under the column names.")
    added, errors, seen = 0, [], set()
    for n, raw in enumerate(rows, start=2):  # line 1 is the header
        try:
            item = FarmerIn(full_name=(raw.get("full_name") or "").strip(), phone_number=(raw.get("phone_number") or "").strip(),
                            preferred_language=(raw.get("preferred_language") or "en").strip().lower() or "en")
        except ValidationError as e:
            errors.append({"line": n, "message": e.errors()[0]["msg"].removeprefix("Value error, ")})
            continue
        if item.phone_number in seen:
            errors.append({"line": n, "message": "This phone number appears twice in the file."})
            continue
        seen.add(item.phone_number)
        if conn.execute("SELECT 1 FROM farmers WHERE phone_number = ?", (item.phone_number,)).fetchone():
            errors.append({"line": n, "message": "A farmer with this phone number is already registered."})
            continue
        if not body.dry_run:
            conn.execute("INSERT INTO farmers(cooperative_id, full_name, phone_number, preferred_language, created_by_user_id, consent_at, consent_source) "
                         "VALUES (?, ?, ?, ?, ?, " + ("datetime('now'), 'IMPORT'" if body.consent_confirmed else "NULL, 'UNRECORDED'") + ")",
                         (coop, item.full_name, item.phone_number, item.preferred_language, user.user_id))
        added += 1
    conn.commit()
    return {"added": added, "skipped": len(errors), "errors": errors, "dry_run": body.dry_run}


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
            "INSERT INTO farmers(cooperative_id, full_name, phone_number, preferred_language, created_by_user_id, contact_channel, weekly_prices, "
            "consent_at, consent_source) VALUES (?, ?, ?, ?, ?, ?, ?, " + ("datetime('now'), 'OPERATOR'" if body.consent else "NULL, 'UNRECORDED'") + ")",
            (coop, body.full_name, body.phone_number, body.preferred_language, user.user_id, body.contact_channel, int(body.weekly_prices)),
        )
    except sqlite3.IntegrityError:
        raise HTTPException(status.HTTP_409_CONFLICT, "A farmer with this phone number is already registered.")
    conn.commit()
    return dict(_in_scope(conn, user, cur.lastrowid))


@router.patch("/{farmer_id}", response_model=FarmerOut)
def update_farmer(farmer_id: int, body: FarmerPatch, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    _in_scope(conn, user, farmer_id)
    changes = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    consent = changes.pop("consent", None)
    if "weekly_prices" in changes:
        changes["weekly_prices"] = int(changes["weekly_prices"])
    if not changes and consent is None:
        raise FieldError("full_name", "Send at least one field to change.")
    sets = [f"{_COLUMNS[k]} = ?" for k in changes]
    if consent is True:
        sets.append("consent_at = datetime('now'), consent_source = 'OPERATOR'")
    elif consent is False:
        sets.append("consent_at = NULL, consent_source = 'UNRECORDED'")
    try:
        conn.execute(f"UPDATE farmers SET {', '.join(sets)} WHERE farmer_id = ?", (*changes.values(), farmer_id))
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
