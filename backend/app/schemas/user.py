"""Request and response shapes for authentication. password_hash is never exposed."""
from pydantic import BaseModel, ConfigDict, Field


class UserLogin(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(..., min_length=5, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(..., min_length=1, max_length=72)


class UserOut(BaseModel):
    user_id: int
    email: str
    full_name: str
    role: str
    cooperative_id: int | None = None
    cooperative_name: str | None = None
    county_name: str | None = None
    state_name: str | None = None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut
