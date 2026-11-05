import sqlite3

import pytest

from app.database import connect, init_schema
from scripts.seed_data import RULES, TEMPLATES, seed


def test_schema_has_36_tables(conn):
    names = {
        r["name"]
        for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    }
    assert len(names) == 36
    assert {"users", "farmers", "sensor_nodes", "telemetry_readings", "alert_rules",
            "alert_templates", "alert_events", "sms_messages", "market_listings",
            "ingest_rejections", "crops", "cooperatives", "geographic_regions",
            "buyer_inquiries", "audit_log", "season_tasks", "farmer_questions", "advisory_messages",
            "email_verifications", "buyer_requests", "alert_acknowledgements", "sms_optouts", "buyer_watches",
                "inquiry_decisions", "field_reports", "node_farmers", "crop_stages", "plantings", "rule_stage_overrides",
            "call_tasks", "outbound_texts", "review_sessions", "review_answers", "lots", "lot_items", "reservations"} == names


def test_foreign_keys_are_enforced(conn):
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO farmers(cooperative_id, full_name, phone_number, created_by_user_id) "
            "VALUES (999, 'Nobody Here', '+211900099999', 1)"
        )


def test_seed_counts_match_the_plan(conn):
    count = lambda t: conn.execute(f"SELECT COUNT(*) AS n FROM {t}").fetchone()["n"]
    assert count("geographic_regions") == 2
    assert count("cooperatives") == 2
    assert count("crops") == 2
    assert count("farmers") == 20
    assert count("sensor_nodes") == 4
    assert count("alert_rules") == 6
    assert count("alert_templates") == 6
    roles = {r["role"]: r["n"] for r in conn.execute("SELECT role, COUNT(*) AS n FROM users GROUP BY role")}
    assert roles == {"ADMIN": 1, "OPERATOR": 2, "BUYER": 2}


def test_ten_farmers_per_county_with_unique_phones(conn):
    rows = conn.execute(
        "SELECT g.county_name, COUNT(*) AS n FROM farmers f "
        "JOIN cooperatives c ON c.cooperative_id = f.cooperative_id "
        "JOIN geographic_regions g ON g.region_id = c.region_id GROUP BY g.county_name"
    ).fetchall()
    assert {r["county_name"]: r["n"] for r in rows} == {"Juba": 10, "Bor": 10}
    phones = [r["phone_number"] for r in conn.execute("SELECT phone_number FROM farmers")]
    assert len(set(phones)) == 20


def test_seed_is_idempotent(conn):
    before = conn.execute("SELECT password_hash FROM users WHERE email LIKE 'operator.juba%'").fetchone()[0]
    first = seed(conn)
    second = seed(conn)
    assert first == second
    after = conn.execute("SELECT password_hash FROM users WHERE email LIKE 'operator.juba%'").fetchone()[0]
    assert before == after  # existing hashes are not rewritten


def test_no_plaintext_passwords_stored(conn):
    for r in conn.execute("SELECT password_hash FROM users"):
        assert r["password_hash"].startswith("$2")


def test_node_keys_are_hashed(conn):
    for r in conn.execute("SELECT node_key_hash FROM sensor_nodes"):
        assert len(r["node_key_hash"]) == 64 and "dev-key" not in r["node_key_hash"]


@pytest.mark.parametrize("phone", ["0712345678", "+25471234567", "+2119000", "+211abcdefghi", ""])
def test_bad_phone_numbers_are_rejected(conn, phone):
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO farmers(cooperative_id, full_name, phone_number, created_by_user_id) "
            "VALUES (1, 'Test Farmer', ?, 1)",
            (phone,),
        )


def test_reading_range_checks(conn):
    node = conn.execute("SELECT node_id FROM sensor_nodes LIMIT 1").fetchone()[0]
    insert = ("INSERT INTO telemetry_readings(node_id, soil_moisture_percentage, ambient_temperature_c, "
              "agronomic_index, recorded_at) VALUES (?, ?, ?, ?, '2026-10-01T10:00:00Z')")
    conn.execute(insert, (node, 18.5, 34.2, 42.0))  # valid
    for bad in [(node, 101, 30, 50), (node, -1, 30, 50), (node, 20, 61, 50), (node, 20, -11, 50), (node, 20, 30, 101)]:
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(insert, bad)


