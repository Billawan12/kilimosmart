"""Shared stations, call list, growth stages, soil reports, outcomes, consent, delivery reports and cost."""
import pytest

from app.services.soil_reports import parse_soil
from app.services.sms import parse_cost
from tests.conftest import ADMIN, BOR, BUYER, JUBA, auth, ingest, when
from tests.test_sms_inbound import H, SECRET, post  # noqa: F401


@pytest.fixture(autouse=True)
def secret(monkeypatch):
    monkeypatch.setenv("SMS_INBOUND_SECRET", SECRET)


def juba_ids(conn, n=4):
    return [r[0] for r in conn.execute("SELECT f.farmer_id FROM farmers f JOIN cooperatives c ON c.cooperative_id = f.cooperative_id "
                                       "JOIN users u ON u.cooperative_id = c.cooperative_id WHERE u.email = ? ORDER BY f.farmer_id LIMIT ?", (JUBA, n))]


def phone(conn, fid):
    return conn.execute("SELECT phone_number FROM farmers WHERE farmer_id = ?", (fid,)).fetchone()[0]


def node_id(conn, uid="NODE-JUBA-SORG-001"):
    return conn.execute("SELECT node_id FROM sensor_nodes WHERE device_uid = ?", (uid,)).fetchone()[0]


# ---- shared stations ------------------------------------------------------------------------------
def test_a_station_alerts_every_farmer_it_covers(client, conn, sms):
    host, a, b, _ = juba_ids(conn)
    r = client.put(f"/api/v1/nodes/{node_id(conn)}/farmers", json={"farmer_ids": [a, b, host]}, headers=auth(client, JUBA))
    assert r.status_code == 200 and {f["farmer_id"] for f in r.json()["covered"]} == {a, b}  # the host is not listed twice
    res = ingest(client, moisture=5.0)
    assert res.status_code == 201
    assert {p for p, _ in sms.sent} == {phone(conn, x) for x in (host, a, b)}
    assert conn.execute("SELECT COUNT(*) FROM alert_events").fetchone()[0] >= 3


def test_a_station_cannot_cover_a_farmer_from_another_cooperative(client, conn):
    other = conn.execute("SELECT f.farmer_id FROM farmers f JOIN users u ON u.cooperative_id = f.cooperative_id WHERE u.email = ? LIMIT 1", (BOR,)).fetchone()[0]
    r = client.put(f"/api/v1/nodes/{node_id(conn)}/farmers", json={"farmer_ids": [other]}, headers=auth(client, JUBA))
    assert r.status_code == 422
    assert client.put(f"/api/v1/nodes/{node_id(conn)}/farmers", json={"farmer_ids": []}, headers=auth(client, BOR)).status_code == 404


def test_coverage_cost_only_appears_when_a_unit_cost_is_typed(client, conn):
    h = auth(client, JUBA)
    plain = client.get("/api/v1/nodes/coverage", headers=h).json()
    assert plain["cost_shared_stations"] is None and plain["farmers"] >= plain["active_stations"] >= 1
    priced = client.get("/api/v1/nodes/coverage?unit_cost=100", headers=h).json()
    assert priced["cost_one_per_farmer"] == 100 * priced["farmers"] and priced["cost_shared_stations"] == 100 * priced["active_stations"]
    assert priced["saving"] == priced["cost_one_per_farmer"] - priced["cost_shared_stations"]


def test_an_opted_out_farmer_on_a_station_gets_no_text_but_the_event_is_kept(client, conn, sms):
    host, a, *_ = juba_ids(conn)
    client.put(f"/api/v1/nodes/{node_id(conn)}/farmers", json={"farmer_ids": [a]}, headers=auth(client, JUBA))
    conn.execute("INSERT INTO sms_optouts(farmer_id) VALUES (?)", (a,))
    conn.commit()
    ingest(client, moisture=5.0)
    assert phone(conn, a) not in {p for p, _ in sms.sent}
    assert conn.execute("SELECT COUNT(*) FROM alert_events WHERE farmer_id = ?", (a,)).fetchone()[0] >= 1


