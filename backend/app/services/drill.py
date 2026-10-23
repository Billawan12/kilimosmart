"""Field drills: a simulated reading an operator can trigger to show the whole alert path working.

The values are chosen from the crop's own active rules, so a drill reliably crosses the limits an
administrator set, and the reading then goes through exactly the same code as a node's reading
(storage, rules, cooldown, SMS). Nothing here is random, so a drill can be explained afterwards.
"""
import sqlite3

SCENARIOS = {
    "NORMAL": "Healthy field. No alert should be sent.",
    "DRY_SPELL": "Soil moisture drops below the crop's limit.",
    "HEAT_WAVE": "Temperature rises above the crop's limit.",
    "LOW_NUTRIENTS": "The nutrient index drops below the crop's limit.",
}


def _limits(rules: list[sqlite3.Row], metric: str, ops: tuple[str, ...]) -> list[float]:
    return [r["threshold"] for r in rules if r["metric"] == metric and r["operator"] in ops]


def drill_values(conn: sqlite3.Connection, crop_id: int, scenario: str) -> tuple[float, float, float]:
    """Return (soil moisture %, temperature C, agronomic index) for the scenario."""
    rules = conn.execute("SELECT metric, operator, threshold FROM alert_rules WHERE crop_id = ? AND is_active = 1", (crop_id,)).fetchall()
    dry, hot, poor = (_limits(rules, "SOIL_MOISTURE", ("LT", "LTE")), _limits(rules, "TEMPERATURE", ("GT", "GTE")),
                      _limits(rules, "AGRONOMIC_INDEX", ("LT", "LTE")))
    soil = min(90.0, max(dry, default=20.0) + 20)
    temp = max(15.0, min(hot, default=38.0) - 8)
    index = min(95.0, max(poor, default=30.0) + 30)
    if scenario == "DRY_SPELL":
        soil = max(0.0, min(dry, default=20.0) - 6)
    elif scenario == "HEAT_WAVE":
        temp = min(60.0, max(hot, default=38.0) + 3)
    elif scenario == "LOW_NUTRIENTS":
        index = max(0.0, min(poor, default=30.0) - 8)
    return round(soil, 1), round(temp, 1), round(index, 1)
