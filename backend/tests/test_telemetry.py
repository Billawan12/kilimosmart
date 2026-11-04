import json
from datetime import datetime, timedelta, timezone

import pytest

from tests.conftest import ADMIN, JUBA, KEYS, auth, ingest, payload, when


def count(conn, table):
    return conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]


def test_a_good_reading_is_stored_and_normalised_to_utc(client, conn, sms):
    # Two days ago at 12:00 East Africa Time (UTC+3), so the test never goes stale.
    utc = (datetime.now(timezone.utc) - timedelta(days=2)).replace(hour=9, minute=0, second=0, microsecond=0)
    local = utc.astimezone(timezone(timedelta(hours=3))).strftime("%Y-%m-%dT%H:%M:%S+03:00")
    expected = utc.strftime("%Y-%m-%dT%H:%M:%SZ")
    r = ingest(client, at=local, moisture=41.5)
    assert r.status_code == 201 and r.json()["alerts"] == [] and r.json()["recorded_at"] == expected
    row = conn.execute("SELECT * FROM telemetry_readings").fetchone()
    assert (row["soil_moisture_percentage"], row["recorded_at"]) == (41.5, expected)


def test_integers_are_fine_but_numbers_in_quotes_are_refused(client, sms):
    assert ingest(client, moisture=40, temp=30, index=60).status_code == 201
    r = ingest(client, body={**payload(at=when(5)), "soil_moisture_percentage": "40"})
    assert r.status_code == 422 and "soil_moisture_percentage" in r.json()["fields"]


def test_the_latest_reading_shows_on_the_node_and_in_its_history(client, sms):
    ingest(client, moisture=40, at=when(120))
    ingest(client, moisture=39, at=when(60))
    h = auth(client, JUBA)
    node = next(n for n in client.get("/api/v1/nodes", headers=h).json() if n["device_uid"] == "NODE-JUBA-SORG-001")
    assert node["last_soil_moisture_percentage"] == 39
    assert [x["soil_moisture_percentage"] for x in client.get(f"/api/v1/nodes/{node['node_id']}/readings", headers=h).json()] == [39, 40]


def test_credentials_are_required_and_the_reply_never_reveals_which_part_was_wrong(client, conn, sms):
    missing = ingest(client, key=None)
    wrong = ingest(client, key="not-the-key")
    unknown = ingest(client, device="NODE-NOBODY-001", key="whatever")
    assert missing.status_code == wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json() == {"detail": "Invalid device credentials."}
    assert count(conn, "telemetry_readings") == 0
    reasons = [r[0] for r in conn.execute("SELECT reason FROM ingest_rejections ORDER BY rejection_id")]
    assert reasons == ["missing node key", "wrong key for NODE-JUBA-SORG-001", "unknown device NODE-NOBODY-001"]


def test_one_nodes_key_does_not_work_for_another_node(client, sms):
    assert ingest(client, device="NODE-JUBA-SORG-001", key=KEYS["NODE-BOR-SORG-001"]).status_code == 401


def test_keys_never_appear_in_replies_or_in_the_rejection_log(client, conn, sms):
    r = ingest(client, key="a-secret-value-123")
    assert "a-secret-value-123" not in r.text
    assert "a-secret-value-123" not in json.dumps([dict(x) for x in conn.execute("SELECT * FROM ingest_rejections")])


def test_a_switched_off_node_is_refused(client, conn, sms):
    client.patch("/api/v1/nodes/1", json={"status": "INACTIVE"}, headers=auth(client, JUBA))
    r = ingest(client)
    assert r.status_code == 403 and count(conn, "telemetry_readings") == 0
    assert "inactive node" in conn.execute("SELECT reason FROM ingest_rejections").fetchone()[0]


@pytest.mark.parametrize("over, field", [
    ({"soil_moisture_percentage": -0.1}, "soil_moisture_percentage"), ({"soil_moisture_percentage": 100.1}, "soil_moisture_percentage"),
    ({"soil_moisture_percentage": "wet"}, "soil_moisture_percentage"), ({"soil_moisture_percentage": None}, "soil_moisture_percentage"),
    ({"soil_moisture_percentage": True}, "soil_moisture_percentage"),
    ({"ambient_temperature_c": -10.1}, "ambient_temperature_c"), ({"ambient_temperature_c": 60.1}, "ambient_temperature_c"),
    ({"agronomic_index": 100.1}, "agronomic_index"), ({"agronomic_index": -1}, "agronomic_index"),
    ({"recorded_at": "2026-10-01T09:00:00"}, "recorded_at"), ({"recorded_at": "yesterday"}, "recorded_at"), ({"recorded_at": 1700000000}, "recorded_at"),
    ({"device_uid": "node-lowercase"}, "device_uid"), ({"extra_field": 1}, "extra_field"),
])
def test_out_of_range_or_malformed_values_are_refused_and_logged(client, conn, sms, over, field):
    body = {**payload(), **over}
    r = ingest(client, body=body)
    assert r.status_code == 422 and field in r.json()["fields"]
    assert count(conn, "telemetry_readings") == 0 and count(conn, "ingest_rejections") == 1


