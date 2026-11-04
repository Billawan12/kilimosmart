import pytest

from tests.conftest import ADMIN, JUBA, auth, ingest, when


def alerts(r):
    return [(a["severity"], a["metric"]) for a in r.json()["alerts"]]


# (node, field to change, value) -> does the seeded rule fire?  Boundaries are exact: LT and GT are strict.
@pytest.mark.parametrize("device, over, fires", [
    ("NODE-JUBA-SORG-001", {"moisture": 19.9}, True), ("NODE-JUBA-SORG-001", {"moisture": 20.0}, False),
    ("NODE-JUBA-GNUT-001", {"moisture": 24.9}, True), ("NODE-JUBA-GNUT-001", {"moisture": 25.0}, False),
    ("NODE-JUBA-SORG-001", {"temp": 38.1}, True), ("NODE-JUBA-SORG-001", {"temp": 38.0}, False),
    ("NODE-JUBA-GNUT-001", {"temp": 36.1}, True), ("NODE-JUBA-GNUT-001", {"temp": 36.0}, False),
    ("NODE-JUBA-SORG-001", {"index": 29.9}, True), ("NODE-JUBA-SORG-001", {"index": 30.0}, False),
    ("NODE-JUBA-GNUT-001", {"index": 34.9}, True), ("NODE-JUBA-GNUT-001", {"index": 35.0}, False),
])
def test_the_seeded_limits_fire_exactly_at_their_boundaries(client, sms, device, over, fires):
    r = ingest(client, device=device, **over)
    assert r.status_code == 201 and bool(r.json()["alerts"]) is fires


def test_limits_belong_to_the_crop_not_to_the_system(client, sms):
    assert alerts(ingest(client, device="NODE-JUBA-SORG-001", moisture=22)) == []                       # fine for sorghum (limit 20)
    assert alerts(ingest(client, device="NODE-JUBA-GNUT-001", moisture=22)) == [("CRITICAL", "SOIL_MOISTURE")]  # too dry for groundnut (limit 25)


def test_one_reading_can_break_several_rules(client, sms):
    r = ingest(client, moisture=10, temp=40, index=20)
    assert sorted(alerts(r)) == [("CRITICAL", "SOIL_MOISTURE"), ("WARNING", "AGRONOMIC_INDEX"), ("WARNING", "TEMPERATURE")]
    assert len(sms.sent) == 3


def test_a_repeat_alert_is_held_back_during_the_cooldown(client, sms):
    assert len(ingest(client, moisture=15, at=when(600)).json()["alerts"]) == 1
    assert ingest(client, moisture=14, at=when(300)).json()["alerts"] == []     # 5 hours later: same rule, same node
    assert len(sms.sent) == 1


def test_the_alert_returns_once_the_cooldown_has_passed(client, sms):
    assert len(ingest(client, moisture=15, at=when(26 * 60)).json()["alerts"]) == 1
    assert len(ingest(client, moisture=15, at=when(60)).json()["alerts"]) == 1   # 25 hours later
    assert len(sms.sent) == 2


def test_the_cooldown_is_per_rule_and_per_node(client, sms):
    ingest(client, moisture=15, at=when(120))
    assert alerts(ingest(client, temp=40, at=when(60))) == [("WARNING", "TEMPERATURE")]            # a different rule is not held back
    assert len(ingest(client, device="NODE-JUBA-GNUT-001", moisture=15, at=when(60)).json()["alerts"]) == 1   # another node is not held back


def test_a_late_arriving_older_reading_is_still_inside_the_window(client, sms):
    ingest(client, moisture=15, at=when(60))
    assert ingest(client, moisture=15, at=when(180)).json()["alerts"] == []


def test_the_cooldown_length_can_be_changed(client, sms, monkeypatch):
    monkeypatch.setenv("ALERT_COOLDOWN_HOURS", "1")
    ingest(client, moisture=15, at=when(180))
    assert len(ingest(client, moisture=15, at=when(60)).json()["alerts"]) == 1


def test_an_administrator_can_change_a_limit_and_it_takes_effect(client, sms):
    h = auth(client, ADMIN)
    rule = next(r for r in client.get("/api/v1/rules", headers=h).json() if r["crop_code"] == "SORGHUM" and r["metric"] == "SOIL_MOISTURE")
    assert alerts(ingest(client, moisture=24, at=when(300))) == []
    client.patch(f"/api/v1/rules/{rule['rule_id']}", json={"threshold": 30}, headers=h)
    assert alerts(ingest(client, moisture=24, at=when(200))) == [("CRITICAL", "SOIL_MOISTURE")]


def test_a_switched_off_rule_does_not_fire(client, sms):
    h = auth(client, ADMIN)
    rule = next(r for r in client.get("/api/v1/rules", headers=h).json() if r["crop_code"] == "SORGHUM" and r["metric"] == "SOIL_MOISTURE")
    client.patch(f"/api/v1/rules/{rule['rule_id']}", json={"is_active": False}, headers=h)
    assert ingest(client, moisture=5).json()["alerts"] == []


def test_a_placeholder_text_is_never_sent(client, conn, sms):
    conn.execute("UPDATE alert_templates SET body = '[PLACEHOLDER: to be written] {value}' WHERE template_key = 'moisture_low_ar'")
    conn.commit()
    client.patch("/api/v1/farmers/1", json={"preferred_language": "ar"}, headers=auth(client, JUBA))
    ingest(client, moisture=15)
    assert sms.sent[0][1].startswith("KILIMOSMART: Soil moisture low (15.0%)") and "PLACEHOLDER" not in sms.sent[0][1]


def test_a_farmer_who_chose_arabic_gets_the_arabic_text(client, conn, sms):
    client.patch("/api/v1/farmers/1", json={"preferred_language": "ar"}, headers=auth(client, JUBA))
    ingest(client, moisture=15)
    assert sms.sent[0][1].startswith("كيلموسمارت: رطوبة التربة منخفضة (15.0%)")
    ingest(client, device="NODE-JUBA-GNUT-001", moisture=15)   # farmer 2 still reads English
    assert sms.sent[1][1].startswith("KILIMOSMART: Soil moisture low (15.0%)")


def test_every_english_template_fits_one_sms_even_with_the_longest_number(conn):
    for key, body in conn.execute("SELECT template_key, body FROM alert_templates WHERE locale = 'en'"):
        assert len(body.replace("{value}", "100.0")) <= 160, key


def test_an_overlong_message_is_cut_to_160_characters(client, conn, sms):
    conn.execute("UPDATE alert_templates SET body = ? WHERE template_key = 'moisture_low_en'", ("X" * 300 + " {value}",))
    conn.commit()
    ingest(client, moisture=15)
    assert len(sms.sent[0][1]) == 160 and sms.sent[0][1].endswith("...")


def test_every_arabic_template_fits_two_text_parts_even_with_the_longest_number(conn):
    rows = conn.execute("SELECT template_key, body FROM alert_templates WHERE locale = 'ar'").fetchall()
    assert len(rows) == 3
    for key, body in rows:
        assert len(body.replace("{value}", "100.0")) <= 134, key


def test_the_limit_depends_on_the_alphabet():
    from app.services.rules_engine import sms_limit
    assert sms_limit("KILIMOSMART: low") == 160
    assert sms_limit("كيلموسمارت: منخفضة") == 134
