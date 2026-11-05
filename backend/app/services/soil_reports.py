"""Soil reports: what a farmer or an operator saw in the field.

A farmer texts the word SOIL and then what they saw: SOIL DRY, SOIL WET, SOIL FINE, or SOIL 18 for a handheld
moisture reading (also in Arabic: تربة جافة, تربة مبللة, تربة جيدة, تربة 18). A report never sends an alert by
itself. Staff see it, and it is compared with the nearest reading from the farmer's field node.
"""
from __future__ import annotations

import re
import sqlite3

_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
_MARKS = re.compile("[ً-ٰٟـ]")
_LETTERS = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي", "ة": "ه"})
SOIL_WORDS = {"soil", "تربه"}
STATES = {
    "DRY": {"dry", "جاف", "جافه", "يابس"},
    "WET": {"wet", "waterlogged", "مبلل", "مبلله", "رطب", "رطبه", "غارق"},
    "OK": {"fine", "good", "ok", "okay", "normal", "جيد", "جيده", "طبيعي", "سليم"},
}
_NUMBER = re.compile(r"^(\d{1,3}(?:\.\d{1,2})?)%?$")


def _tokens(text: str) -> list[str]:
    t = _MARKS.sub("", text.lower().translate(_DIGITS)).translate(_LETTERS)
    t = re.sub(r"(?<=\d),(?=\d)", ".", t)  # 17,5 is 17.5
    return [w.strip(".") for w in re.split(r"[\s:;,،!؟?\-]+", t) if w.strip(".")]


def parse_soil(text: str) -> tuple[str | None, float | None] | None:
    """(soil_state, moisture) for a soil report, or None when the text is not one."""
    words = _tokens(text)
    if len(words) < 2 or len(words) > 4 or words[0] not in SOIL_WORDS:
        return None
    state, moisture = None, None
    for w in words[1:]:
        m = _NUMBER.match(w)
        if m:
            value = float(m.group(1).replace(",", "."))
            if not 0 <= value <= 100:
                return None
            moisture = value
            continue
        for name, forms in STATES.items():
            if w in forms:
                state = name
                break
        else:
            return None  # a word we do not know: leave it to the cooperative as an ordinary question
    return (state, moisture) if (state or moisture is not None) else None


def farmer_crops(conn: sqlite3.Connection, farmer_id: int) -> list[sqlite3.Row]:
    """Crops a farmer is known to grow: planting dates, nodes (own or covering), listings."""
    return conn.execute(
        "SELECT DISTINCT cr.crop_id, cr.crop_code, cr.crop_name FROM crops cr WHERE cr.crop_id IN ("
        "SELECT crop_id FROM plantings WHERE farmer_id = ? "
        "UNION SELECT crop_id FROM sensor_nodes WHERE farmer_id = ? "
        "UNION SELECT n.crop_id FROM node_farmers nf JOIN sensor_nodes n ON n.node_id = nf.node_id WHERE nf.farmer_id = ?) ORDER BY cr.crop_code",
        (farmer_id, farmer_id, farmer_id)).fetchall()


def alert_level(conn: sqlite3.Connection, crop_id: int) -> float | None:
    """The highest 'moisture below X' threshold among the crop's active rules: the level at which the system alerts."""
    row = conn.execute("SELECT MAX(threshold) FROM alert_rules WHERE crop_id = ? AND is_active = 1 AND metric = 'SOIL_MOISTURE' "
                       "AND operator IN ('LT', 'LTE')", (crop_id,)).fetchone()
    return row[0]


def needs_attention(conn: sqlite3.Connection, farmer_id: int, soil_state: str | None, moisture: float | None) -> bool:
    if soil_state == "DRY":
        return True
    if moisture is None:
        return False
    for crop in farmer_crops(conn, farmer_id):
        level = alert_level(conn, crop["crop_id"])
        if level is not None and moisture <= level:
            return True
    return False


def nearest_node_reading(conn: sqlite3.Connection, farmer_id: int, recorded_at: str, hours: float = 6.0) -> dict | None:
    """The reading closest in time from a node that covers this farmer, if one is within `hours` of the report."""
    row = conn.execute(
        "SELECT t.soil_moisture_percentage AS node_moisture, t.recorded_at AS node_recorded_at, n.device_uid, "
        "ABS(strftime('%s', t.recorded_at) - strftime('%s', ?)) AS gap FROM telemetry_readings t "
        "JOIN sensor_nodes n ON n.node_id = t.node_id "
        "WHERE (n.farmer_id = ? OR n.node_id IN (SELECT node_id FROM node_farmers WHERE farmer_id = ?)) "
        "ORDER BY gap LIMIT 1", (recorded_at, farmer_id, farmer_id)).fetchone()
    if row is None or row["gap"] is None or row["gap"] > hours * 3600:
        return None
    return {"node_moisture": row["node_moisture"], "device_uid": row["device_uid"], "node_recorded_at": row["node_recorded_at"],
            "minutes_apart": round(row["gap"] / 60)}


def save_report(conn: sqlite3.Connection, farmer_id: int, cooperative_id: int, state: str | None, moisture: float | None,
                source: str, recorded_at: str, user_id: int | None = None, note: str = "") -> int:
    cur = conn.execute(
        "INSERT INTO field_reports(cooperative_id, farmer_id, soil_state, moisture_percentage, source, reported_by_user_id, note, recorded_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)", (cooperative_id, farmer_id, state, moisture, source, user_id, note, recorded_at))
    return cur.lastrowid
