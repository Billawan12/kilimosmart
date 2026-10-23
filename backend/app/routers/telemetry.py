"""Ingest: a field node posts a reading; the system checks it, stores it, runs the rules and sends any SMS."""
import logging
import sqlite3
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from app.config import Settings, get_settings
from app.database import get_db
from app.errors import ValidationFailed, friendly
from app.schemas.telemetry import IngestOut, ReadingIn
from app.security.rate_limit import minutes_text
from app.security.node_keys import generate_node_key, hash_node_key, verify_node_key
from app.services.rules_engine import deliver, queue_alerts
from app.services.sms import SmsProvider, get_sms_provider

router = APIRouter(prefix="/api/v1/telemetry", tags=["telemetry"])
audit = logging.getLogger("kilimosmart.security")
MAX_BODY_BYTES = 4096
_DUMMY_HASH = hash_node_key(generate_node_key())  # so an unknown device costs the same as a wrong key
_BAD_CREDENTIALS = "Invalid device credentials."


def _reject(conn: sqlite3.Connection, raw: bytes, reason: str, code: int, detail: str, fields: dict | None = None):
    """Record why a reading was refused (admins read this log), then answer the node."""
    conn.execute("INSERT INTO ingest_rejections(raw_body, reason) VALUES (?, ?)", (raw[:500].decode("utf-8", errors="replace"), reason[:300]))
    conn.commit()
    if fields:
        raise ValidationFailed(fields)
    raise HTTPException(code, detail)


def _process(raw: bytes, key: str | None, conn: sqlite3.Connection, provider: SmsProvider, settings: Settings) -> dict:
    if len(raw) > MAX_BODY_BYTES:
        _reject(conn, raw, "body too large", 413, "The request is too large.")
    if not key:
        _reject(conn, raw, "missing node key", 401, _BAD_CREDENTIALS)
    try:
        reading = ReadingIn.model_validate_json(raw, strict=True)
    except ValidationError as e:
        fields: dict[str, str] = {}
        for err in e.errors():
            loc = [str(x) for x in err.get("loc", ())]
            fields.setdefault(loc[-1] if loc else "_form", friendly(err))
        _reject(conn, raw, "invalid reading: " + "; ".join(f"{k}: {v}" for k, v in fields.items()), 422, "", fields)

    node = conn.execute("SELECT node_id, node_key_hash, status FROM sensor_nodes WHERE device_uid = ?", (reading.device_uid,)).fetchone()
    if node is None:
        verify_node_key(key, _DUMMY_HASH)
        _reject(conn, raw, f"unknown device {reading.device_uid}", 401, _BAD_CREDENTIALS)
    if not verify_node_key(key, node["node_key_hash"]):
        _reject(conn, raw, f"wrong key for {reading.device_uid}", 401, _BAD_CREDENTIALS)
    if node["status"] != "ACTIVE":
        _reject(conn, raw, f"inactive node {reading.device_uid}", 403, "This node is switched off.")

    recorded = reading.recorded_at.astimezone(timezone.utc).replace(microsecond=0)
    now = datetime.now(timezone.utc)
    if recorded > now + timedelta(minutes=settings.max_future_skew_minutes):
        _reject(conn, raw, "recorded_at is in the future", 422, "", {"recorded_at": "This time is in the future. Check the node's clock."})
    if recorded < now - timedelta(days=settings.max_reading_age_days):
        _reject(conn, raw, "recorded_at is too old", 422, "", {"recorded_at": f"This time is more than {settings.max_reading_age_days} days old."})
    stamp = recorded.strftime("%Y-%m-%dT%H:%M:%SZ")
    if conn.execute("SELECT 1 FROM telemetry_readings WHERE node_id = ? AND recorded_at = ?", (node["node_id"], stamp)).fetchone():
        _reject(conn, raw, "duplicate reading", 409, "A reading for this time was already received.")

    return store_reading(conn, node["node_id"], reading.soil_moisture_percentage, reading.ambient_temperature_c,
                         reading.agronomic_index, stamp, provider, settings)


def store_reading(conn: sqlite3.Connection, node_id: int, moisture: float, temp: float, index: float, stamp: str,
                  provider: SmsProvider, settings: Settings) -> dict:
    """Save one checked reading, run the rules and send any SMS. Used by ingest and by the operator drill."""
    reading_id = conn.execute(
        "INSERT INTO telemetry_readings(node_id, soil_moisture_percentage, ambient_temperature_c, agronomic_index, recorded_at) VALUES (?, ?, ?, ?, ?)",
        (node_id, moisture, temp, index, stamp),
    ).lastrowid
    conn.commit()
    alerts = queue_alerts(conn, reading_id, provider.name, settings.alert_cooldown_hours)
    deliver(conn, provider, alerts)
    return {"reading_id": reading_id, "recorded_at": stamp,
            "alerts": [{"rule_id": a.rule_id, "severity": a.severity, "metric": a.metric, "sms_id": a.sms_id, "sms_status": a.sms_status} for a in alerts]}


@router.post("", response_model=IngestOut, status_code=status.HTTP_201_CREATED)
async def ingest(request: Request, x_node_key: str | None = Header(default=None), conn: sqlite3.Connection = Depends(get_db),
                 provider: SmsProvider = Depends(get_sms_provider)):
    ip = request.client.host if request.client else "unknown"
    limiter = request.app.state.ingest_reject_limiter
    wait = limiter.retry_after(ip)
    if wait:
        # Refused without touching the database, so a flood of bad requests cannot fill the rejection log.
        audit.warning("ingest_limited ip=%s retry_in=%ss", ip, wait)
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, f"Too many refused readings. Try again in {minutes_text(wait)}.",
                            headers={"Retry-After": str(wait)})
    raw = await request.body()
    try:
        return await run_in_threadpool(_process, raw, x_node_key, conn, provider, get_settings())
    except (HTTPException, ValidationFailed) as e:
        # A repeated reading (409) is a normal retry by a node and does not count against it.
        if getattr(e, "status_code", 422) != 409:
            limiter.record(ip)
        raise
