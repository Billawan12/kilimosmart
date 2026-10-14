"""Weeks 10-11: the system reports that staff use to decide what to do next."""
import csv
import io

import pytest

from tests.conftest import ADMIN, BOR, BUYER, JUBA, auth, ingest, when

URL = "/api/v1/reports/summary"


def get(client, who, **params):
    return client.get(URL, params=params, headers=auth(client, who))


def dry(client, device="NODE-JUBA-SORG-001", at=None):
    """A reading that breaks the sorghum moisture rule (CRITICAL) and nothing else."""
    return ingest(client, device=device, moisture=10.0, temp=30.0, index=60.0, at=at or when(5))


def test_reports_are_for_staff_only(client):
    assert client.get(URL).status_code == 401
    assert client.get(URL, headers=auth(client, BUYER)).status_code == 403
    assert client.get("/api/v1/reports/alerts.csv", headers=auth(client, BUYER)).status_code == 403
    assert get(client, JUBA).status_code == 200 and get(client, ADMIN).status_code == 200


def test_an_empty_system_reports_zeros_not_errors(client):
    body = get(client, ADMIN).json()
    assert body["totals"]["alerts"] == 0 and body["totals"]["sms"] == 0
    assert body["totals"]["sms_delivery_rate"] is None  # no messages, so no rate rather than a division by zero
    assert body["alerts"] == [] and body["repeat_alerts"] == []


def test_alerts_are_counted_by_county_crop_and_severity(client, sms):
    assert dry(client).status_code == 201
    body = get(client, ADMIN).json()
    row = next(a for a in body["alerts"] if a["county_name"] == "Juba" and a["crop_code"] == "SORGHUM")
    assert (row["metric"], row["severity"], row["alerts"]) == ("SOIL_MOISTURE", "CRITICAL", 1)
    assert body["totals"]["alerts"] == 1 and body["totals"]["critical_alerts"] == 1
    assert body["sms"]["SENT"] == 1 and body["totals"]["sms_delivery_rate"] == 100.0


def test_an_operator_sees_only_their_own_cooperative(client, sms):
    dry(client)
    dry(client, device="NODE-BOR-SORG-001")
    juba = get(client, JUBA).json()
    assert {a["county_name"] for a in juba["alerts"]} == {"Juba"} and juba["totals"]["alerts"] == 1
    assert {n["county_name"] for n in juba["nodes"]} == {"Juba"}
    assert {h["county_name"] for h in juba["harvest"]} == {"Juba"}
    assert get(client, ADMIN).json()["totals"]["alerts"] == 2


def test_an_operator_cannot_widen_the_scope_with_a_parameter(client, sms):
    dry(client, device="NODE-BOR-SORG-001")
    assert get(client, JUBA, cooperative_id=2).json()["totals"]["alerts"] == 0


def test_the_admin_can_narrow_to_one_cooperative(client, sms):
    dry(client)
    dry(client, device="NODE-BOR-SORG-001")
    coop = client.get("/api/v1/cooperatives", headers=auth(client, ADMIN)).json()
    juba_id = next(c["cooperative_id"] for c in coop if c["county_name"] == "Juba")
    body = get(client, ADMIN, cooperative_id=juba_id).json()
    assert {a["county_name"] for a in body["alerts"]} == {"Juba"}


def test_the_period_decides_which_alerts_are_counted(client, conn, sms):
    dry(client)
    conn.execute("UPDATE alert_events SET created_at = datetime('now', '-10 days')")
    conn.commit()
    assert get(client, ADMIN, days=7).json()["totals"]["alerts"] == 0
    assert get(client, ADMIN, days=30).json()["totals"]["alerts"] == 1


@pytest.mark.parametrize("days", [0, -1, 366, "abc"])
def test_a_silly_period_is_refused(client, days):
    assert get(client, ADMIN, days=days).status_code == 422


def test_failed_messages_lower_the_delivery_rate_and_raise_a_warning(client, conn, sms):
    dry(client)
    conn.execute("UPDATE sms_messages SET status = 'FAILED'")
    conn.commit()
    body = get(client, ADMIN).json()
    assert body["totals"]["sms_failed"] == 1 and body["totals"]["sms_delivery_rate"] == 0.0
    assert any("failed to send" in a["text"] for a in body["attention"])


def test_a_node_with_no_recent_reading_is_flagged_silent(client, sms):
    ingest(client, at=when(60 * 30))  # 30 hours ago
    nodes = {n["device_uid"]: n for n in get(client, ADMIN).json()["nodes"]}
    assert nodes["NODE-JUBA-SORG-001"]["silent"] is True
    assert nodes["NODE-JUBA-SORG-001"]["hours_since_last_reading"] >= 29
    assert nodes["NODE-BOR-SORG-001"]["silent"] is True  # never reported at all
    assert nodes["NODE-BOR-SORG-001"]["hours_since_last_reading"] is None


