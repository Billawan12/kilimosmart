"""Field drills: a simulated reading an operator triggers to show the whole alert path working."""
import pytest

from tests.conftest import ADMIN, BOR, BUYER, JUBA, auth
from app.services.drill import SCENARIOS, drill_values


def node_id(client, who, uid):
    return next(n["node_id"] for n in client.get("/api/v1/nodes", headers=auth(client, who)).json() if n["device_uid"] == uid)


def drill(client, who, uid, scenario):
    return client.post(f"/api/v1/nodes/{node_id(client, who, uid)}/drill", json={"scenario": scenario}, headers=auth(client, who))


def test_a_dry_spell_sends_the_real_alert_to_the_farmer(client, sms):
    r = drill(client, JUBA, "NODE-JUBA-SORG-001", "DRY_SPELL")
    assert r.status_code == 201
    b = r.json()
    assert b["soil_moisture_percentage"] < 20 and len(b["alerts"]) >= 1
    assert any(a["metric"] == "SOIL_MOISTURE" and "Soil moisture low" in a["body"] for a in b["alerts"])
    assert len(sms.sent) == len(b["alerts"]) and sms.sent[0][1].startswith("KILIMOSMART:")


def test_a_drill_is_stored_like_any_reading(client, sms, conn):
    b = drill(client, JUBA, "NODE-JUBA-SORG-001", "DRY_SPELL").json()
    row = conn.execute("SELECT * FROM telemetry_readings WHERE reading_id = ?", (b["reading_id"],)).fetchone()
    assert row["soil_moisture_percentage"] == b["soil_moisture_percentage"]
    assert conn.execute("SELECT COUNT(*) FROM alert_events WHERE reading_id = ?", (b["reading_id"],)).fetchone()[0] == len(b["alerts"])
    nodes = client.get("/api/v1/nodes", headers=auth(client, JUBA)).json()
    assert next(n for n in nodes if n["device_uid"] == "NODE-JUBA-SORG-001")["last_soil_moisture_percentage"] == b["soil_moisture_percentage"]


def test_a_healthy_field_sends_nothing(client, sms):
    b = drill(client, JUBA, "NODE-JUBA-SORG-001", "NORMAL").json()
    assert b["alerts"] == [] and b["held_back_by_cooldown"] == 0 and sms.sent == []


def test_a_second_drill_inside_the_cooldown_is_held_back_and_says_so(client, sms):
    assert len(drill(client, JUBA, "NODE-JUBA-SORG-001", "DRY_SPELL").json()["alerts"]) >= 1
    import time; time.sleep(1.1)  # the drill uses the current second as its timestamp
    again = drill(client, JUBA, "NODE-JUBA-SORG-001", "DRY_SPELL").json()
    assert again["alerts"] == [] and again["held_back_by_cooldown"] >= 1


@pytest.mark.parametrize("scenario,metric", [("HEAT_WAVE", "TEMPERATURE"), ("LOW_NUTRIENTS", "AGRONOMIC_INDEX")])
def test_other_scenarios_cross_their_own_limit(client, sms, scenario, metric):
    b = drill(client, JUBA, "NODE-JUBA-SORG-001", scenario).json()
    assert {a["metric"] for a in b["alerts"]} == {metric}


def test_values_come_from_the_crops_own_rules(conn):
    crop = conn.execute("SELECT crop_id FROM crops WHERE crop_code = 'SORGHUM'").fetchone()[0]
    limit = conn.execute("SELECT threshold FROM alert_rules WHERE crop_id = ? AND metric = 'SOIL_MOISTURE'", (crop,)).fetchone()[0]
    dry, _, _ = drill_values(conn, crop, "DRY_SPELL")
    ok, _, _ = drill_values(conn, crop, "NORMAL")
    assert dry < limit < ok and set(SCENARIOS) == {"NORMAL", "DRY_SPELL", "HEAT_WAVE", "LOW_NUTRIENTS"}


def test_an_inactive_node_cannot_be_drilled(client, sms):
    nid = node_id(client, JUBA, "NODE-JUBA-SORG-001")
    client.patch(f"/api/v1/nodes/{nid}", json={"status": "INACTIVE"}, headers=auth(client, JUBA))
    r = client.post(f"/api/v1/nodes/{nid}/drill", json={"scenario": "DRY_SPELL"}, headers=auth(client, JUBA))
    assert r.status_code == 409 and "switched off" in r.json()["detail"]


def test_an_operator_cannot_drill_another_cooperatives_node(client, sms):
    bor_node = node_id(client, ADMIN, "NODE-BOR-SORG-001")
    r = client.post(f"/api/v1/nodes/{bor_node}/drill", json={"scenario": "DRY_SPELL"}, headers=auth(client, JUBA))
    assert r.status_code == 404 and sms.sent == []
    assert drill(client, ADMIN, "NODE-BOR-SORG-001", "DRY_SPELL").status_code == 201


def test_buyers_and_strangers_cannot_drill(client, sms):
    nid = node_id(client, JUBA, "NODE-JUBA-SORG-001")
    assert client.post(f"/api/v1/nodes/{nid}/drill", json={"scenario": "DRY_SPELL"}, headers=auth(client, BUYER)).status_code == 403
    assert client.post(f"/api/v1/nodes/{nid}/drill", json={"scenario": "DRY_SPELL"}).status_code == 401
    assert sms.sent == []


def test_unknown_scenarios_and_extra_fields_are_refused(client, sms):
    nid = node_id(client, JUBA, "NODE-JUBA-SORG-001")
    h = auth(client, JUBA)
    assert client.post(f"/api/v1/nodes/{nid}/drill", json={"scenario": "EARTHQUAKE"}, headers=h).status_code == 422
    assert client.post(f"/api/v1/nodes/{nid}/drill", json={"scenario": "NORMAL", "moisture": 1}, headers=h).status_code == 422
    assert client.post("/api/v1/nodes/99999/drill", json={"scenario": "NORMAL"}, headers=h).status_code == 404


def test_scenarios_are_listed_for_staff_only(client):
    assert {s["scenario"] for s in client.get("/api/v1/nodes/drill/scenarios", headers=auth(client, JUBA)).json()} == set(SCENARIOS)
    assert client.get("/api/v1/nodes/drill/scenarios", headers=auth(client, BUYER)).status_code == 403


def test_a_drill_is_written_to_the_audit_trail(client, sms):
    drill(client, JUBA, "NODE-JUBA-SORG-001", "DRY_SPELL")
    rows = client.get("/api/v1/admin/audit?action=drill_run", headers=auth(client, ADMIN)).json()
    assert len(rows) == 1 and "NODE-JUBA-SORG-001" in rows[0]["detail"] and "DRY_SPELL" in rows[0]["detail"]
