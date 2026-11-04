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
    sms_provider: str            # LOG (default) or AFRICAS_TALKING
    sms_log_path: str
    at_username: str
    at_api_key: str
    at_sender_id: str
    at_sandbox: bool
    alert_cooldown_hours: float  # the same rule will not text the same node's farmer again inside this window
    max_future_skew_minutes: int  # a node clock may run this far ahead of the server
    max_reading_age_days: int     # readings older than this are refused
    login_max_failures: int       # wrong passwords allowed per account and address inside the window
    login_ip_max_failures: int    # wrong passwords allowed per address, across all accounts
    login_window_minutes: int     # length of that window; the lock lifts itself when it passes
    register_max_per_hour: int    # access requests allowed per address per hour
    ingest_reject_max_per_minute: int  # refused readings allowed per address per minute before it is told to slow down
    email_log_path: str          # the email "outbox": every message the system would send is written here
    public_base_url: str         # used to build the link in the verification email
    verify_hours: int            # how long a verification link works
    sms_inbound_secret: str      # shared secret the SMS gateway sends with inbound texts; empty switches the endpoint off


def get_settings() -> Settings:
    """Build settings from the environment each call so tests can override them."""
    secret = os.environ.get("JWT_SECRET", "")
    if len(secret) < 32:
        raise RuntimeError(
            "JWT_SECRET must be set to a random string of at least 32 characters. "
            "Copy .env.example to .env and set it."
        )
    origins = os.environ.get("CORS_ORIGINS", "http://localhost:5173")
    provider = os.environ.get("SMS_PROVIDER", "LOG").strip().upper()
    if provider not in ("LOG", "AFRICAS_TALKING"):
        raise RuntimeError("SMS_PROVIDER must be LOG or AFRICAS_TALKING.")
    at_key = os.environ.get("AFRICASTALKING_API_KEY", "").strip()
    if provider == "AFRICAS_TALKING" and not at_key:
        raise RuntimeError("SMS_PROVIDER is AFRICAS_TALKING but AFRICASTALKING_API_KEY is empty.")
    return Settings(
        jwt_secret=secret,
        database_path=os.environ.get("DATABASE_PATH", str(BASE_DIR / "kilimosmart.db")),
        jwt_expire_hours=int(os.environ.get("JWT_EXPIRE_HOURS", "24")),
        bcrypt_rounds=int(os.environ.get("BCRYPT_ROUNDS", "12")),
        cors_origins=tuple(o.strip() for o in origins.split(",") if o.strip()),
        sms_provider=provider,
        sms_log_path=os.environ.get("SMS_LOG_PATH", str(BASE_DIR / "sms_outbox.log")),
        at_username=os.environ.get("AFRICASTALKING_USERNAME", "sandbox").strip() or "sandbox",
        at_api_key=at_key,
        at_sender_id=os.environ.get("AFRICASTALKING_SENDER_ID", "").strip(),
        at_sandbox=os.environ.get("AFRICASTALKING_SANDBOX", "true").strip().lower() != "false",
        alert_cooldown_hours=float(os.environ.get("ALERT_COOLDOWN_HOURS", "24")),
        max_future_skew_minutes=int(os.environ.get("MAX_FUTURE_SKEW_MINUTES", "5")),
        max_reading_age_days=int(os.environ.get("MAX_READING_AGE_DAYS", "30")),
        login_max_failures=int(os.environ.get("LOGIN_MAX_FAILURES", "5")),
        login_ip_max_failures=int(os.environ.get("LOGIN_IP_MAX_FAILURES", "20")),
        login_window_minutes=int(os.environ.get("LOGIN_WINDOW_MINUTES", "15")),
        register_max_per_hour=int(os.environ.get("REGISTER_MAX_PER_HOUR", "5")),
        ingest_reject_max_per_minute=int(os.environ.get("INGEST_REJECT_MAX_PER_MINUTE", "30")),
        email_log_path=os.environ.get("EMAIL_LOG_PATH", str(BASE_DIR / "email_outbox.log")),
        public_base_url=os.environ.get("PUBLIC_BASE_URL", "http://localhost:5173").rstrip("/"),
        verify_hours=int(os.environ.get("VERIFY_HOURS", "48")),
        sms_inbound_secret=os.environ.get("SMS_INBOUND_SECRET", "").strip(),
    )
