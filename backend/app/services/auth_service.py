"""Authentication and role checks."""
import sqlite3
from collections.abc import Callable

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.database import get_db
from app.schemas.user import UserOut
from app.security.passwords import hash_password, verify_password
from app.security.tokens import decode_token

bearer_scheme = HTTPBearer(auto_error=False)

_USER_SQL = """
SELECT u.user_id, u.email, u.password_hash, u.full_name, u.role, u.is_active,
       u.cooperative_id, c.name AS cooperative_name,
       g.county_name, g.state_name
FROM users u
LEFT JOIN cooperatives c ON c.cooperative_id = u.cooperative_id
LEFT JOIN geographic_regions g ON g.region_id = c.region_id
"""

class InactiveAccount(Exception):
    """Correct password, but the account is waiting for approval or has been switched off."""


# Checked when the email is unknown so response time does not reveal which emails exist.
_DUMMY_HASH: str | None = None


def _dummy_hash() -> str:
    global _DUMMY_HASH
    if _DUMMY_HASH is None:
        _DUMMY_HASH = hash_password("not-a-real-password")
    return _DUMMY_HASH


def _to_user_out(row: sqlite3.Row) -> UserOut:
    return UserOut(**{k: row[k] for k in UserOut.model_fields})


def authenticate_user(conn: sqlite3.Connection, email: str, password: str) -> UserOut | None:
    row = conn.execute(_USER_SQL + " WHERE lower(u.email) = lower(?)", (email,)).fetchone()
    if row is None:
        verify_password(password, _dummy_hash())
        return None
    if not verify_password(password, row["password_hash"]):
        return None
    if not row["is_active"]:
        raise InactiveAccount
    return _to_user_out(row)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    conn: sqlite3.Connection = Depends(get_db),
) -> UserOut:
    unauthorised = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Sign in again to continue.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if creds is None:
        raise unauthorised
    try:
        payload = decode_token(creds.credentials)
        user_id = int(payload["sub"])
    except (jwt.InvalidTokenError, ValueError):
        raise unauthorised
    row = conn.execute(_USER_SQL + " WHERE u.user_id = ?", (user_id,)).fetchone()
    if row is None or not row["is_active"]:
        raise unauthorised
    return _to_user_out(row)


def require_role(*roles: str) -> Callable[..., UserOut]:
    """Dependency factory: allow only the listed roles."""

    def checker(user: UserOut = Depends(get_current_user)) -> UserOut:
        if user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account does not have access to this page.",
            )
        return user

    return checker
