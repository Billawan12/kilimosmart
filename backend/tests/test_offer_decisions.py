"""A cooperative accepts or declines a buyer's offer; the buyer is told by email."""
from tests.conftest import BOR, BUYER, JUBA, auth
from tests.test_inquiries import ask, available


def email_log(conn_path_env=None):
    import os
    p = os.environ["EMAIL_LOG_PATH"]
    return open(p).read() if os.path.exists(p) else ""


def make(client):
    l = available(client, "Juba")
    iid = ask(client, l["listing_id"], volume_kg=100).json()["inquiry_id"]
    return l, iid


def test_accepting_reserves_the_listing_marks_it_handled_and_emails_the_buyer(client, conn):
    l, iid = make(client)
    r = client.post(f"/api/v1/inquiries/{iid}/accept", json={"reason": "Collect on Friday."}, headers=auth(client, JUBA))
    assert r.status_code == 200 and r.json()["decision"] == "ACCEPTED" and r.json()["status"] == "HANDLED"
    assert conn.execute("SELECT status FROM market_listings WHERE listing_id = ?", (l["listing_id"],)).fetchone()[0] == "RESERVED"
    log = email_log()
    assert "Your offer was accepted" in log and "Collect on Friday." in log and BUYER in log


def test_the_buyer_sees_the_decision_but_nothing_about_anyone_else(client, conn):
    l, iid = make(client)
    client.post(f"/api/v1/inquiries/{iid}/decline", json={"reason": "Already sold to a trader."}, headers=auth(client, JUBA))
    rows = client.get("/api/v1/inquiries", headers=auth(client, BUYER)).json()
    assert rows[0]["decision"] == "DECLINED" and rows[0]["decision_reason"] == "Already sold to a trader."
    assert "buyer_email" not in rows[0]
    assert "Your offer was declined" in email_log()
    assert conn.execute("SELECT status FROM market_listings WHERE listing_id = ?", (l["listing_id"],)).fetchone()[0] == "AVAILABLE"


def test_an_offer_can_only_be_answered_once(client, conn):
    _, iid = make(client)
    assert client.post(f"/api/v1/inquiries/{iid}/decline", json={}, headers=auth(client, JUBA)).status_code == 200
    assert client.post(f"/api/v1/inquiries/{iid}/accept", json={}, headers=auth(client, JUBA)).status_code == 409


def test_another_cooperative_and_buyers_cannot_decide(client, conn):
    _, iid = make(client)
    assert client.post(f"/api/v1/inquiries/{iid}/accept", json={}, headers=auth(client, BOR)).status_code == 404
    assert client.post(f"/api/v1/inquiries/{iid}/accept", json={}, headers=auth(client, BUYER)).status_code == 403


def test_a_listing_that_is_no_longer_available_cannot_be_accepted(client, conn):
    l, iid = make(client)
    conn.execute("UPDATE market_listings SET status = 'WITHDRAWN' WHERE listing_id = ?", (l["listing_id"],))
    conn.commit()
    assert client.post(f"/api/v1/inquiries/{iid}/accept", json={}, headers=auth(client, JUBA)).status_code == 409