# ---- call list ------------------------------------------------------------------------------------
def test_a_farmer_who_cannot_read_texts_gets_a_call_task_not_an_sms(client, conn, sms):
    host, *_ = juba_ids(conn)
    assert client.patch(f"/api/v1/farmers/{host}", json={"contact_channel": "CALL"}, headers=auth(client, JUBA)).json()["contact_channel"] == "CALL"
    ingest(client, moisture=5.0)
    assert sms.sent == []
    calls = client.get("/api/v1/calls", headers=auth(client, JUBA)).json()
    assert calls and calls[0]["farmer_id"] == host and calls[0]["script"].startswith("KILIMOSMART")
    assert client.get("/api/v1/calls", headers=auth(client, BOR)).json() == []
    cid = calls[0]["call_id"]
    assert client.post(f"/api/v1/calls/{cid}/done", headers=auth(client, BOR)).status_code == 404
    assert client.post(f"/api/v1/calls/{cid}/done", headers=auth(client, JUBA)).json()["status"] == "DONE"
    assert client.post(f"/api/v1/calls/{cid}/done", headers=auth(client, JUBA)).status_code == 409
    assert client.get("/api/v1/calls", headers=auth(client, JUBA)).json() == []
    assert client.get("/api/v1/calls", headers=auth(client, BUYER)).status_code == 403


# ---- growth stages ---------------------------------------------------------------------------------
def stage(client, **kw):
    body = {"crop_code": "SORGHUM", "stage_name": "Flowering", "from_day": 40, "to_day": 70, **kw}
    return client.post("/api/v1/stages", json=body, headers=auth(client, ADMIN))


def test_stages_are_admin_only_and_must_not_overlap(client):
    assert stage(client).status_code == 201
    assert stage(client, stage_name="Other", from_day=60, to_day=80).status_code == 422
    assert stage(client, stage_name="Late", from_day=71, to_day=90).status_code == 201
    assert client.post("/api/v1/stages", json={"crop_code": "SORGHUM", "stage_name": "X", "from_day": 1, "to_day": 2}, headers=auth(client, JUBA)).status_code == 403
    assert stage(client, stage_name="Bad", from_day=9, to_day=3).status_code == 422


def test_a_stage_threshold_replaces_the_normal_one_while_the_crop_is_in_that_stage(client, conn, sms):
    from datetime import date, timedelta
    host, *_ = juba_ids(conn)
    sid = stage(client).json()["stage_id"]
    rule = conn.execute("SELECT rule_id, threshold FROM alert_rules r JOIN crops c ON c.crop_id = r.crop_id WHERE c.crop_code = 'SORGHUM' AND metric = 'SOIL_MOISTURE'").fetchone()
    # Planted 50 days ago: in the flowering stage, where only below 10% should alert.
    planted = (date.today() - timedelta(days=50)).isoformat()
    r = client.put("/api/v1/plantings", json={"farmer_id": host, "crop_code": "SORGHUM", "planted_on": planted}, headers=auth(client, JUBA))
    assert r.status_code == 200 and r.json()[0]["stage_name"] == "Flowering" and r.json()[0]["days_since_planting"] == 50
    assert client.put("/api/v1/stages/overrides", json={"rule_id": rule["rule_id"], "stage_id": sid, "threshold": 10}, headers=auth(client, ADMIN)).status_code == 200
    ingest(client, moisture=rule["threshold"] - 2)           # below the normal threshold, above the stage one
    assert not [m for m in sms.sent if "Soil moisture" in m[1]]
    ingest(client, moisture=5.0, at=when(1))
    assert any("Soil moisture" in m[1] for m in sms.sent)


def test_an_override_must_match_the_rule_and_stage_crop_and_range(client, conn):
    sid = stage(client).json()["stage_id"]
    gnut = conn.execute("SELECT rule_id FROM alert_rules r JOIN crops c ON c.crop_id = r.crop_id WHERE c.crop_code = 'GROUNDNUT' LIMIT 1").fetchone()[0]
    assert client.put("/api/v1/stages/overrides", json={"rule_id": gnut, "stage_id": sid, "threshold": 10}, headers=auth(client, ADMIN)).status_code == 422
    sorg = conn.execute("SELECT rule_id FROM alert_rules r JOIN crops c ON c.crop_id = r.crop_id WHERE c.crop_code = 'SORGHUM' AND metric = 'SOIL_MOISTURE'").fetchone()[0]
    assert client.put("/api/v1/stages/overrides", json={"rule_id": sorg, "stage_id": sid, "threshold": 500}, headers=auth(client, ADMIN)).status_code == 422


