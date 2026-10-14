"""System reports: what the alerts, messages, nodes and stock say, so staff can decide what to do next."""
import csv
import io
import sqlite3
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query, Response

from app.database import get_db
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.scope import read_scope

router = APIRouter(prefix="/api/v1/reports", tags=["reports"])
STAFF = require_role("OPERATOR", "ADMIN")
SILENT_AFTER_HOURS = 24  # an active node with no reading for this long needs a look

_ALERTS_FROM = """
FROM alert_events e
JOIN alert_rules r ON r.rule_id = e.rule_id
JOIN crops cr ON cr.crop_id = r.crop_id
JOIN farmers f ON f.farmer_id = e.farmer_id
JOIN cooperatives c ON c.cooperative_id = f.cooperative_id
JOIN geographic_regions g ON g.region_id = c.region_id
"""
_CATEGORIES = """
CASE
  WHEN reason LIKE 'missing node key%' THEN 'Missing node key'
  WHEN reason LIKE 'wrong key%' THEN 'Wrong node key'
  WHEN reason LIKE 'unknown device%' THEN 'Unknown device'
  WHEN reason LIKE 'inactive node%' THEN 'Node switched off'
  WHEN reason LIKE 'invalid reading%' THEN 'Invalid reading'
  WHEN reason LIKE 'recorded_at%' THEN 'Wrong time on reading'
  WHEN reason LIKE 'duplicate reading%' THEN 'Duplicate reading'
  WHEN reason LIKE 'body too large%' THEN 'Request too large'
  ELSE 'Other'
END
"""


