"""Who may touch which cooperative's records (simple tenancy)."""
import sqlite3

from fastapi import HTTPException, status

from app.errors import FieldError
from app.schemas.user import UserOut


def read_scope(user: UserOut, requested: int | None = None) -> int | None:
    """Cooperative id to filter reads by. Operators are pinned to their own; admins may choose."""
    return user.cooperative_id if user.role == "OPERATOR" else requested


def create_scope(conn: sqlite3.Connection, user: UserOut, requested: int | None) -> int:
    """Cooperative a new record belongs to. Operators cannot create for anyone else."""
    if user.role == "OPERATOR":
        if requested is not None and requested != user.cooperative_id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only add records for your own cooperative.")
        return int(user.cooperative_id)
    if requested is None:
        raise FieldError("cooperative_id", "Choose a cooperative.")
    if conn.execute("SELECT 1 FROM cooperatives WHERE cooperative_id = ?", (requested,)).fetchone() is None:
        raise FieldError("cooperative_id", "That cooperative does not exist.")
    return requested


def like_pattern(term: str) -> str:
    """Escape LIKE wildcards in user input so a search for '%' or '_' means those characters."""
    return "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def crop_id_for(conn: sqlite3.Connection, crop_code: str) -> int:
    row = conn.execute("SELECT crop_id FROM crops WHERE crop_code = ?", (crop_code,)).fetchone()
    if row is None:
        raise FieldError("crop_code", "Unknown crop.")
    return row["crop_id"]
