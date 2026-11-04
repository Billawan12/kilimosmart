"""Request and response shapes for authentication. password_hash is never exposed."""
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator


# NIST SP 800-63B asks services to refuse passwords found in lists of commonly used ones. This is a
# short list of the worst offenders that are long enough to pass the length rule; a real service
# would check against a large breached-password list.
COMMON_PASSWORDS = frozenset({
    "password12", "password123", "password1234", "passw0rd123", "1234567890", "12345678910", "qwertyuiop",
    "qwerty12345", "1q2w3e4r5t", "abcdefghij", "iloveyou123", "welcome123", "welcome1234", "letmein1234",
    "admin12345", "administrator", "kilimosmart", "kilimosmart1", "kilimosmart123", "changeme123",
})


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


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]


class RegisterIn(BaseModel):
    """Buyer access request. The role is never accepted from the client."""

    model_config = ConfigDict(extra="forbid")
    full_name: Name
    email: str = Field(..., min_length=5, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(..., min_length=10, max_length=72)

    @model_validator(mode="after")
    def password_is_not_the_email(self) -> "RegisterIn":
        local = self.email.split("@")[0].lower()
        if self.password.lower() == self.email.lower() or (len(local) >= 4 and local in self.password.lower()):
            raise ValueError("Password must not contain your email address.")
        return self

    @field_validator("password")
    @classmethod
    def password_is_not_common(cls, value: str) -> str:
        if value.lower() in COMMON_PASSWORDS or len(set(value)) < 4:
            raise ValueError("Choose a less common password.")
        return value


class PendingUserOut(BaseModel):
    user_id: int
    full_name: str
    email: str
    email_verified: bool = False


def _password_rules(email: str, password: str) -> str:
    local = email.split("@")[0].lower()
    if password.lower() == email.lower() or (len(local) >= 4 and local in password.lower()):
        raise ValueError("Password must not contain the email address.")
    if password.lower() in COMMON_PASSWORDS or len(set(password)) < 4:
        raise ValueError("Choose a less common password.")
    return password


class StaffCreateIn(BaseModel):
    """An administrator creates an operator or another administrator. Buyers register themselves."""

    model_config = ConfigDict(extra="forbid")
    full_name: Name
    email: str = Field(..., min_length=5, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(..., min_length=10, max_length=72)
    role: Literal["OPERATOR", "ADMIN"]
    cooperative_id: int | None = Field(None, gt=0)

    @model_validator(mode="after")
    def _checks(self) -> "StaffCreateIn":
        _password_rules(self.email, self.password)
        if self.role == "OPERATOR" and self.cooperative_id is None:
            raise ValueError("Choose the cooperative this operator works for.")
        if self.role == "ADMIN" and self.cooperative_id is not None:
            raise ValueError("An administrator does not belong to one cooperative.")
        return self


class AccountPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_active: bool


class PasswordReset(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: str = Field(..., min_length=10, max_length=72)


class CooperativeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Name
    state_name: Name
    county_name: Name
