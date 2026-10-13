import logging
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.config import get_settings
from app.database import get_db
from app.schemas.user import RegisterIn, TokenOut, UserLogin, UserOut
from app.security.tokens import create_access_token
from app.security.passwords import hash_password
from app.security.rate_limit import minutes_text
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
        conn.execute(
            "INSERT INTO users(email, password_hash, full_name, role, cooperative_id, is_active) "
            "VALUES (?, ?, ?, 'BUYER', NULL, 0)",
            (body.email.lower(), hashed, body.full_name),
        )
        conn.commit()
        audit.info("register_requested ip=%s", ip)
    return {"message": "Request received. An administrator will review it, and you can sign in once it is approved."}