def test_a_node_that_just_reported_is_not_silent_and_an_inactive_one_is_never_flagged(client, conn, sms):
    ingest(client, at=when(5))
    conn.execute("UPDATE sensor_nodes SET status = 'INACTIVE' WHERE device_uid = 'NODE-BOR-GNUT-001'")
    conn.commit()
    body = get(client, ADMIN).json()
    nodes = {n["device_uid"]: n for n in body["nodes"]}
    assert nodes["NODE-JUBA-SORG-001"]["silent"] is False
    assert nodes["NODE-BOR-GNUT-001"]["silent"] is False
    assert body["totals"]["nodes_active"] == 3
    assert any("sent no reading" in a["text"] for a in body["attention"])


def test_farmers_with_the_most_alerts_are_listed_first(client, conn, sms):
    for minutes in (50, 40, 30):  # the cooldown holds repeats back, so move the earlier alerts out of its way
        dry(client, at=when(minutes))
        conn.execute("UPDATE alert_events SET created_at = datetime('now', '-2 days') WHERE event_id = (SELECT MAX(event_id) FROM alert_events)")
        conn.commit()
    dry(client, device="NODE-BOR-SORG-001")
    repeat = get(client, ADMIN).json()["repeat_alerts"]
    assert repeat[0]["alerts"] >= 1 and len(repeat) <= 5
    assert [r["alerts"] for r in repeat] == sorted((r["alerts"] for r in repeat), reverse=True)


def test_readings_summary_gives_average_and_lowest_moisture(client, sms):
    ingest(client, moisture=40, at=when(30))
    ingest(client, moisture=20, at=when(20))
    row = next(r for r in get(client, ADMIN).json()["readings"] if r["county_name"] == "Juba" and r["crop_code"] == "SORGHUM")
    assert (row["readings"], row["avg_moisture"], row["min_moisture"]) == (2, 30.0, 20.0)


def test_harvest_report_matches_the_listings_and_leaves_out_withdrawn_ones(client, conn):
    conn.execute("UPDATE market_listings SET status = 'WITHDRAWN' WHERE listing_id = 1")
    conn.commit()
    harvest = get(client, ADMIN).json()["harvest"]
    assert all(h["status"] != "WITHDRAWN" for h in harvest)
    bor = [h for h in harvest if h["county_name"] == "Bor" and h["crop_code"] == "SORGHUM"]
    assert {h["status"]: h["volume_kg"] for h in bor} == {"AVAILABLE": 5600.0, "SOLD": 2000.0}
    assert next(h for h in bor if h["status"] == "AVAILABLE")["average_price_ssp_per_kg"] == 780.0


def test_refused_readings_are_grouped_by_reason_for_the_admin_only(client, sms):
    ingest(client, key="nope")
    ingest(client, key=None)
    ingest(client, device="NODE-NOBODY-001", key="x")
    body = get(client, ADMIN).json()
    by = {r["category"]: r["refused"] for r in body["rejections"]}
    assert by == {"Wrong node key": 1, "Missing node key": 1, "Unknown device": 1}
    assert any("were refused" in a["text"] for a in body["attention"])
    assert get(client, JUBA).json()["rejections"] is None


def test_the_report_never_contains_phone_numbers_or_hashes(client, sms):
    dry(client)
    text = get(client, ADMIN).text
    assert "+211" not in text and "password" not in text and "node_key_hash" not in text


# ---- CSV export -------------------------------------------------------------------------------
def csv_rows(client, who, **params):
    r = client.get("/api/v1/reports/alerts.csv", params=params, headers=auth(client, who))
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    return r, list(csv.reader(io.StringIO(r.text)))


def test_csv_has_a_header_and_one_row_per_alert_without_phone_numbers(client, sms):
    dry(client)
    r, rows = csv_rows(client, ADMIN)
    assert rows[0] == ["time_utc", "county", "cooperative", "farmer", "crop", "metric", "severity", "sms_status"]
    assert len(rows) == 2 and rows[1][1] == "Juba" and rows[1][-2:] == ["CRITICAL", "SENT"]
    assert "+211" not in r.text and "attachment" in r.headers["content-disposition"]


def test_csv_is_scoped_like_the_screen(client, sms):
    dry(client)
    dry(client, device="NODE-BOR-SORG-001")
    assert len(csv_rows(client, JUBA)[1]) == 2
    assert len(csv_rows(client, BOR)[1]) == 2
    assert len(csv_rows(client, ADMIN)[1]) == 3


def test_csv_cells_that_look_like_formulas_are_defused(client, conn, sms):
    dry(client)
    conn.execute("UPDATE farmers SET full_name = '=HYPERLINK(\"http://evil.example\",\"x\")' WHERE farmer_id = (SELECT farmer_id FROM alert_events LIMIT 1)")
    conn.commit()
    _, rows = csv_rows(client, ADMIN)
    assert rows[1][3].startswith("'=")