def test_planting_dates_are_checked_and_scoped(client, conn):
    host, *_ = juba_ids(conn)
    h = auth(client, JUBA)
    assert client.put("/api/v1/plantings", json={"farmer_id": host, "crop_code": "SORGHUM", "planted_on": "2999-01-01"}, headers=h).status_code == 422
    assert client.put("/api/v1/plantings", json={"farmer_id": host, "crop_code": "SORGHUM", "planted_on": "2001-01-01"}, headers=h).status_code == 422
    assert client.put("/api/v1/plantings", json={"farmer_id": host, "crop_code": "SORGHUM", "planted_on": "2020-01-01"}, headers=auth(client, BOR)).status_code == 422


# ---- soil reports ----------------------------------------------------------------------------------
@pytest.mark.parametrize("text,expected", [
    ("SOIL DRY", ("DRY", None)), ("soil wet", ("WET", None)), ("Soil fine", ("OK", None)), ("SOIL 18", (None, 18.0)),
    ("soil 17.5%", (None, 17.5)), ("soil dry 12", ("DRY", 12.0)), ("تربة جافة", ("DRY", None)), ("تربة ١٨", (None, 18.0)),
    ("تربة مبللة", ("WET", None)), ("تربة جيدة", ("OK", None)),
    ("soil", None), ("soil 150", None), ("soil purple", None), ("my soil is dry", None), ("OK", None), ("dry", None),
])
def test_soil_text_parsing(text, expected):
    assert parse_soil(text) == expected


def test_a_soil_text_is_saved_and_never_sends_an_alert(client, conn, sms):
    host, *_ = juba_ids(conn)
    post(client, phone(conn, host), "SOIL DRY")
    row = conn.execute("SELECT * FROM field_reports").fetchone()
    assert row["soil_state"] == "DRY" and row["source"] == "SMS" and row["farmer_id"] == host
    assert "told your cooperative" in sms.sent[-1][1]
    assert conn.execute("SELECT COUNT(*) FROM alert_events").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM farmer_questions").fetchone()[0] == 0


def test_a_low_number_is_flagged_and_gets_the_follow_up_reply(client, conn, sms):
    host, *_ = juba_ids(conn)
    post(client, phone(conn, host), "SOIL 5")
    assert "below our alert level" in sms.sent[-1][1]
    post(client, phone(conn, host), "SOIL 90")
    assert "below our alert level" not in sms.sent[-1][1]
    rows = client.get("/api/v1/field-reports", headers=auth(client, JUBA)).json()
    assert rows["summary"]["reports"] == 2 and rows["summary"]["needing_attention"] == 1


def test_the_arabic_soil_reply_comes_back_in_arabic(client, conn, sms):
    host, *_ = juba_ids(conn)
    post(client, phone(conn, host), "تربة جافة")
    assert sms.sent[-1][1].startswith("كيلموسمارت")


def test_a_report_is_compared_with_the_nearest_node_reading(client, conn, sms):
    host, *_ = juba_ids(conn)
    ingest(client, moisture=30.0)
    r = client.post("/api/v1/field-reports", json={"farmer_id": host, "moisture_percentage": 24}, headers=auth(client, JUBA))
    assert r.status_code == 201
    data = client.get("/api/v1/field-reports", headers=auth(client, JUBA)).json()
    rep = data["reports"][0]
    assert rep["node"]["node_moisture"] == 30.0 and rep["difference"] == -6.0
    assert data["summary"]["compared"] == 1 and data["summary"]["mean_absolute_difference"] == 6.0


def test_operator_reports_are_validated_and_scoped(client, conn):
    host, *_ = juba_ids(conn)
    h = auth(client, JUBA)
    assert client.post("/api/v1/field-reports", json={"farmer_id": host}, headers=h).status_code == 422
    assert client.post("/api/v1/field-reports", json={"farmer_id": host, "moisture_percentage": 101}, headers=h).status_code == 422
    assert client.post("/api/v1/field-reports", json={"farmer_id": host, "soil_state": "DRY"}, headers=auth(client, BOR)).status_code == 422
    assert client.get("/api/v1/field-reports", headers=auth(client, BUYER)).status_code == 403
    client.post("/api/v1/field-reports", json={"farmer_id": host, "soil_state": "WET"}, headers=h)
    assert client.get("/api/v1/field-reports", headers=auth(client, BOR)).json()["summary"]["reports"] == 0


