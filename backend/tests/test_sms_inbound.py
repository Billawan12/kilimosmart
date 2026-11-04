"""A farmer's text arrives from the gateway and becomes a question for the cooperative."""
import pytest

from tests.conftest import JUBA, BOR, auth

SECRET = "gateway-secret-for-tests-0123456789"
H = {"X-Gateway-Secret": SECRET}


@pytest.fixture(autouse=True)
def secret(monkeypatch):
    monkeypatch.setenv("SMS_INBOUND_SECRET", SECRET)


def juba_farmer(conn):
    return conn.execute("SELECT f.farmer_id, f.phone_number FROM farmers f JOIN cooperatives c ON c.cooperative_id = f.cooperative_id "
                        "JOIN users u ON u.cooperative_id = c.cooperative_id WHERE u.email = ? LIMIT 1", (JUBA,)).fetchone()


def post(client, phone, text, headers=H, as_form=False):
    body = {"from": phone, "text": text}
    return client.post("/api/v1/sms/inbound", **({"data": body} if as_form else {"json": body}), headers=headers)


def questions(client, who=JUBA):
    return client.get("/api/v1/questions", headers=auth(client, who)).json()


def test_a_text_from_a_known_farmer_becomes_an_open_question(client, conn):
    f = juba_farmer(conn)
    r = post(client, f["phone_number"], "When should I plant groundnut?")
    assert r.status_code == 200 and r.json() == {"status": "received"}
    row = conn.execute("SELECT * FROM farmer_questions").fetchone()
    assert row["farmer_id"] == f["farmer_id"] and row["status"] == "OPEN" and row["question"] == "When should I plant groundnut?"


def test_the_gateway_form_format_works_too(client, conn):
    f = juba_farmer(conn)
    assert post(client, f["phone_number"], "Rain has not come", as_form=True).status_code == 200
    assert conn.execute("SELECT COUNT(*) FROM farmer_questions").fetchone()[0] == 1


def test_it_appears_only_in_that_cooperatives_inbox(client, conn):
    f = juba_farmer(conn)
    post(client, f["phone_number"], "Is the market open on Friday?")
    assert len(questions(client, JUBA)) == 1 and questions(client, BOR) == []


def test_without_the_secret_nothing_is_accepted(client, conn):
    f = juba_farmer(conn)
    assert post(client, f["phone_number"], "hello", headers={}).status_code == 401
    assert post(client, f["phone_number"], "hello", headers={"X-Gateway-Secret": "wrong"}).status_code == 401
    assert conn.execute("SELECT COUNT(*) FROM farmer_questions").fetchone()[0] == 0


def test_the_endpoint_does_not_exist_when_no_secret_is_set(client, conn, monkeypatch):
    monkeypatch.setenv("SMS_INBOUND_SECRET", "")
    assert post(client, "+211900000001", "hi").status_code == 404


def test_an_unknown_number_is_ignored_and_looks_the_same(client, conn):
    f = juba_farmer(conn)
    known = post(client, f["phone_number"], "Hello there")
    unknown = post(client, "+211999999999", "Hello there")
    assert known.json() == unknown.json()
    assert conn.execute("SELECT COUNT(*) FROM farmer_questions").fetchone()[0] == 1


def test_a_gateway_retry_does_not_make_two_questions(client, conn):
    f = juba_farmer(conn)
    post(client, f["phone_number"], "Where do I sell?")
    post(client, f["phone_number"], "Where do I sell?")
    assert conn.execute("SELECT COUNT(*) FROM farmer_questions").fetchone()[0] == 1


@pytest.mark.parametrize("phone,text", [("12345", "hi"), ("+211900000001", ""), ("+211900000001", "   "), ("", "hi")])
def test_bad_messages_are_refused(client, phone, text):
    assert post(client, phone, text).status_code == 422


def test_long_text_is_cut_to_the_question_limit(client, conn):
    f = juba_farmer(conn)
    post(client, f["phone_number"], "a" * 900)
    assert len(conn.execute("SELECT question FROM farmer_questions").fetchone()[0]) == 500
