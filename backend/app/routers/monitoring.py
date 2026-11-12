"""Read-only views over what the system has done: SMS log, rejected readings, and the overview."""
import sqlite3

from fastapi import APIRouter, Depends, Query

from app.database import get_db
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.scope import read_scope

STAFF = require_role("OPERATOR", "ADMIN")
ADMIN = require_role("ADMIN")
sms_router = APIRouter(prefix="/api/v1/sms", tags=["sms"])
rejections_router = APIRouter(prefix="/api/v1/rejections", tags=["rejections"])
overview_router = APIRouter(prefix="/api/v1/overview", tags=["overview"])

_SMS = """
SELECT s.sms_id, s.created_at, f.full_name AS farmer_name, s.phone_number, s.body, s.provider, s.status,
       (SELECT a.acknowledged_at FROM alert_acknowledgements a WHERE a.event_id = s.event_id) AS acknowledged_at,
       (SELECT a.outcome FROM alert_acknowledgements a WHERE a.event_id = s.event_id) AS reply_outcome
FROM sms_messages s
JOIN alert_events e ON e.event_id = s.event_id
JOIN farmers f ON f.farmer_id = e.farmer_id
"""


@sms_router.get("")
def sms_log(limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0), conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    coop = read_scope(user)
    sql = _SMS + (" WHERE f.cooperative_id = ?" if coop is not None else "") + " ORDER BY s.sms_id DESC LIMIT ? OFFSET ?"
    params = ([coop] if coop is not None else []) + [limit, offset]
    return [dict(r) for r in conn.execute(sql, params).fetchall()]


@rejections_router.get("")
def rejected_readings(limit: int = Query(100, ge=1, le=500), conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(ADMIN)):
    rows = conn.execute("SELECT rejection_id, substr(raw_body, 1, 500) AS raw_body, reason, created_at FROM ingest_rejections ORDER BY rejection_id DESC LIMIT ?", (limit,)).fetchall()
    return [dict(r) for r in rows]


@overview_router.get("")
def overview(conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    coop = read_scope(user)
    f_where, p = (" WHERE f.cooperative_id = ?", [coop]) if coop is not None else ("", [])

    def one(sql: str, params: list) -> int:
        return conn.execute(sql, params).fetchone()[0]

    def and_(extra: str) -> str:
        return (f_where + " AND " + extra) if f_where else (" WHERE " + extra)

    nodes_from = "FROM sensor_nodes n JOIN farmers f ON f.farmer_id = n.farmer_id"
    recent = [dict(r) for r in conn.execute(_SMS + f_where + " ORDER BY s.sms_id DESC LIMIT 3", p).fetchall()]
    return {
        "farmers": one("SELECT COUNT(*) FROM farmers f" + f_where, p),
        "nodes_total": one(f"SELECT COUNT(*) {nodes_from}" + f_where, p),
        "nodes_active": one(f"SELECT COUNT(*) {nodes_from}" + and_("n.status = 'ACTIVE'"), p),
        "alerts_24h": one("SELECT COUNT(*) FROM alert_events e JOIN farmers f ON f.farmer_id = e.farmer_id" + and_("e.created_at >= datetime('now', '-1 day')"), p),
        "sms_24h": one("SELECT COUNT(*) FROM sms_messages s JOIN alert_events e ON e.event_id = s.event_id JOIN farmers f ON f.farmer_id = e.farmer_id" + and_("s.created_at >= datetime('now', '-1 day')"), p),
        "listings_available": one("SELECT COUNT(*) FROM market_listings l" + (" WHERE l.cooperative_id = ? AND l.status = 'AVAILABLE'" if coop is not None else " WHERE l.status = 'AVAILABLE'"), p),
        "recent_sms": recent,
    }
