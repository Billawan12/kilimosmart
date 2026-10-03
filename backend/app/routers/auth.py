import sqlite3

from fastapi import APIRouter, Depends, HTTPException, status

from app.config import get_settings
from app.database import get_db
from app.schemas.user import TokenOut, UserLogin, UserOut
from app.security.tokens import create_access_token
from app.services.auth_service import authenticate_user, get_current_user

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/login", response_model=TokenOut)
def login(body: UserLogin, conn: sqlite3.Connection = Depends(get_db)) -> TokenOut:
    user = authenticate_user(conn, body.email, body.password)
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
