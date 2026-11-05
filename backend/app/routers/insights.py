"""Evidence the cooperative can show: did farmers act on alerts, did texts arrive, and what did they cost."""
import sqlite3
from datetime import datetime, timedelta, timezone
from statistics import median

from fastapi import APIRouter, Depends, Query

from app.database import get_db
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.scope import read_scope

router = APIRouter(prefix="/api/v1/insights", tags=["insights"])
STAFF = require_role("OPERATOR", "ADMIN")


def _since(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d %H:%M:%S")


def _minutes(a: str, b: str) -> float:
    fmt = "%Y-%m-%d %H:%M:%S"
    return (datetime.strptime(b, fmt) - datetime.strptime(a, fmt)).total_seconds() / 60


@router.get("/response")
def response(days: int = Query(30, ge=1, le=365), cooperative_id: int | None = Query(None, gt=0),
             conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    """Of the alert texts that were sent, how many farmers answered, what they said, and how fast."""
    coop = read_scope(user, cooperative_id)
    extra, params = (" AND f.cooperative_id = ?", [coop]) if coop is not None else ("", [])
    rows = conn.execute(
        "SELECT s.created_at AS sent_at, a.acknowledged_at, a.outcome FROM sms_messages s "
        "JOIN alert_events e ON e.event_id = s.event_id JOIN farmers f ON f.farmer_id = e.farmer_id "
        "LEFT JOIN alert_acknowledgements a ON a.event_id = e.event_id "
        f"WHERE s.status = 'SENT' AND s.created_at >= ?{extra}", [_since(days), *params]).fetchall()
    sent = len(rows)
    replied = [r for r in rows if r["acknowledged_at"]]
    acted = sum(1 for r in replied if r["outcome"] == "ACTED")
    could_not = len(replied) - acted
    waits = [m for m in (_minutes(r["sent_at"], r["acknowledged_at"]) for r in replied) if m >= 0]
    open_calls = conn.execute("SELECT COUNT(*) FROM call_tasks c WHERE c.status = 'OPEN'" + (" AND c.cooperative_id = ?" if coop is not None else ""), params).fetchone()[0]
    return {"days": days, "alerts_sent": sent, "replies": len(replied), "acted": acted, "could_not_act": could_not,
            "reply_rate": round(len(replied) / sent, 3) if sent else None, "acted_rate": round(acted / sent, 3) if sent else None,
            "median_minutes_to_reply": round(median(waits), 1) if waits else None, "calls_waiting": open_calls}


@router.get("/messages")
def messages(days: int = Query(30, ge=1, le=365), cooperative_id: int | None = Query(None, gt=0),
             conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    """Texts sent, what the carrier said about delivery, and what they cost where the gateway reported a price."""
    coop = read_scope(user, cooperative_id)
    since = _since(days)
    out: dict = {"days": days}
    extra, params = (" AND f.cooperative_id = ?", [coop]) if coop is not None else ("", [])
    alerts = conn.execute(
        "SELECT s.status, s.delivery_status, s.cost_amount, s.cost_currency FROM sms_messages s JOIN alert_events e ON e.event_id = s.event_id "
        f"JOIN farmers f ON f.farmer_id = e.farmer_id WHERE s.created_at >= ?{extra}", [since, *params]).fetchall()
    bulk = conn.execute(
        "SELECT o.status, NULL AS delivery_status, o.cost_amount, o.cost_currency FROM outbound_texts o JOIN farmers f ON f.farmer_id = o.farmer_id "
        f"WHERE o.created_at >= ?{extra}", [since, *params]).fetchall()
    rows = list(alerts) + list(bulk)
    out["texts"] = len(rows)
    out["accepted_by_gateway"] = sum(1 for r in rows if r["status"] == "SENT")
    out["failed"] = sum(1 for r in rows if r["status"] == "FAILED")
    known = [r for r in rows if r["delivery_status"]]
    out["delivery_reported"] = len(known)
    out["delivered"] = sum(1 for r in known if r["delivery_status"].lower() in ("success", "delivered"))
    out["delivery_failed"] = sum(1 for r in known if r["delivery_status"].lower() in ("failed", "rejected"))
    costs: dict[str, float] = {}
    priced = 0
    for r in rows:
        if r["cost_amount"] is not None and r["cost_currency"]:
            costs[r["cost_currency"]] = round(costs.get(r["cost_currency"], 0.0) + r["cost_amount"], 4)
            priced += 1
    out["costs"] = [{"currency": c, "amount": a} for c, a in sorted(costs.items())]
    out["texts_with_price"] = priced
    return out
