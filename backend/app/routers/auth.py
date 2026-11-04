import hashlib
import logging
import secrets
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field

from app.config import get_settings
from app.database import get_db
from app.schemas.user import RegisterIn, TokenOut, UserLogin, UserOut
from app.security.tokens import create_access_token
from app.security.passwords import hash_password
from app.security.rate_limit import minutes_text
from app.services import email as mailer
from app.services.auth_service import InactiveAccount, authenticate_user, get_current_user

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])
audit = logging.getLogger("kilimosmart.security")  # sign-in and approval events; never contains passwords


def _client_ip(request: Request) -> str:
    # The direct peer address. X-Forwarded-For is deliberately not trusted: any client can forge it.
    return request.client.host if request.client else "unknown"


def _too_many(seconds: int) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=f"Too many attempts. Try again in {minutes_text(seconds)}.",
        headers={"Retry-After": str(seconds)},
    )


@router.post("/login", response_model=TokenOut)
def login(request: Request, body: UserLogin, conn: sqlite3.Connection = Depends(get_db)) -> TokenOut:
    ip = _client_ip(request)
    email_key = body.email.strip().lower()
    account_key = f"{ip}|{email_key}"
    account_limiter = request.app.state.login_account_limiter
    ip_limiter = request.app.state.login_ip_limiter
    # A locked address or account is refused before the password is even checked, so a locked
    # account cannot be used to test guesses.
    wait = max(account_limiter.retry_after(account_key), ip_limiter.retry_after(ip))
    if wait:
        audit.warning("login_locked ip=%s email=%s retry_in=%ss", ip, email_key, wait)
        raise _too_many(wait)
    try:
        user = authenticate_user(conn, body.email, body.password)
    except InactiveAccount:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is not active yet. If you just registered, an administrator needs to approve it first.",
        )
    if user is None:
        account_limiter.record(account_key)
        ip_limiter.record(ip)
        audit.warning("login_failed ip=%s email=%s", ip, email_key)
        # One message for every failure so attackers cannot tell which part was wrong.
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email or password is incorrect.",
        )
    account_limiter.clear(account_key)
    audit.info("login_ok user_id=%s role=%s ip=%s", user.user_id, user.role, ip)
    token = create_access_token(user.user_id, user.role, user.cooperative_id)
    return TokenOut(
        access_token=token,
        expires_in=get_settings().jwt_expire_hours * 3600,
        user=user,
    )


@router.get("/me", response_model=UserOut)
def me(user: UserOut = Depends(get_current_user)) -> UserOut:
    return user


@router.post("/register", status_code=status.HTTP_202_ACCEPTED)
def register(request: Request, body: RegisterIn, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    """Request buyer access. The account stays inactive until an administrator approves it.

    The reply is the same whether or not the email already exists, so this endpoint cannot be
    used to find out who has an account.
    """
    ip = _client_ip(request)
    limiter = request.app.state.register_limiter
    wait = limiter.retry_after(ip)
    if wait:
        audit.warning("register_limited ip=%s retry_in=%ss", ip, wait)
        raise _too_many(wait)
    limiter.record(ip)  # every request counts, so the limit cannot be used to tell duplicates apart
    hashed = hash_password(body.password)  # always hash, so timing does not reveal duplicates
    exists = conn.execute("SELECT 1 FROM users WHERE lower(email) = lower(?)", (body.email,)).fetchone()
    if exists is None:
        cur = conn.execute(
            "INSERT INTO users(email, password_hash, full_name, role, cooperative_id, is_active) "
            "VALUES (?, ?, ?, 'BUYER', NULL, 0)",
            (body.email.lower(), hashed, body.full_name),
        )
        _issue_token(conn, cur.lastrowid, body.email.lower())
        conn.commit()
        audit.info("register_requested ip=%s", ip)
    return {"message": _REGISTER_REPLY}


_REGISTER_REPLY = ("Request received. We have emailed you a link to confirm your address. "
                   "Once it is confirmed, an administrator will review the request, and you can sign in when it is approved.")


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _issue_token(conn: sqlite3.Connection, user_id: int, email: str) -> None:
    """Create or replace the one verification token for this account and email it."""
    token = secrets.token_urlsafe(32)
    hours = get_settings().verify_hours
    conn.execute(
        "INSERT INTO email_verifications(user_id, token_hash, expires_at) VALUES (?, ?, datetime('now', ?)) "
        "ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at, created_at = datetime('now') "
        "WHERE verified_at IS NULL",
        (user_id, _hash(token), f"+{hours} hours"),
    )
    if not mailer.send_verification(email, token):
        audit.warning("verification_email_failed user_id=%s", user_id)


class VerifyIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(..., min_length=20, max_length=100)


class ResendIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(..., min_length=5, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@router.post("/verify-email")
def verify_email(body: VerifyIn, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    """Confirm an email address from the link in the verification email."""
    row = conn.execute(
        "SELECT verification_id, user_id FROM email_verifications "
        "WHERE token_hash = ? AND verified_at IS NULL AND expires_at > datetime('now')", (_hash(body.token),)).fetchone()
    if row is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This link is not valid or has expired. Ask for a new one.")
    conn.execute("UPDATE email_verifications SET verified_at = datetime('now') WHERE verification_id = ?", (row["verification_id"],))
    conn.commit()
    audit.info("email_verified user_id=%s", row["user_id"])
    return {"message": "Your email is confirmed. An administrator will now review your request."}


@router.post("/resend-verification", status_code=status.HTTP_202_ACCEPTED)
def resend_verification(request: Request, body: ResendIn, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    """Send a fresh link. The reply is the same whether or not the address is waiting, so it reveals nothing."""
    ip = _client_ip(request)
    limiter = request.app.state.register_limiter
    wait = limiter.retry_after(ip)
    if wait:
        raise _too_many(wait)
    limiter.record(ip)
    row = conn.execute(
        "SELECT u.user_id, u.email FROM users u LEFT JOIN email_verifications v ON v.user_id = u.user_id "
        "WHERE lower(u.email) = lower(?) AND u.role = 'BUYER' AND u.is_active = 0 AND (v.verified_at IS NULL)", (body.email,)).fetchone()
    if row is not None:
        _issue_token(conn, row["user_id"], row["email"])
        conn.commit()
    return {"message": "If that address is waiting for confirmation, we have sent a new link."}
