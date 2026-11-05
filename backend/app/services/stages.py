"""Growth stages: which stage a crop is in, from the planting date and the stage table the cooperative filled in.

The system ships no stage lengths of its own. They differ by variety and place, so the cooperative enters them
from its own extension guide. With none entered, or no planting date, every rule uses its normal threshold.
"""
from __future__ import annotations

import sqlite3
from datetime import date, datetime, timezone


def days_since_planting(planted_on: str, today: date | None = None) -> int:
    today = today or datetime.now(timezone.utc).date()
    return (today - date.fromisoformat(planted_on)).days


def current_stage(conn: sqlite3.Connection, farmer_id: int, crop_id: int, today: date | None = None) -> sqlite3.Row | None:
    """The stage row the farmer's crop is in today, or None when unknown."""
    planting = conn.execute("SELECT planted_on FROM plantings WHERE farmer_id = ? AND crop_id = ?", (farmer_id, crop_id)).fetchone()
    if planting is None:
        return None
    day = days_since_planting(planting["planted_on"], today)
    return conn.execute("SELECT * FROM crop_stages WHERE crop_id = ? AND ? BETWEEN from_day AND to_day ORDER BY from_day LIMIT 1", (crop_id, day)).fetchone()


def effective_threshold(conn: sqlite3.Connection, rule: sqlite3.Row, stage: sqlite3.Row | None) -> float:
    if stage is not None:
        row = conn.execute("SELECT threshold FROM rule_stage_overrides WHERE rule_id = ? AND stage_id = ?", (rule["rule_id"], stage["stage_id"])).fetchone()
        if row is not None:
            return row["threshold"]
    return rule["threshold"]
