"""The rule engine: compare one stored reading with the crop's active rules and queue SMS alerts.

Deterministic on purpose: the same reading and the same rules always give the same alerts, so an
operator can always explain why a message was sent. No machine learning.
"""
from __future__ import annotations

import operator
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from app.services.sms import SmsProvider
from app.services.stages import current_stage, effective_threshold

OPS = {"LT": operator.lt, "LTE": operator.le, "GT": operator.gt, "GTE": operator.ge}
VALUE_COLUMN = {"SOIL_MOISTURE": "soil_moisture_percentage", "TEMPERATURE": "ambient_temperature_c", "AGRONOMIC_INDEX": "agronomic_index"}
SMS_LIMIT = 160          # one text of plain letters
SMS_LIMIT_ARABIC = 134   # Arabic needs the wider character set, which fits 67 letters a part; two parts at most


@dataclass
class Alert:
    event_id: int
    sms_id: int
    rule_id: int
    severity: str
    metric: str
    phone: str
    body: str
    sms_status: str = "QUEUED"


def parse_time(ts: str) -> datetime:
    return datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone(timezone.utc)


def sms_limit(body: str) -> int:
    """Plain letters fit 160 to a text. Any Arabic letter switches the whole text to the wider set (67 to a part)."""
    return SMS_LIMIT if body.isascii() else SMS_LIMIT_ARABIC


def _template_body(conn: sqlite3.Connection, rule: sqlite3.Row, language: str) -> str:
    """Pick the farmer's language when a template exists for it, otherwise fall back to the rule's own.

    A template still marked as a placeholder is never sent to a farmer.
    """
    own = conn.execute("SELECT template_key, locale, body FROM alert_templates WHERE template_id = ?", (rule["template_id"],)).fetchone()
    if language and language != own["locale"]:
        suffix = "_" + own["locale"]
        stem = own["template_key"][: -len(suffix)] if own["template_key"].endswith(suffix) else own["template_key"]
        other = conn.execute("SELECT body FROM alert_templates WHERE template_key = ? AND locale = ?", (f"{stem}_{language}", language)).fetchone()
        if other and "[PLACEHOLDER" not in other["body"]:
            return other["body"]
    return own["body"]


def _cooling_down(conn: sqlite3.Connection, node_id: int, rule_id: int, reading_id: int, this_time: datetime, hours: float) -> bool:
    row = conn.execute(
        "SELECT MAX(r.recorded_at) FROM alert_events e JOIN telemetry_readings r ON r.reading_id = e.reading_id "
        "WHERE r.node_id = ? AND e.rule_id = ? AND e.reading_id <> ?", (node_id, rule_id, reading_id)).fetchone()[0]
    if row is None:
        return False
    return abs(this_time - parse_time(row)) < timedelta(hours=hours)


def _recipients(conn: sqlite3.Connection, node_id: int, host_id: int) -> list[sqlite3.Row]:
    """The node's own farmer first, then every other farmer the station covers."""
    return conn.execute(
        "SELECT farmer_id, phone_number, preferred_language, contact_channel FROM farmers WHERE farmer_id = ? "
        "UNION SELECT f.farmer_id, f.phone_number, f.preferred_language, f.contact_channel FROM node_farmers nf "
        "JOIN farmers f ON f.farmer_id = nf.farmer_id WHERE nf.node_id = ? AND f.farmer_id <> ? ORDER BY 1",
        (host_id, node_id, host_id)).fetchall()


def queue_alerts(conn: sqlite3.Connection, reading_id: int, provider_name: str, cooldown_hours: float) -> list[Alert]:
    """Record an alert event for every farmer the station covers, and a QUEUED SMS for each who gets texts.

    A farmer who reads no texts gets a call task for staff instead. A farmer who texted STOP gets neither a text
    nor a call task; the event stays on record. While the crop is in a growth stage that has its own threshold
    for a rule, that threshold is used. Nothing is sent here.
    """
    r = conn.execute(
        "SELECT t.*, n.crop_id, n.farmer_id AS host_id FROM telemetry_readings t "
        "JOIN sensor_nodes n ON n.node_id = t.node_id WHERE t.reading_id = ?", (reading_id,)).fetchone()
    this_time = parse_time(r["recorded_at"])
    alerts: list[Alert] = []
    stage = current_stage(conn, r["host_id"], r["crop_id"], this_time.date())
    recipients = _recipients(conn, r["node_id"], r["host_id"])
    rules = conn.execute("SELECT * FROM alert_rules WHERE crop_id = ? AND is_active = 1 ORDER BY rule_id", (r["crop_id"],)).fetchall()
    for rule in rules:
        value = r[VALUE_COLUMN[rule["metric"]]]
        if not OPS[rule["operator"]](value, effective_threshold(conn, rule, stage)):
            continue
        if _cooling_down(conn, r["node_id"], rule["rule_id"], reading_id, this_time, cooldown_hours):
            continue
        for farmer in recipients:
            body = _template_body(conn, rule, farmer["preferred_language"]).replace("{value}", f"{value:.1f}")
            limit = sms_limit(body)
            if len(body) > limit:
                body = body[: limit - 3] + "..."
            coop = conn.execute("SELECT cooperative_id FROM farmers WHERE farmer_id = ?", (farmer["farmer_id"],)).fetchone()[0]
            event_id = conn.execute("INSERT INTO alert_events(reading_id, rule_id, farmer_id) VALUES (?, ?, ?)",
                                    (reading_id, rule["rule_id"], farmer["farmer_id"])).lastrowid
            if conn.execute("SELECT 1 FROM sms_optouts WHERE farmer_id = ?", (farmer["farmer_id"],)).fetchone():
                continue  # the alert is on record for the cooperative, but the farmer asked for no texts
            if farmer["contact_channel"] == "CALL":
                conn.execute("INSERT INTO call_tasks(cooperative_id, farmer_id, event_id, script) VALUES (?, ?, ?, ?)",
                             (coop, farmer["farmer_id"], event_id, body))
                continue
            sms_id = conn.execute("INSERT INTO sms_messages(event_id, phone_number, body, provider, status) VALUES (?, ?, ?, ?, 'QUEUED')",
                                  (event_id, farmer["phone_number"], body, provider_name)).lastrowid
            alerts.append(Alert(event_id, sms_id, rule["rule_id"], rule["severity"], rule["metric"], farmer["phone_number"], body))
    conn.commit()  # the alert is on record before any message leaves the building
    return alerts


def deliver(conn: sqlite3.Connection, provider: SmsProvider, alerts: list[Alert]) -> None:
    """Send each queued message and record the outcome. A provider failure never loses the alert."""
    for a in alerts:
        result = None
        try:
            result = provider.send(a.phone, a.body)
            ok, ref = result.ok, result.ref if result.ok else f"FAILED: {result.error}"[:200]
        except Exception as e:  # noqa: BLE001  a broken provider must not break ingest
            ok, ref = False, f"FAILED: {e.__class__.__name__}"[:200]
        a.sms_status = "SENT" if ok else "FAILED"
        conn.execute("UPDATE sms_messages SET status = ?, provider_ref = ?, cost_amount = ?, cost_currency = ? WHERE sms_id = ?",
                     (a.sms_status, ref, getattr(result, "cost_amount", None) if ok else None, getattr(result, "cost_currency", None) if ok else None, a.sms_id))
        conn.commit()