def _stamp(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%d %H:%M:%S")  # the format SQLite's datetime('now') writes


def _scope(user: UserOut, cooperative_id: int | None, column: str) -> tuple[str, list]:
    coop = read_scope(user, cooperative_id)
    return (f" AND {column} = ?", [coop]) if coop is not None else ("", [])


@router.get("/summary", response_model=None)
def summary(
    days: int = Query(30, ge=1, le=365),
    cooperative_id: int | None = Query(None, gt=0),
    conn: sqlite3.Connection = Depends(get_db),
    user: UserOut = Depends(STAFF),
):
    now = datetime.now(timezone.utc)
    since = _stamp(now - timedelta(days=days))
    since_iso = (now - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")
    f_sql, f_par = _scope(user, cooperative_id, "f.cooperative_id")

    alerts = [dict(r) for r in conn.execute(
        "SELECT g.county_name, cr.crop_code, r.metric, r.severity, COUNT(*) AS alerts "
        f"{_ALERTS_FROM} WHERE e.created_at >= ?{f_sql} "
        "GROUP BY g.county_name, cr.crop_code, r.metric, r.severity "
        "ORDER BY g.county_name, cr.crop_code, r.severity, r.metric", [since, *f_par])]

    sms = {s: 0 for s in ("QUEUED", "SENT", "FAILED")}
    for r in conn.execute(
            "SELECT s.status, COUNT(*) AS n FROM sms_messages s JOIN alert_events e ON e.event_id = s.event_id "
            f"JOIN farmers f ON f.farmer_id = e.farmer_id WHERE s.created_at >= ?{f_sql} GROUP BY s.status", [since, *f_par]):
        sms[r["status"]] = r["n"]
    sms_total = sum(sms.values())

    readings = [dict(r) for r in conn.execute(
        "SELECT g.county_name, cr.crop_code, COUNT(*) AS readings, ROUND(AVG(t.soil_moisture_percentage), 1) AS avg_moisture, "
        "ROUND(MIN(t.soil_moisture_percentage), 1) AS min_moisture, ROUND(MAX(t.ambient_temperature_c), 1) AS max_temperature "
        "FROM telemetry_readings t JOIN sensor_nodes n ON n.node_id = t.node_id JOIN crops cr ON cr.crop_id = n.crop_id "
        "JOIN farmers f ON f.farmer_id = n.farmer_id JOIN cooperatives c ON c.cooperative_id = f.cooperative_id "
        f"JOIN geographic_regions g ON g.region_id = c.region_id WHERE t.recorded_at >= ?{f_sql} "
        "GROUP BY g.county_name, cr.crop_code ORDER BY g.county_name, cr.crop_code", [since_iso, *f_par])]

    nodes = []
    for r in conn.execute(
            "SELECT n.node_id, n.device_uid, n.status, f.full_name AS farmer_name, g.county_name, cr.crop_code, "
            "(SELECT MAX(recorded_at) FROM telemetry_readings t WHERE t.node_id = n.node_id) AS last_reading_at "
            "FROM sensor_nodes n JOIN farmers f ON f.farmer_id = n.farmer_id JOIN crops cr ON cr.crop_id = n.crop_id "
            "JOIN cooperatives c ON c.cooperative_id = f.cooperative_id JOIN geographic_regions g ON g.region_id = c.region_id "
            f"WHERE 1 = 1{f_sql} ORDER BY g.county_name, n.device_uid", f_par):
        d = dict(r)
        hours = None
        if d["last_reading_at"]:
            last = datetime.strptime(d["last_reading_at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
            hours = round((now - last).total_seconds() / 3600, 1)
        d["hours_since_last_reading"] = hours
        d["silent"] = d["status"] == "ACTIVE" and (hours is None or hours > SILENT_AFTER_HOURS)
        nodes.append(d)

    repeat = [dict(r) for r in conn.execute(
        "SELECT f.farmer_id, f.full_name AS farmer_name, g.county_name, group_concat(DISTINCT cr.crop_code) AS crops, "
        "COUNT(*) AS alerts, MAX(e.created_at) AS last_alert_at "
        f"{_ALERTS_FROM} WHERE e.created_at >= ?{f_sql} GROUP BY f.farmer_id "
        "ORDER BY alerts DESC, last_alert_at DESC LIMIT 5", [since, *f_par])]

    l_sql, l_par = _scope(user, cooperative_id, "l.cooperative_id")
    harvest = [dict(r) for r in conn.execute(
        "SELECT g.county_name, cr.crop_code, l.status, COUNT(*) AS listings, SUM(l.volume_kg) AS volume_kg, "
        "ROUND(SUM(l.volume_kg * l.asking_price_ssp_per_kg) / SUM(l.volume_kg), 2) AS average_price_ssp_per_kg "
        "FROM market_listings l JOIN cooperatives c ON c.cooperative_id = l.cooperative_id "
        "JOIN geographic_regions g ON g.region_id = c.region_id JOIN crops cr ON cr.crop_id = l.crop_id "
        f"WHERE l.status <> 'WITHDRAWN'{l_sql} GROUP BY g.county_name, cr.crop_code, l.status "
        "ORDER BY g.county_name, cr.crop_code, l.status", l_par)]

    rejections = None
    if user.role == "ADMIN":
        rejections = [dict(r) for r in conn.execute(
            f"SELECT {_CATEGORIES} AS category, COUNT(*) AS refused FROM ingest_rejections WHERE created_at >= ? "
            "GROUP BY category ORDER BY refused DESC", [since])]

    critical = sum(a["alerts"] for a in alerts if a["severity"] == "CRITICAL")
    silent = [n for n in nodes if n["silent"]]
    attention = []
    if silent:
        names = ", ".join(n["device_uid"] for n in silent[:3]) + (" and more" if len(silent) > 3 else "")
        attention.append({"level": "warning", "text": f"{len(silent)} active node{'s' if len(silent) != 1 else ''} sent no reading in the last {SILENT_AFTER_HOURS} hours: {names}. Check power, connection or the node key."})
    if sms["FAILED"]:
        attention.append({"level": "warning", "text": f"{sms['FAILED']} SMS failed to send. The farmers were not told; check the SMS log and the gateway."})
    if critical:
        attention.append({"level": "info", "text": f"{critical} critical alert{'s' if critical != 1 else ''} in the last {days} days. Follow up with the farmers who had repeat alerts below."})
    if rejections and sum(r["refused"] for r in rejections):
        attention.append({"level": "info", "text": f"{sum(r['refused'] for r in rejections)} readings were refused. See the breakdown for the main reason."})

    return {
        "period_days": days, "generated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "totals": {"alerts": sum(a["alerts"] for a in alerts), "critical_alerts": critical, "sms": sms_total, "sms_failed": sms["FAILED"],
                   "sms_delivery_rate": round(sms["SENT"] / sms_total * 100, 1) if sms_total else None,
                   "nodes_silent": len(silent), "nodes_active": sum(1 for n in nodes if n["status"] == "ACTIVE")},
        "attention": attention, "alerts": alerts, "sms": sms, "readings": readings, "nodes": nodes,
        "repeat_alerts": repeat, "harvest": harvest, "rejections": rejections,
    }


def _safe(value) -> str:
    """Stop a spreadsheet treating a cell as a formula (CSV injection)."""
    s = "" if value is None else str(value)
    return "'" + s if s[:1] in ("=", "+", "-", "@", "\t", "\r") else s


@router.get("/alerts.csv", response_model=None)
def alerts_csv(
    days: int = Query(30, ge=1, le=365),
    cooperative_id: int | None = Query(None, gt=0),
    conn: sqlite3.Connection = Depends(get_db),
    user: UserOut = Depends(STAFF),
):
    """The alert log as a spreadsheet file. Phone numbers are not included."""
    since = _stamp(datetime.now(timezone.utc) - timedelta(days=days))
    f_sql, f_par = _scope(user, cooperative_id, "f.cooperative_id")
    rows = conn.execute(
        "SELECT e.created_at, g.county_name, c.name AS cooperative, f.full_name AS farmer, cr.crop_code, r.metric, r.severity, "
        "COALESCE(s.status, 'NONE') AS sms_status "
        f"{_ALERTS_FROM} LEFT JOIN sms_messages s ON s.event_id = e.event_id WHERE e.created_at >= ?{f_sql} "
        "ORDER BY e.created_at DESC, e.event_id DESC", [since, *f_par]).fetchall()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["time_utc", "county", "cooperative", "farmer", "crop", "metric", "severity", "sms_status"])
    for r in rows:
        w.writerow([_safe(x) for x in tuple(r)])
    return Response(buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="kilimosmart-alerts-{days}d.csv"'})
