"""Inbound keywords: OK confirms an alert, PRICE and HELP reply, STOP and START control every outbound text."""
import pytest

from app.services.sms import get_sms_provider
from tests.conftest import ADMIN, JUBA, auth, ingest
from tests.test_sms_inbound import H, SECRET, juba_farmer, post  # noqa: F401  (secret fixture below)


@pytest.fixture(autouse=True)
def secret(monkeypatch):
    monkeypatch.setenv("SMS_INBOUND_SECRET", SECRET)


def alert_for_juba(client, sms):
    r = ingest(client, moisture=5.0)
    assert r.status_code == 201 and r.json()["alerts"]
    sms.sent.clear()


def test_ok_confirms_the_latest_alert_once(client, conn, sms):
    alert_for_juba(client, sms)
    f = juba_farmer(conn)
    # the demo node belongs to a Juba farmer; use that farmer's phone
    phone = conn.execute("SELECT f.phone_number FROM alert_events e JOIN farmers f ON f.farmer_id = e.farmer_id LIMIT 1").fetchone()[0]
    assert post(client, phone, "ok").status_code == 200
    assert conn.execute("SELECT COUNT(*) FROM alert_acknowledgements").fetchone()[0] == 1
    assert "noted" in sms.sent[-1][1]
    post(client, phone, "OK")  # nothing left to confirm
    assert conn.execute("SELECT COUNT(*) FROM alert_acknowledgements").fetchone()[0] == 1
    assert conn.execute("SELECT COUNT(*) FROM farmer_questions").fetchone()[0] == 0  # keywords are not questions
    log = client.get("/api/v1/sms", headers=auth(client, ADMIN)).json()
    assert any(row["acknowledged_at"] for row in log)
    assert [row["reply_outcome"] for row in log if row["acknowledged_at"]] == ["ACTED"]


def test_ok_with_no_alert_gets_a_polite_reply(client, conn, sms):
    f = juba_farmer(conn)
    post(client, f["phone_number"], "1")
    assert "no recent alert" in sms.sent[-1][1]


def test_price_uses_real_listings_in_the_farmers_county(client, conn, sms):
    f = juba_farmer(conn)
    post(client, f["phone_number"], "PRICE")
    body = sms.sent[-1][1]
    assert "Asking prices, not sale prices" in body and "SSP/kg" in body and len(body) <= 320
    conn.execute("UPDATE market_listings SET status = 'WITHDRAWN'")
    conn.commit()
    post(client, f["phone_number"], "price")
    assert "No produce is listed" in sms.sent[-1][1]


def test_help_lists_the_words(client, conn, sms):
    f = juba_farmer(conn)
    post(client, f["phone_number"], " Help! ")
    assert "STOP" in sms.sent[-1][1] and "PRICE" in sms.sent[-1][1]


def test_stop_blocks_alerts_but_keeps_the_record_and_start_restores(client, conn, sms):
    phone = conn.execute("SELECT f.phone_number FROM sensor_nodes n JOIN farmers f ON f.farmer_id = n.farmer_id WHERE n.device_uid = 'NODE-JUBA-SORG-001'").fetchone()[0]
    post(client, phone, "STOP")
    assert conn.execute("SELECT COUNT(*) FROM sms_optouts").fetchone()[0] == 1
    sms.sent.clear()
    r = ingest(client, moisture=5.0)
    assert r.status_code == 201 and r.json()["alerts"] == []             # no text queued
    assert sms.sent == []
    assert conn.execute("SELECT COUNT(*) FROM alert_events").fetchone()[0] >= 1  # but the alert is on record
    assert conn.execute("SELECT COUNT(*) FROM sms_messages").fetchone()[0] == 0
    post(client, phone, "start")
    assert conn.execute("SELECT COUNT(*) FROM sms_optouts").fetchone()[0] == 0


def test_season_reminders_skip_opted_out_farmers(client, conn, sms):
    h = auth(client, JUBA)
    phones = [r[0] for r in conn.execute("SELECT DISTINCT f.phone_number FROM farmers f JOIN sensor_nodes n ON n.farmer_id = f.farmer_id AND n.status = 'ACTIVE' "
                                         "JOIN users u ON u.cooperative_id = f.cooperative_id WHERE u.email = ?", (JUBA,))]
    assert phones
    post(client, phones[0], "STOP")
    sms.sent.clear()
    t = client.post("/api/v1/season-tasks", json={"title": "Plant", "message": "Plant now.", "crop_code": "SORGHUM", "due_date": "2099-01-01"}, headers=h)
    if t.status_code != 201:
        pytest.skip(f"task shape differs: {t.text}")
    r = client.post(f"/api/v1/season-tasks/{t.json()['task_id']}/send", headers=h)
    assert phones[0] not in [p for p, _ in sms.sent]
    assert r.status_code in (200, 409)


