import pytest

from tests.conftest import ADMIN, BUYER, JUBA, auth


def template_key(client):
    return client.get("/api/v1/rules/templates", headers=auth(client, ADMIN)).json()[0]["template_key"]


def new_rule(client, **over):
    return {"crop_code": "SORGHUM", "metric": "SOIL_MOISTURE", "operator": "LT", "threshold": 35, "severity": "INFO", "template_key": template_key(client), **over}


def test_staff_can_read_the_rules_and_templates_but_buyers_cannot(client):
    for email in (JUBA, ADMIN):
        rules = client.get("/api/v1/rules", headers=auth(client, email)).json()
        assert len(rules) == 6 and all(r["template_body"] for r in rules)
    assert len(client.get("/api/v1/rules/templates", headers=auth(client, JUBA)).json()) == 6
    assert client.get("/api/v1/rules", headers=auth(client, BUYER)).status_code == 403
    assert client.get("/api/v1/rules").status_code == 401


def test_seeded_limits_are_the_ones_chapter_one_describes(client):
    rules = {(r["crop_code"], r["metric"], r["severity"]): r["threshold"] for r in client.get("/api/v1/rules", headers=auth(client, ADMIN)).json()}
    assert rules[("SORGHUM", "SOIL_MOISTURE", "CRITICAL")] == 20 and rules[("GROUNDNUT", "SOIL_MOISTURE", "CRITICAL")] == 25
    assert rules[("SORGHUM", "TEMPERATURE", "WARNING")] == 38 and rules[("GROUNDNUT", "TEMPERATURE", "WARNING")] == 36


def test_admin_creates_a_rule(client):
    r = client.post("/api/v1/rules", json=new_rule(client), headers=auth(client, ADMIN))
    assert r.status_code == 201 and r.json()["severity"] == "INFO" and r.json()["is_active"] is True
    assert len(client.get("/api/v1/rules", headers=auth(client, ADMIN)).json()) == 7


def test_operators_cannot_create_or_edit_rules(client):
    h = auth(client, JUBA)
    assert client.post("/api/v1/rules", json=new_rule(client), headers=h).status_code == 403
    assert client.patch("/api/v1/rules/1", json={"threshold": 10}, headers=h).status_code == 403


def test_a_second_rule_for_the_same_crop_metric_and_severity_is_refused(client):
    r = client.post("/api/v1/rules", json=new_rule(client, severity="CRITICAL"), headers=auth(client, ADMIN))
    assert r.status_code == 409 and "already exists" in r.json()["detail"]


@pytest.mark.parametrize("over, field", [
    ({"threshold": 150}, "threshold"), ({"threshold": -1}, "threshold"),
    ({"metric": "TEMPERATURE", "threshold": 70}, "threshold"), ({"metric": "TEMPERATURE", "threshold": -50}, "threshold"),
    ({"metric": "AGRONOMIC_INDEX", "threshold": 101}, "threshold"), ({"threshold": "wet"}, "threshold"),
    ({"operator": "EQ"}, "operator"), ({"metric": "RAINFALL"}, "metric"), ({"severity": "PANIC"}, "severity"),
    ({"crop_code": "MAIZE"}, "crop_code"), ({"crop_code": "sorghum"}, "crop_code"),
    ({"template_key": "NO_SUCH_TEMPLATE"}, "template_key"), ({"is_active": "maybe"}, "is_active"), ({"id": 5}, "id"),
])
def test_create_validation(client, conn, over, field):
    r = client.post("/api/v1/rules", json=new_rule(client, **over), headers=auth(client, ADMIN))
    assert r.status_code == 422 and field in r.json()["fields"]
    assert conn.execute("SELECT COUNT(*) FROM alert_rules").fetchone()[0] == 6


def test_admin_edits_a_threshold_and_switches_a_rule_off(client):
    h = auth(client, ADMIN)
    rule_id = next(r["rule_id"] for r in client.get("/api/v1/rules", headers=h).json() if r["crop_code"] == "SORGHUM" and r["metric"] == "SOIL_MOISTURE")
    r = client.patch(f"/api/v1/rules/{rule_id}", json={"threshold": 22.5, "is_active": False}, headers=h)
    assert r.status_code == 200 and r.json()["threshold"] == 22.5 and r.json()["is_active"] is False


def test_edit_checks_the_threshold_against_the_rules_own_metric(client):
    h = auth(client, ADMIN)
    rules = client.get("/api/v1/rules", headers=h).json()
    moisture = next(r["rule_id"] for r in rules if r["metric"] == "SOIL_MOISTURE")
    temp = next(r["rule_id"] for r in rules if r["metric"] == "TEMPERATURE")
    assert "threshold" in client.patch(f"/api/v1/rules/{moisture}", json={"threshold": 150}, headers=h).json()["fields"]
    assert client.patch(f"/api/v1/rules/{temp}", json={"threshold": 45}, headers=h).status_code == 200  # fine for temperature


@pytest.mark.parametrize("body", [{}, {"operator": "EQ"}, {"threshold": "x"}, {"template_key": "NOPE_NOPE"}, {"metric": "TEMPERATURE"}])
def test_edit_validation(client, body):
    assert client.patch("/api/v1/rules/1", json=body, headers=auth(client, ADMIN)).status_code == 422


def test_editing_an_unknown_rule_is_404(client):
    assert client.patch("/api/v1/rules/999", json={"threshold": 10}, headers=auth(client, ADMIN)).status_code == 404
