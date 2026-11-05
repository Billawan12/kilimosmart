"""SQLite access using the standard library and explicit, parameterised SQL (no ORM)."""
import sqlite3
from collections.abc import Iterator
from pathlib import Path

from app.config import BASE_DIR, get_settings

SCHEMA_PATH = BASE_DIR / "schema.sql"


def connect(path: str | None = None, *, per_request: bool = False) -> sqlite3.Connection:
    """Open a connection with foreign keys enforced and rows readable by column name.

    A per-request connection is opened and closed by FastAPI, which may run those two steps on
    different worker threads. Each such connection serves exactly one request, so it is never used
    by two threads at once and it is safe to lift SQLite's same-thread check for it.
    """
    conn = sqlite3.connect(path or get_settings().database_path, check_same_thread=not per_request, timeout=5)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 5000")  # wait briefly instead of failing when another request is writing
    if per_request:
        conn.execute("PRAGMA journal_mode = WAL")  # readers do not block the writer
    return conn


# Columns added after the first release. A new database gets them from schema.sql; an older one is upgraded here.
# SQLite cannot add a column "if not exists", so each one is checked first. Existing rows take the default.
NEW_COLUMNS = [
    ("farmers", "contact_channel", "TEXT NOT NULL DEFAULT 'SMS' CHECK (contact_channel IN ('SMS', 'CALL'))"),
    ("farmers", "consent_at", "TEXT"),
    ("farmers", "consent_source", "TEXT NOT NULL DEFAULT 'UNRECORDED' CHECK (consent_source IN ('UNRECORDED', 'OPERATOR', 'SMS', 'IMPORT'))"),
    ("farmers", "weekly_prices", "INTEGER NOT NULL DEFAULT 0 CHECK (weekly_prices IN (0, 1))"),
    ("sensor_nodes", "site_name", "TEXT NOT NULL DEFAULT '' CHECK (length(site_name) <= 80)"),
    ("alert_templates", "review_status", "TEXT NOT NULL DEFAULT 'NEEDS_REVIEW' CHECK (review_status IN ('NEEDS_REVIEW', 'APPROVED'))"),
    ("alert_templates", "reviewed_by", "TEXT NOT NULL DEFAULT '' CHECK (length(reviewed_by) <= 100)"),
    ("alert_templates", "reviewed_at", "TEXT"),
    ("alert_rules", "source_note", "TEXT NOT NULL DEFAULT '' CHECK (length(source_note) <= 300)"),
    ("alert_rules", "reviewed_by", "TEXT NOT NULL DEFAULT '' CHECK (length(reviewed_by) <= 100)"),
    ("alert_rules", "reviewed_at", "TEXT"),
    ("sms_messages", "delivery_status", "TEXT"),
    ("sms_messages", "delivered_at", "TEXT"),
    ("sms_messages", "cost_amount", "REAL CHECK (cost_amount IS NULL OR cost_amount >= 0)"),
    ("sms_messages", "cost_currency", "TEXT"),
    ("alert_acknowledgements", "outcome", "TEXT NOT NULL DEFAULT 'ACTED' CHECK (outcome IN ('ACTED', 'COULD_NOT'))"),
]


def upgrade_columns(conn: sqlite3.Connection) -> None:
    for table, column, ddl in NEW_COLUMNS:
        have = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})")}
        if column not in have:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")


def init_schema(conn: sqlite3.Connection, schema_path: Path = SCHEMA_PATH) -> None:
    """Create all tables and add any column an older database lacks. Safe to run more than once."""
    conn.executescript(schema_path.read_text(encoding="utf-8"))
    upgrade_columns(conn)
    conn.commit()


def get_db() -> Iterator[sqlite3.Connection]:
    """FastAPI dependency: one connection per request, always closed."""
    conn = connect(per_request=True)
    try:
        yield conn
    finally:
        conn.close()
