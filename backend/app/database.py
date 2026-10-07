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


def init_schema(conn: sqlite3.Connection, schema_path: Path = SCHEMA_PATH) -> None:
    """Create all tables. Safe to run more than once (CREATE TABLE IF NOT EXISTS)."""
    conn.executescript(schema_path.read_text(encoding="utf-8"))
    conn.commit()


def get_db() -> Iterator[sqlite3.Connection]:
    """FastAPI dependency: one connection per request, always closed."""
    conn = connect(per_request=True)
    try:
        yield conn
    finally:
        conn.close()
