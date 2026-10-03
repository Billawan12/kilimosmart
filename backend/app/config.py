"""Application settings, read from environment variables (see .env.example)."""
import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
# Read backend/.env if it exists. Real environment variables always win.
load_dotenv(BASE_DIR / ".env")


@dataclass(frozen=True)
class Settings:
    jwt_secret: str
    database_path: str
    jwt_expire_hours: int
    bcrypt_rounds: int
    cors_origins: tuple[str, ...]


def get_settings() -> Settings:
    """Build settings from the environment each call so tests can override them."""
    secret = os.environ.get("JWT_SECRET", "")
    if len(secret) < 32:
        raise RuntimeError(
            "JWT_SECRET must be set to a random string of at least 32 characters. "
            "Copy .env.example to .env and set it."
        )
    origins = os.environ.get("CORS_ORIGINS", "http://localhost:5173")
    return Settings(
        jwt_secret=secret,
        database_path=os.environ.get("DATABASE_PATH", str(BASE_DIR / "kilimosmart.db")),
        jwt_expire_hours=int(os.environ.get("JWT_EXPIRE_HOURS", "24")),
        bcrypt_rounds=int(os.environ.get("BCRYPT_ROUNDS", "12")),
        cors_origins=tuple(o.strip() for o in origins.split(",") if o.strip()),
    )