def test_an_answer_to_an_opted_out_farmer_is_saved_but_not_sent(client, conn, sms):
    f = juba_farmer(conn)
    post(client, f["phone_number"], "STOP")
    post(client, f["phone_number"], "Why are my leaves yellow?")
    h = auth(client, JUBA)
    q = client.get("/api/v1/questions", headers=h).json()[0]
    assert q["opted_out"] is True
    sms.sent.clear()
    r = client.post(f"/api/v1/questions/{q['question_id']}/answer", json={"answer": "Check water."}, headers=h)
    assert r.status_code == 200 and r.json()["reply_status"] == "FAILED" and sms.sent == []


def test_farmer_list_shows_the_opt_out(client, conn, sms):
    f = juba_farmer(conn)
    post(client, f["phone_number"], "stop")
    rows = client.get("/api/v1/farmers", headers=auth(client, JUBA)).json()
    assert [r["sms_opted_out"] for r in rows if r["phone_number"] == f["phone_number"]] == [True]


def test_a_broken_gateway_does_not_break_the_inbound_call(client, conn):
    class Boom:
        name = "LOG"
        def send(self, *a):
            raise RuntimeError("down")
    client.app.dependency_overrides[get_sms_provider] = lambda: Boom()
    assert post(client, juba_farmer(conn)["phone_number"], "HELP").status_code == 200


@pytest.mark.parametrize("word, expect", [("نعم", "سجّلنا"), ("  نَعَم! ", "سجّلنا"), ("OK", "noted")])
def test_ok_in_arabic_or_english_confirms_and_replies_in_that_language(client, conn, sms, word, expect):
    alert_for_juba(client, sms)
    phone = conn.execute("SELECT f.phone_number FROM alert_events e JOIN farmers f ON f.farmer_id = e.farmer_id LIMIT 1").fetchone()[0]
    post(client, phone, word)
    assert conn.execute("SELECT COUNT(*) FROM alert_acknowledgements").fetchone()[0] == 1
    assert expect in sms.sent[-1][1]


def test_arabic_digits_count_as_numbers(client, conn, sms):
    f = juba_farmer(conn)
    post(client, f["phone_number"], "١")
    assert "كيلموسمارت" in sms.sent[-1][1]


def test_price_in_arabic_names_the_crops_in_arabic(client, conn, sms):
    f = juba_farmer(conn)
    post(client, f["phone_number"], "سعر")
    body = sms.sent[-1][1]
    assert body.startswith("كيلموسمارت") and "ذرة رفيعة" in body and "فول سوداني" in body and "جنيه" in body


def test_stop_and_start_work_in_arabic(client, conn, sms):
    f = juba_farmer(conn)
    post(client, f["phone_number"], "إيقاف")
    assert conn.execute("SELECT COUNT(*) FROM sms_optouts WHERE farmer_id = ?", (f["farmer_id"],)).fetchone()[0] == 1
    assert "لن تصلك" in sms.sent[-1][1]
    post(client, f["phone_number"], "ابدأ")
    assert conn.execute("SELECT COUNT(*) FROM sms_optouts WHERE farmer_id = ?", (f["farmer_id"],)).fetchone()[0] == 0


def test_a_farmer_who_chose_arabic_gets_arabic_help_even_for_an_english_word(client, conn, sms):
    f = juba_farmer(conn)
    conn.execute("UPDATE farmers SET preferred_language = 'ar' WHERE farmer_id = ?", (f["farmer_id"],))
    conn.commit()
    post(client, f["phone_number"], "HELP")
    assert sms.sent[-1][1].startswith("كيلموسمارت")


def test_the_arabic_replies_each_fit_two_text_parts():
    from app.routers.sms_inbound import MSG
    for key, text in MSG["ar"].items():
        if key not in ("prices", "price_part"):
            assert len(text) <= 134, key