def test_a_missing_field_is_named(client, sms):
    body = payload(); del body["agronomic_index"]
    assert "agronomic_index" in ingest(client, body=body).json()["fields"]


@pytest.mark.parametrize("raw", [b"", b"not json", b"[1, 2, 3]", b'{"device_uid": "NODE-JUBA-SORG-001", "soil_moisture_percentage": NaN}'])
def test_garbage_bodies_are_refused(client, conn, sms, raw):
    r = client.post("/api/v1/telemetry", content=raw, headers={"X-Node-Key": KEYS["NODE-JUBA-SORG-001"], "Content-Type": "application/json"})
    assert r.status_code == 422 and count(conn, "telemetry_readings") == 0 and count(conn, "ingest_rejections") == 1


def test_an_oversized_body_is_refused(client, conn, sms):
    r = client.post("/api/v1/telemetry", content=b"x" * 5000, headers={"X-Node-Key": "k"})
    assert r.status_code == 413
    assert len(conn.execute("SELECT raw_body FROM ingest_rejections").fetchone()[0]) <= 500


def test_the_node_clock_may_run_a_little_fast_but_not_a_lot(client, sms):
    assert ingest(client, at=when(-2)).status_code == 201          # 2 minutes ahead is tolerated
    r = ingest(client, at=when(-30))
    assert r.status_code == 422 and "future" in r.json()["fields"]["recorded_at"]


def test_very_old_readings_are_refused(client, sms):
    assert ingest(client, at=when(29 * 24 * 60)).status_code == 201
    assert ingest(client, at=when(31 * 24 * 60)).status_code == 422


def test_the_same_time_cannot_be_recorded_twice_for_a_node(client, conn, sms):
    at = when(10)
    assert ingest(client, at=at).status_code == 201
    r = ingest(client, at=at)
    assert r.status_code == 409 and count(conn, "telemetry_readings") == 1
    assert ingest(client, device="NODE-JUBA-GNUT-001", at=at).status_code == 201   # another node, same moment: fine


def test_a_dry_reading_texts_the_farmer_and_logs_the_message(client, conn, sms):
    r = ingest(client, moisture=18.5)
    assert r.status_code == 201
    alert = r.json()["alerts"][0]
    assert (alert["severity"], alert["metric"], alert["sms_status"]) == ("CRITICAL", "SOIL_MOISTURE", "SENT")
    assert sms.sent == [("+211900000001", "KILIMOSMART: Soil moisture low (18.5%). Irrigate or mulch if water is available. Reply not required.")]
    row = conn.execute("SELECT * FROM sms_messages").fetchone()
    assert (row["status"], row["provider_ref"], row["provider"], row["phone_number"]) == ("SENT", "fake-1", "LOG", "+211900000001")
    log = client.get("/api/v1/sms", headers=auth(client, JUBA)).json()
    assert len(log) == 1 and log[0]["farmer_name"] == "Achol Akol"
    assert client.get("/api/v1/overview", headers=auth(client, JUBA)).json()["alerts_24h"] == 1


def test_a_failed_send_keeps_the_alert_and_records_why(client, conn, sms):
    sms.ok = False
    r = ingest(client, moisture=15)
    assert r.status_code == 201 and r.json()["alerts"][0]["sms_status"] == "FAILED"   # the node is not asked to retry
    row = conn.execute("SELECT * FROM sms_messages").fetchone()
    assert row["status"] == "FAILED" and row["provider_ref"] == "FAILED: gateway down"
    assert conn.execute("SELECT COUNT(*) FROM alert_events").fetchone()[0] == 1


def test_a_provider_that_crashes_cannot_break_ingest(client, conn, sms):
    sms.boom = True
    r = ingest(client, moisture=15)
    assert r.status_code == 201 and conn.execute("SELECT status FROM sms_messages").fetchone()[0] == "FAILED"
    assert count(conn, "telemetry_readings") == 1


def test_only_administrators_read_the_rejection_log(client, sms):
    ingest(client, key="wrong")
    assert client.get("/api/v1/rejections", headers=auth(client, JUBA)).status_code == 403
    rows = client.get("/api/v1/rejections", headers=auth(client, ADMIN)).json()
    assert len(rows) == 1 and "wrong key" in rows[0]["reason"]
