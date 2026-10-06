import sqlite3

from fastapi import APIRouter, Depends, HTTPException, status

from app.config import get_settings
from app.database import get_db
from app.schemas.user import RegisterIn, TokenOut, UserLogin, UserOut
from app.security.tokens import create_access_token
from app.security.passwords import hash_password
from app.services.auth_service import InactiveAccount, authenticate_user, get_current_user

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/login", response_model=TokenOut)
def login(body: UserLogin, conn: sqlite3.Connection = Depends(get_db)) -> TokenOut:
    try:
        user = authenticate_user(conn, body.email, body.password)
    except InactiveAccount:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is not active yet. If you just registered, an administrator needs to approve it first.",
        )
    if user is None:
        # One message for every failure so attackers cannot tell which part was wrong.
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email or password is incorrect.",
        )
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
def register(body: RegisterIn, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    """Request buyer access. The account stays inactive until an administrator approves it.

    The reply is the same whether or not the email already exists, so this endpoint cannot be
    used to find out who has an account.
    """
    hashed = hash_password(body.password)  # always hash, so timing does not reveal duplicates
    exists = conn.execute("SELECT 1 FROM users WHERE lower(email) = lower(?)", (body.email,)).fetchone()
    if exists is None:
        conn.execute(
            "INSERT INTO users(email, password_hash, full_name, role, cooperative_id, is_active) "
            "VALUES (?, ?, ?, 'BUYER', NULL, 0)",
            (body.email.lower(), hashed, body.full_name),
        )
        conn.commit()
    return {"message": "Request received. An administrator will review it, and you can sign in once it is approved."}
