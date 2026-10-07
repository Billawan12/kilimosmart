"""Small lookup lists the forms need (crops, counties, cooperatives)."""
import sqlite3

from fastapi import APIRouter, Depends

from app.database import get_db
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.scope import read_scope

router = APIRouter(prefix="/api/v1", tags=["reference"])


@router.get("/crops")
def crops(conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(require_role("OPERATOR", "ADMIN", "BUYER"))):
    return [dict(r) for r in conn.execute("SELECT crop_code, crop_name FROM crops ORDER BY crop_name").fetchall()]


@router.get("/regions")
def regions(conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(require_role("OPERATOR", "ADMIN", "BUYER"))):
    return [dict(r) for r in conn.execute("SELECT state_name, county_name FROM geographic_regions ORDER BY county_name").fetchall()]


@router.get("/cooperatives")
def cooperatives(conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(require_role("OPERATOR", "ADMIN"))):
    coop = read_scope(user)
    sql = "SELECT c.cooperative_id, c.name, g.county_name FROM cooperatives c JOIN geographic_regions g ON g.region_id = c.region_id"
    rows = conn.execute(sql + (" WHERE c.cooperative_id = ?" if coop is not None else "") + " ORDER BY c.name", [coop] if coop is not None else []).fetchall()
    return [dict(r) for r in rows]
