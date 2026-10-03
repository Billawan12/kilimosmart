"""SQLite access using the standard library and explicit, parameterised SQL (no ORM)."""
import sqlite3
from collections.abc import Iterator
from pathlib import Path

from app.config import BASE_DIR, get_settings

SCHEMA_PATH = BASE_DIR / "schema.sql"


def connect(path: str | None = None) -> sqlite3.Connection:
    """Open a connection with foreign keys enforced and rows readable by column name."""
    conn = sqlite3.connect(path or get_settings().database_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_schema(conn: sqlite3.Connection, schema_path: Path = SCHEMA_PATH) -> None:
    """Create all tables. Safe to run more than once (CREATE TABLE IF NOT EXISTS)."""
    conn.executescript(schema_path.read_text(encoding="utf-8"))
    conn.commit()


def get_db() -> Iterator[sqlite3.Connection]:
    """FastAPI dependency: one connection per request, always closed."""
    conn = connect()
    try:
        yield conn
    finally:
        conn.close()
