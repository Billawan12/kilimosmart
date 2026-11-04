import logging
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from app.database import get_db
from app.errors import FieldError
from app.schemas.user import AccountPatch, CooperativeIn, PasswordReset, PendingUserOut, StaffCreateIn, UserOut, _password_rules
from app.security.passwords import hash_password
from app.services.auth_service import require_role

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

audit = logging.getLogger("kilimosmart.security")

_PENDING = "role = 'BUYER' AND is_active = 0"
_VERIFIED = "EXISTS (SELECT 1 FROM email_verifications v WHERE v.user_id = users.user_id AND v.verified_at IS NOT NULL)"


@router.get("/access-requests", response_model=list[PendingUserOut])
def list_requests(conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(require_role("ADMIN"))):
    rows = conn.execute(f"SELECT user_id, full_name, email, {_VERIFIED} AS email_verified FROM users WHERE {_PENDING} ORDER BY user_id").fetchall()
    return [{**dict(r), "email_verified": bool(r["email_verified"])} for r in rows]


@router.post("/access-requests/{user_id}/approve", response_model=PendingUserOut)
def approve(user_id: int, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(require_role("ADMIN"))):
    row = conn.execute(f"SELECT {_VERIFIED} AS ok FROM users WHERE user_id = ? AND {_PENDING}", (user_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No pending request with that id.")
    if not row["ok"]:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This buyer has not confirmed their email address yet.")
    conn.execute("UPDATE users SET is_active = 1 WHERE user_id = ?", (user_id,))
    conn.commit()
    audit.info("access_approved user_id=%s by_admin=%s", user_id, admin.user_id)
    return {**dict(conn.execute("SELECT user_id, full_name, email FROM users WHERE user_id = ?", (user_id,)).fetchone()), "email_verified": True}


@router.delete("/access-requests/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def reject(user_id: int, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(require_role("ADMIN"))):
    cur = conn.execute(f"DELETE FROM users WHERE user_id = ? AND {_PENDING}", (user_id,))
    if cur.rowcount == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No pending request with that id.")
    conn.commit()
    audit.info("access_rejected user_id=%s by_admin=%s", user_id, admin.user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/audit")
def audit_trail(limit: int = Query(200, ge=1, le=1000), level: str | None = Query(None, pattern="^(INFO|WARNING)$"),
                action: str | None = Query(None, max_length=60), conn: sqlite3.Connection = Depends(get_db),
                _: UserOut = Depends(require_role("ADMIN"))):
    """The newest security and operations events first. Details never contain passwords, tokens or node keys."""
    where, params = [], []
    if level:
        where.append("level = ?")
        params.append(level)
    if action:
        where.append("action = ?")
        params.append(action)
    sql = "SELECT audit_id, created_at, level, action, detail FROM audit_log" + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY audit_id DESC LIMIT ?"
    return [dict(r) for r in conn.execute(sql, (*params, limit)).fetchall()]


# ---------------------------------------------------------------- accounts
_USERS = ("SELECT u.user_id, u.full_name, u.email, u.role, u.is_active, u.cooperative_id, c.name AS cooperative_name "
          "FROM users u LEFT JOIN cooperatives c ON c.cooperative_id = u.cooperative_id")


def _account(conn: sqlite3.Connection, user_id: int) -> dict:
    row = conn.execute(_USERS + " WHERE u.user_id = ?", (user_id,)).fetchone()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found.")
    return {**dict(row), "is_active": bool(row["is_active"])}


@router.get("/users")
def list_users(conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(require_role("ADMIN"))):
    """Every account. A buyer shown as inactive may be waiting for approval, which happens under access requests."""
    rows = conn.execute(_USERS + " ORDER BY u.role, u.full_name COLLATE NOCASE").fetchall()
    return [{**dict(r), "is_active": bool(r["is_active"])} for r in rows]


@router.post("/users", status_code=status.HTTP_201_CREATED)
def create_staff(body: StaffCreateIn, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(require_role("ADMIN"))):
    if body.cooperative_id is not None and conn.execute("SELECT 1 FROM cooperatives WHERE cooperative_id = ?", (body.cooperative_id,)).fetchone() is None:
        raise FieldError("cooperative_id", "That cooperative does not exist.")
    try:
        cur = conn.execute("INSERT INTO users(email, password_hash, full_name, role, cooperative_id, is_active) VALUES (?, ?, ?, ?, ?, 1)",
                           (body.email.strip().lower(), hash_password(body.password), body.full_name, body.role, body.cooperative_id))
    except sqlite3.IntegrityError:
        raise FieldError("email", "An account with this email already exists.")
    conn.commit()
    audit.info("account_created user_id=%s role=%s by_admin=%s", cur.lastrowid, body.role, admin.user_id)
    return _account(conn, cur.lastrowid)


def _other_active_admins(conn: sqlite3.Connection, user_id: int) -> int:
    return conn.execute("SELECT COUNT(*) FROM users WHERE role = 'ADMIN' AND is_active = 1 AND user_id <> ?", (user_id,)).fetchone()[0]


@router.patch("/users/{user_id}")
def set_active(user_id: int, body: AccountPatch, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(require_role("ADMIN"))):
    target = _account(conn, user_id)
    if user_id == admin.user_id and not body.is_active:
        raise HTTPException(status.HTTP_409_CONFLICT, "You cannot switch off your own account.")
    if target["role"] == "ADMIN" and not body.is_active and _other_active_admins(conn, user_id) == 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "This is the last active administrator.")
    if body.is_active and target["role"] == "BUYER" and not conn.execute(f"SELECT {_VERIFIED} FROM users WHERE user_id = ?", (user_id,)).fetchone()[0]:
        raise HTTPException(status.HTTP_409_CONFLICT, "This buyer has not confirmed their email address. Approve them under access requests once they have.")
    conn.execute("UPDATE users SET is_active = ? WHERE user_id = ?", (int(body.is_active), user_id))
    conn.commit()
    audit.info("account_%s user_id=%s by_admin=%s", "enabled" if body.is_active else "disabled", user_id, admin.user_id)
    return _account(conn, user_id)


@router.post("/users/{user_id}/reset-password", status_code=status.HTTP_204_NO_CONTENT)
def reset_password(user_id: int, body: PasswordReset, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(require_role("ADMIN"))):
    target = _account(conn, user_id)
    try:
        _password_rules(target["email"], body.password)
    except ValueError as e:
        raise FieldError("password", str(e))
    conn.execute("UPDATE users SET password_hash = ? WHERE user_id = ?", (hash_password(body.password), user_id))
    conn.commit()
    audit.info("password_reset user_id=%s by_admin=%s", user_id, admin.user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------- cooperatives
@router.post("/cooperatives", status_code=status.HTTP_201_CREATED)
def create_cooperative(body: CooperativeIn, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(require_role("ADMIN"))):
    region = conn.execute("SELECT region_id FROM geographic_regions WHERE lower(state_name) = lower(?) AND lower(county_name) = lower(?)",
                          (body.state_name, body.county_name)).fetchone()
    region_id = region["region_id"] if region else conn.execute(
        "INSERT INTO geographic_regions(state_name, county_name) VALUES (?, ?)", (body.state_name, body.county_name)).lastrowid
    try:
        cur = conn.execute("INSERT INTO cooperatives(name, region_id) VALUES (?, ?)", (body.name, region_id))
    except sqlite3.IntegrityError:
        conn.rollback()
        raise FieldError("name", "A cooperative with this name already exists in that county.")
    conn.commit()
    audit.info("cooperative_created cooperative=%s by_admin=%s", cur.lastrowid, admin.user_id)
    return {"cooperative_id": cur.lastrowid, "name": body.name, "county_name": body.county_name, "state_name": body.state_name}


@router.get("/cooperatives")
def cooperative_overview(conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(require_role("ADMIN"))):
    rows = conn.execute(
        "SELECT c.cooperative_id, c.name, g.county_name, g.state_name, "
        "(SELECT COUNT(*) FROM users u WHERE u.cooperative_id = c.cooperative_id AND u.role = 'OPERATOR') AS operators, "
        "(SELECT COUNT(*) FROM farmers f WHERE f.cooperative_id = c.cooperative_id) AS farmers "
        "FROM cooperatives c JOIN geographic_regions g ON g.region_id = c.region_id ORDER BY c.name").fetchall()
    return [dict(r) for r in rows]
