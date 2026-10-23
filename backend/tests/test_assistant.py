"""The assistant answers from the database and never gives farming advice."""
from tests.conftest import ADMIN, BUYER, JUBA, auth


def ask(client, msg, who=JUBA):
    return client.post("/api/v1/assistant", json={"message": msg}, headers=auth(client, who))


def test_it_needs_a_signed_in_user_and_a_real_message(client):
    assert client.post("/api/v1/assistant", json={"message": "hi"}).status_code == 401
    assert ask(client, "   ").status_code == 422
    assert ask(client, "x" * 301).status_code == 422


def test_help_says_what_it_can_and_cannot_do(client):
    r = ask(client, "What can you do?").json()
    assert "do not give farming advice" in r["reply"] and r["suggestions"]


def test_farming_questions_are_sent_to_the_inbox_not_answered(client):
    r = ask(client, "When should I plant sorghum?").json()
    assert "can't give farming advice" in r["reply"]
    assert r["links"][0]["href"] == "/app/questions"


def test_it_reports_what_needs_attention_from_real_counts(client):
    fid = client.get("/api/v1/farmers", headers=auth(client, JUBA)).json()[0]["farmer_id"]
    client.post("/api/v1/questions", json={"farmer_id": fid, "question": "Leaves are yellow"}, headers=auth(client, JUBA))
    r = ask(client, "What needs attention today?").json()
    assert "waiting for an answer" in r["reply"]
    assert "1 farmer question is" in ask(client, "any questions in the inbox?").json()["reply"]


def test_stock_answers_come_from_listings_and_respect_scope(client):
    r = ask(client, "how much sorghum is available?").json()
    assert "kg" in r["reply"] or "No sorghum" in r["reply"]
    assert ask(client, "stock", ADMIN).status_code == 200


def test_buyers_only_get_market_answers(client):
    assert ask(client, "what is the groundnut price?", BUYER).status_code == 200
    r = ask(client, "which fields are driest?", BUYER).json()
    assert "only help buyers" in r["reply"]


def test_unknown_questions_get_an_honest_fallback(client):
    assert "didn't understand" in ask(client, "blah blah").json()["reply"]


def test_greetings_are_not_confused_with_words_containing_hi(client):
    assert "answer from this system" not in ask(client, "which fields are driest?").json()["reply"]
    assert "answer from this system" in ask(client, "hello").json()["reply"]
