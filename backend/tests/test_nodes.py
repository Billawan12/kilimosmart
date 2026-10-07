import pytest

from app.security.node_keys import verify_node_key
from tests.conftest import ADMIN, BOR, BUYER, JUBA, auth

NEW = {"device_uid": "NODE-JUBA-SORG-002", "farmer_id": 3, "crop_code": "SORGHUM"}


def test_operator_sees_only_their_nodes_with_no_readings_yet(client):
    rows = client.get("/api/v1/nodes", headers=auth(client, JUBA)).json()
    assert [r["device_uid"] for r in rows] == ["NODE-JUBA-GNUT-001", "NODE-JUBA-SORG-001"]
    assert all(r["last_reading_at"] is None and r["last_soil_moisture_percentage"] is None for r in rows)
    assert all("node_key" not in r and "node_key_hash" not in r for r in rows)


def test_admin_sees_all_nodes_and_buyers_none(client):
    assert len(client.get("/api/v1/nodes", headers=auth(client, ADMIN)).json()) == 4
    assert client.get("/api/v1/nodes", headers=auth(client, BUYER)).status_code == 403


def test_filters(client):
    h = auth(client, JUBA)
    assert len(client.get("/api/v1/nodes?farmer_id=1", headers=h).json()) == 1
    assert client.get("/api/v1/nodes?status=INACTIVE", headers=h).json() == []
    assert client.get("/api/v1/nodes?status=BROKEN", headers=h).status_code == 422


def test_register_a_node_shows_the_key_once_and_stores_only_its_hash(client, conn):
    h = auth(client, JUBA)
    r = client.post("/api/v1/nodes", json=NEW, headers=h)
    assert r.status_code == 201
    body = r.json()
    key = body["node_key"]
    assert len(key) >= 32 and body["status"] == "ACTIVE" and body["crop_code"] == "SORGHUM" and body["farmer_name"] == "Nyibol Chol"
    stored = conn.execute("SELECT node_key_hash FROM sensor_nodes WHERE device_uid = ?", (NEW["device_uid"],)).fetchone()[0]
    assert stored != key and verify_node_key(key, stored)
    assert key not in client.get("/api/v1/nodes", headers=h).text


@pytest.mark.parametrize("body, field", [
    ({**NEW, "device_uid": "node-juba-1"}, "device_uid"),
    ({**NEW, "device_uid": "AB"}, "device_uid"),
    ({**NEW, "device_uid": "HAS SPACE"}, "device_uid"),
    ({**NEW, "device_uid": "-LEADING"}, "device_uid"),
    ({**NEW, "device_uid": "X" * 51}, "device_uid"),
    ({**NEW, "crop_code": "sorghum"}, "crop_code"),
    ({**NEW, "crop_code": "MAIZE"}, "crop_code"),
    ({**NEW, "farmer_id": 11}, "farmer_id"),
    ({**NEW, "farmer_id": 9999}, "farmer_id"),
    ({**NEW, "farmer_id": 0}, "farmer_id"),
    ({"device_uid": "NODE-JUBA-SORG-002", "crop_code": "SORGHUM"}, "farmer_id"),
    ({**NEW, "status": "ACTIVE"}, "status"),
])
def test_register_validation(client, conn, body, field):
    r = client.post("/api/v1/nodes", json=body, headers=auth(client, JUBA))
    assert r.status_code == 422 and field in r.json()["fields"]
    assert conn.execute("SELECT COUNT(*) FROM sensor_nodes").fetchone()[0] == 4


def test_duplicate_device_id_is_refused(client):
    r = client.post("/api/v1/nodes", json={**NEW, "device_uid": "NODE-JUBA-SORG-001"}, headers=auth(client, JUBA))
    assert r.status_code == 409 and "device ID" in r.json()["detail"]


def test_set_a_node_inactive_and_active_again(client):
    h = auth(client, JUBA)
    assert client.patch("/api/v1/nodes/1", json={"status": "INACTIVE"}, headers=h).json()["status"] == "INACTIVE"
    assert client.patch("/api/v1/nodes/1", json={"status": "ACTIVE"}, headers=h).json()["status"] == "ACTIVE"
    assert client.patch("/api/v1/nodes/1", json={"status": "BROKEN"}, headers=h).status_code == 422
    assert client.patch("/api/v1/nodes/1", json={}, headers=h).status_code == 422


def test_other_cooperatives_nodes_are_invisible(client):
    h = auth(client, JUBA)  # node 3 is Bor's
    assert client.patch("/api/v1/nodes/3", json={"status": "INACTIVE"}, headers=h).status_code == 404
    assert client.post("/api/v1/nodes/3/rotate-key", headers=h).status_code == 404
    assert client.delete("/api/v1/nodes/3", headers=h).status_code == 404
    assert client.get("/api/v1/nodes/3/readings", headers=h).status_code == 404


def test_rotating_a_key_replaces_it(client, conn):
    h = auth(client, JUBA)
    old = conn.execute("SELECT node_key_hash FROM sensor_nodes WHERE node_id = 1").fetchone()[0]
    r = client.post("/api/v1/nodes/1/rotate-key", headers=h)
    assert r.status_code == 200 and r.json()["device_uid"] == "NODE-JUBA-SORG-001"
    new_key = r.json()["node_key"]
    stored = conn.execute("SELECT node_key_hash FROM sensor_nodes WHERE node_id = 1").fetchone()[0]
    assert stored != old and verify_node_key(new_key, stored)


def test_delete_a_node_without_readings(client):
    h = auth(client, JUBA)
    node_id = client.post("/api/v1/nodes", json=NEW, headers=h).json()["node_id"]
    assert client.delete(f"/api/v1/nodes/{node_id}", headers=h).status_code == 204


def _reading(conn, node_id, moisture, at):
    conn.execute("INSERT INTO telemetry_readings(node_id, soil_moisture_percentage, ambient_temperature_c, agronomic_index, recorded_at) VALUES (?, ?, 31.5, 55, ?)", (node_id, moisture, at))
    conn.commit()


def test_a_node_with_readings_cannot_be_deleted_and_shows_its_latest(client, conn):
    h = auth(client, JUBA)
    _reading(conn, 1, 40.0, "2026-10-01T06:00:00Z")
    _reading(conn, 1, 18.5, "2026-10-01T09:00:00Z")
    r = client.delete("/api/v1/nodes/1", headers=h)
    assert r.status_code == 409 and "inactive" in r.json()["detail"]
    node = next(n for n in client.get("/api/v1/nodes", headers=h).json() if n["node_id"] == 1)
    assert node["last_soil_moisture_percentage"] == 18.5 and node["last_reading_at"] == "2026-10-01T09:00:00Z"


def test_readings_come_back_newest_first(client, conn):
    _reading(conn, 1, 40.0, "2026-10-01T06:00:00Z")
    _reading(conn, 1, 18.5, "2026-10-01T09:00:00Z")
    rows = client.get("/api/v1/nodes/1/readings", headers=auth(client, JUBA)).json()
    assert [r["soil_moisture_percentage"] for r in rows] == [18.5, 40.0]
    assert client.get("/api/v1/nodes/1/readings?limit=1", headers=auth(client, JUBA)).json()[0]["soil_moisture_percentage"] == 18.5
    assert client.get("/api/v1/nodes/1/readings?limit=0", headers=auth(client, JUBA)).status_code == 422