# ---- outcomes and response metrics ---------------------------------------------------------------------
def test_ok_and_2_record_whether_the_farmer_acted(client, conn, sms):
    host, a, *_ = juba_ids(conn)
    client.put(f"/api/v1/nodes/{node_id(conn)}/farmers", json={"farmer_ids": [a]}, headers=auth(client, JUBA))
    ingest(client, moisture=5.0)
    post(client, phone(conn, host), "OK")
    post(client, phone(conn, a), "2")
    outcomes = {r["farmer_id"]: r["outcome"] for r in conn.execute("SELECT farmer_id, outcome FROM alert_acknowledgements")}
    assert outcomes[host] == "ACTED" and outcomes[a] == "COULD_NOT"
    assert "could not act" in sms.sent[-1][1]
    m = client.get("/api/v1/insights/response", headers=auth(client, JUBA)).json()
    assert m["alerts_sent"] >= 2 and m["replies"] == 2 and m["acted"] == 1 and m["could_not_act"] == 1
    assert m["reply_rate"] == round(2 / m["alerts_sent"], 3) and m["median_minutes_to_reply"] is not None
    assert client.get("/api/v1/insights/response", headers=auth(client, BOR)).json()["replies"] == 0


def test_response_metrics_with_no_alerts_have_no_rates(client):
    m = client.get("/api/v1/insights/response", headers=auth(client, JUBA)).json()
    assert m["alerts_sent"] == 0 and m["reply_rate"] is None and m["median_minutes_to_reply"] is None


def test_arabic_digits_two_and_no_work_as_could_not(client, conn, sms):
    host, *_ = juba_ids(conn)
    ingest(client, moisture=5.0)
    post(client, phone(conn, host), "٢")
    assert conn.execute("SELECT outcome FROM alert_acknowledgements").fetchone()[0] == "COULD_NOT"


# ---- rule and message review ---------------------------------------------------------------------------
def test_a_rule_review_records_a_person_and_a_source_and_is_admin_only(client, conn):
    rid = client.get("/api/v1/rules", headers=auth(client, ADMIN)).json()[0]["rule_id"]
    assert client.get("/api/v1/rules", headers=auth(client, ADMIN)).json()[0]["reviewed_by"] == ""
    body = {"reviewed_by": "A. Extension Officer", "source_note": "County extension guide, section on moisture"}
    assert client.post(f"/api/v1/rules/{rid}/review", json=body, headers=auth(client, JUBA)).status_code == 403
    out = client.post(f"/api/v1/rules/{rid}/review", json=body, headers=auth(client, ADMIN)).json()
    assert out["reviewed_by"] == "A. Extension Officer" and out["reviewed_at"] and "guide" in out["source_note"]
    assert client.post(f"/api/v1/rules/{rid}/review", json={"reviewed_by": "x"}, headers=auth(client, ADMIN)).status_code == 422


def test_templates_start_unreviewed_and_can_be_approved_and_sent_back(client):
    h = auth(client, ADMIN)
    tpls = client.get("/api/v1/rules/templates", headers=h).json()
    assert tpls and all(t["review_status"] == "NEEDS_REVIEW" for t in tpls)
    ar = next(t for t in tpls if t["locale"] == "ar")
    ok = client.post(f"/api/v1/rules/templates/{ar['template_key']}/review", json={"approved": True, "reviewed_by": "Native Reader"}, headers=h).json()
    assert ok["review_status"] == "APPROVED" and ok["reviewed_by"] == "Native Reader"
    back = client.post(f"/api/v1/rules/templates/{ar['template_key']}/review", json={"approved": False, "reviewed_by": "Native Reader"}, headers=h).json()
    assert back["review_status"] == "NEEDS_REVIEW" and back["reviewed_by"] == ""
    assert client.post("/api/v1/rules/templates/nope/review", json={"approved": True, "reviewed_by": "Native Reader"}, headers=h).status_code == 404


# ---- consent and weekly prices ----------------------------------------------------------------------------
def test_consent_is_recorded_when_an_operator_ticks_it_and_when_the_farmer_texts_start(client, conn, sms):
    h = auth(client, JUBA)
    made = client.post("/api/v1/farmers", json={"full_name": "New Farmer", "phone_number": "+211900123456", "consent": True}, headers=h).json()
    assert made["consent_source"] == "OPERATOR" and made["consent_at"]
    plain = client.post("/api/v1/farmers", json={"full_name": "Other Farmer", "phone_number": "+211900123457"}, headers=h).json()
    assert plain["consent_source"] == "UNRECORDED" and plain["consent_at"] is None
    post(client, "+211900123457", "START")
    row = conn.execute("SELECT consent_source, consent_at FROM farmers WHERE phone_number = '+211900123457'").fetchone()
    assert row["consent_source"] == "SMS" and row["consent_at"]
    cleared = client.patch(f"/api/v1/farmers/{made['farmer_id']}", json={"consent": False}, headers=h).json()
    assert cleared["consent_source"] == "UNRECORDED" and cleared["consent_at"] is None


