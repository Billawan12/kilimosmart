from tests.conftest import ADMIN, BOR, BUYER, JUBA, auth


def add_alert_and_sms(conn, farmer_id, node_id, body="KILIMOSMART: Soil moisture low (18.5%). Irrigate or mulch if water is available. Reply not required."):
    reading = conn.execute("INSERT INTO telemetry_readings(node_id, soil_moisture_percentage, ambient_temperature_c, agronomic_index, recorded_at) VALUES (?, 18.5, 33, 50, '2026-10-01T09:00:00Z')", (node_id,)).lastrowid
    event = conn.execute("INSERT INTO alert_events(reading_id, rule_id, farmer_id) VALUES (?, 1, ?)", (reading, farmer_id)).lastrowid
    phone = conn.execute("SELECT phone_number FROM farmers WHERE farmer_id = ?", (farmer_id,)).fetchone()[0]
    conn.execute("INSERT INTO sms_messages(event_id, phone_number, body, provider, status) VALUES (?, ?, ?, 'LOG', 'SENT')", (event, phone, body))
    conn.commit()


def test_overview_counts_for_an_operator_and_for_the_admin(client):
    o = client.get("/api/v1/overview", headers=auth(client, JUBA)).json()
    assert (o["farmers"], o["nodes_total"], o["nodes_active"], o["alerts_24h"], o["sms_24h"], o["listings_available"]) == (10, 2, 2, 0, 0, 2)
    assert o["recent_sms"] == []
    a = client.get("/api/v1/overview", headers=auth(client, ADMIN)).json()
    assert (a["farmers"], a["nodes_total"], a["listings_available"]) == (20, 4, 3)


def test_overview_follows_node_status_and_new_alerts(client, conn):
    client.patch("/api/v1/nodes/1", json={"status": "INACTIVE"}, headers=auth(client, JUBA))
    add_alert_and_sms(conn, 1, 1)
    o = client.get("/api/v1/overview", headers=auth(client, JUBA)).json()
    assert o["nodes_active"] == 1 and o["alerts_24h"] == 1 and o["sms_24h"] == 1 and len(o["recent_sms"]) == 1
    assert client.get("/api/v1/overview", headers=auth(client, BOR)).json()["alerts_24h"] == 0


def test_overview_is_for_staff_only(client):
    assert client.get("/api/v1/overview", headers=auth(client, BUYER)).status_code == 403
    assert client.get("/api/v1/overview").status_code == 401


def test_sms_log_is_scoped_to_the_cooperative(client, conn):
    add_alert_and_sms(conn, 1, 1)    # Juba farmer
    add_alert_and_sms(conn, 11, 3)   # Bor farmer
    juba = client.get("/api/v1/sms", headers=auth(client, JUBA)).json()
    assert len(juba) == 1 and juba[0]["farmer_name"] == "Achol Akol" and juba[0]["phone_number"] == "+211900000001"
    assert len(client.get("/api/v1/sms", headers=auth(client, BOR)).json()) == 1
    assert len(client.get("/api/v1/sms", headers=auth(client, ADMIN)).json()) == 2
    assert client.get("/api/v1/sms", headers=auth(client, BUYER)).status_code == 403


def test_sms_log_paging(client, conn):
    for _ in range(3):
        add_alert_and_sms(conn, 1, 1)
    h = auth(client, JUBA)
    assert len(client.get("/api/v1/sms?limit=2", headers=h).json()) == 2
    assert len(client.get("/api/v1/sms?limit=2&offset=2", headers=h).json()) == 1
    assert client.get("/api/v1/sms?limit=0", headers=h).status_code == 422


def test_rejected_readings_are_for_the_admin_only_and_truncated(client, conn):
    conn.execute("INSERT INTO ingest_rejections(raw_body, reason) VALUES (?, 'unknown device')", ("x" * 600,))
    conn.commit()
    assert client.get("/api/v1/rejections", headers=auth(client, JUBA)).status_code == 403
    rows = client.get("/api/v1/rejections", headers=auth(client, ADMIN)).json()
    assert len(rows) == 1 and len(rows[0]["raw_body"]) == 500 and rows[0]["reason"] == "unknown device"


def test_reference_lists(client):
    assert {c["crop_code"] for c in client.get("/api/v1/crops", headers=auth(client, BUYER)).json()} == {"SORGHUM", "GROUNDNUT"}
    assert {r["county_name"] for r in client.get("/api/v1/regions", headers=auth(client, BUYER)).json()} == {"Juba", "Bor"}
    assert len(client.get("/api/v1/cooperatives", headers=auth(client, JUBA)).json()) == 1
    assert len(client.get("/api/v1/cooperatives", headers=auth(client, ADMIN)).json()) == 2
    assert client.get("/api/v1/cooperatives", headers=auth(client, BUYER)).status_code == 403
    assert client.get("/api/v1/crops").status_code == 401
