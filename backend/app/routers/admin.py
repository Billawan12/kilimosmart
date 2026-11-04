import logging
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from app.database import get_db
from app.schemas.user import PendingUserOut, UserOut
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