def test_an_import_records_consent_only_when_confirmed(client, conn):
    h = auth(client, JUBA)
    csv = "full_name,phone_number\nImport One,+211900555001\n"
    client.post("/api/v1/farmers/import", json={"csv_text": csv}, headers=h)
    assert conn.execute("SELECT consent_source FROM farmers WHERE phone_number = '+211900555001'").fetchone()[0] == "UNRECORDED"
    csv2 = "full_name,phone_number\nImport Two,+211900555002\n"
    client.post("/api/v1/farmers/import", json={"csv_text": csv2, "consent_confirmed": True}, headers=h)
    assert conn.execute("SELECT consent_source FROM farmers WHERE phone_number = '+211900555002'").fetchone()[0] == "IMPORT"


def test_weekly_prices_can_be_turned_on_and_off_by_text(client, conn, sms):
    host, *_ = juba_ids(conn)
    post(client, phone(conn, host), "WEEKLY")
    assert conn.execute("SELECT weekly_prices FROM farmers WHERE farmer_id = ?", (host,)).fetchone()[0] == 1
    post(client, phone(conn, host), "weekly off")
    assert conn.execute("SELECT weekly_prices FROM farmers WHERE farmer_id = ?", (host,)).fetchone()[0] == 0
    post(client, phone(conn, host), "اسبوعي")
    assert conn.execute("SELECT weekly_prices FROM farmers WHERE farmer_id = ?", (host,)).fetchone()[0] == 1
    assert sms.sent[-1][1].startswith("كيلموسمارت")


def test_every_english_reply_still_fits_one_text():
    from app.routers.sms_inbound import MSG
    for key, text in MSG["en"].items():
        if key not in ("prices", "price_part"):
            assert len(text) <= 160, key


# ---- delivery reports and cost ----------------------------------------------------------------------------
def test_parse_cost():
    assert parse_cost("KES 0.8000") == (0.8, "KES")
    assert parse_cost("ssp 2") == (2.0, "SSP")
    assert parse_cost(None) == (None, None) and parse_cost("free") == (None, None) and parse_cost("KES abc") == (None, None)


def test_a_delivery_report_updates_the_message_and_needs_the_secret(client, conn, sms):
    ingest(client, moisture=5.0)
    ref = conn.execute("SELECT provider_ref FROM sms_messages LIMIT 1").fetchone()[0]
    assert client.post("/api/v1/sms/delivery", json={"id": ref, "status": "Success"}).status_code == 401
    assert client.post("/api/v1/sms/delivery", json={"id": ref}, headers=H).status_code == 422
    assert client.post("/api/v1/sms/delivery", json={"id": ref, "status": "Success"}, headers=H).status_code == 200
    row = conn.execute("SELECT delivery_status, delivered_at FROM sms_messages WHERE provider_ref = ?", (ref,)).fetchone()
    assert row["delivery_status"] == "Success" and row["delivered_at"]
    m = client.get("/api/v1/insights/messages", headers=auth(client, ADMIN)).json()
    assert m["delivery_reported"] == 1 and m["delivered"] == 1 and m["texts"] >= 1


def test_costs_are_summed_by_currency_and_only_when_the_gateway_stated_them(client, conn):
    from tests.conftest import FakeProvider, get_sms_provider
    from app.services.sms import SendResult

    class Priced(FakeProvider):
        def send(self, phone, body):
            self.sent.append((phone, body))
            return SendResult(True, ref=f"p-{len(self.sent)}", cost_amount=0.8, cost_currency="KES")

    client.app.dependency_overrides[get_sms_provider] = lambda: Priced()
    ingest(client, moisture=5.0)
    m = client.get("/api/v1/insights/messages", headers=auth(client, ADMIN)).json()
    assert m["costs"] and m["costs"][0]["currency"] == "KES" and m["costs"][0]["amount"] == round(0.8 * m["texts_with_price"], 4)
    assert client.get("/api/v1/insights/messages", headers=auth(client, BUYER)).status_code == 403