def test_operator_needs_a_cooperative(conn):
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO users(email, password_hash, full_name, role) "
            "VALUES ('x@kilimosmart.example', '$2b$04$x', 'No Coop', 'OPERATOR')"
        )


def test_rule_per_crop_metric_severity_is_unique(conn):
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO alert_rules(crop_id, metric, operator, threshold, severity, template_id) "
            "VALUES (1, 'SOIL_MOISTURE', 'LT', 10, 'CRITICAL', 1)"
        )


def test_every_rule_template_exists_and_sms_fits_in_160_chars(conn):
    keys = {t[0] for t in TEMPLATES}
    assert {r[5] for r in RULES} <= keys
    for key, locale, body in TEMPLATES:
        if locale == "en":
            rendered = body.replace("{value}", "100.0")
            assert len(rendered) <= 160, f"{key} is {len(rendered)} characters"


def test_init_schema_can_run_twice(db_path):
    c = connect(db_path)
    init_schema(c)
    init_schema(c)
    c.close()


def test_a_request_connection_survives_being_closed_on_another_thread(db_path):
    """Regression: FastAPI may open and close a request's connection on different threads."""
    import threading

    from app.database import connect

    conn = connect(db_path, per_request=True)
    errors = []

    def use_and_close():
        try:
            conn.execute("SELECT 1").fetchone()
            conn.close()
        except Exception as e:  # noqa: BLE001
            errors.append(e)

    t = threading.Thread(target=use_and_close)
    t.start()
    t.join()
    assert errors == []


def test_busy_timeout_and_foreign_keys_are_on(db_path):
    from app.database import connect

    conn = connect(db_path, per_request=True)
    assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
    assert conn.execute("PRAGMA busy_timeout").fetchone()[0] == 5000
    conn.close()


def test_an_older_database_is_upgraded_without_losing_rows(tmp_path):
    """A database made before the newest columns existed gains them on startup, and keeps its farmers."""
    from app.database import connect, init_schema, NEW_COLUMNS
    c = connect(str(tmp_path / "old.db"))
    init_schema(c)
    c.execute("INSERT INTO geographic_regions(state_name, county_name) VALUES ('S', 'C')")
    c.execute("INSERT INTO cooperatives(name, region_id) VALUES ('Coop', 1)")
    c.execute("INSERT INTO users(email, password_hash, full_name, role, cooperative_id) VALUES ('a@b.co', 'x', 'Op Erator', 'OPERATOR', 1)")
    c.execute("INSERT INTO farmers(cooperative_id, full_name, phone_number, created_by_user_id) VALUES (1, 'Old Farmer', '+211900000777', 1)")
    c.commit()
    # Rebuild the farmers table the way the first release had it (without the newest columns), then upgrade.
    c.executescript("""
        PRAGMA foreign_keys = OFF;
        CREATE TABLE farmers_old AS SELECT farmer_id, cooperative_id, full_name, phone_number, preferred_language, created_by_user_id FROM farmers;
        DROP TABLE farmers;
        CREATE TABLE farmers (farmer_id INTEGER PRIMARY KEY AUTOINCREMENT, cooperative_id INTEGER NOT NULL, full_name TEXT NOT NULL,
            phone_number TEXT NOT NULL UNIQUE, preferred_language TEXT NOT NULL DEFAULT 'en', created_by_user_id INTEGER NOT NULL);
        INSERT INTO farmers SELECT * FROM farmers_old;
        DROP TABLE farmers_old;
        PRAGMA foreign_keys = ON;
    """)
    init_schema(c)
    init_schema(c)  # and again: safe to repeat
    row = c.execute("SELECT full_name, contact_channel, consent_source, weekly_prices FROM farmers").fetchone()
    assert tuple(row) == ("Old Farmer", "SMS", "UNRECORDED", 0)
    assert all(col in {r["name"] for r in c.execute(f"PRAGMA table_info({t})")} for t, col, _ in NEW_COLUMNS)
    c.close()
