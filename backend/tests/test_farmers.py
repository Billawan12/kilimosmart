import pytest

from tests.conftest import ADMIN, BOR, BUYER, JUBA, auth

GOOD = {"full_name": "Akuol Deng", "phone_number": "+211911111111"}


def test_operator_sees_only_their_own_cooperative(client):
    rows = client.get("/api/v1/farmers", headers=auth(client, JUBA)).json()
    assert len(rows) == 10 and {r["cooperative_id"] for r in rows} == {1} and {r["county_name"] for r in rows} == {"Juba"}


def test_admin_sees_everyone_and_can_filter_by_cooperative(client):
    h = auth(client, ADMIN)
    assert len(client.get("/api/v1/farmers", headers=h).json()) == 20
    assert len(client.get("/api/v1/farmers?cooperative_id=2", headers=h).json()) == 10


def test_an_operator_cannot_widen_the_filter_to_another_cooperative(client):
    rows = client.get("/api/v1/farmers?cooperative_id=2", headers=auth(client, JUBA)).json()
    assert {r["cooperative_id"] for r in rows} == {1}


def test_buyers_and_anonymous_visitors_are_blocked(client):
    assert client.get("/api/v1/farmers", headers=auth(client, BUYER)).status_code == 403
    assert client.get("/api/v1/farmers").status_code == 401
    assert client.post("/api/v1/farmers", json=GOOD).status_code == 401


def test_search_by_name_and_phone(client):
    h = auth(client, JUBA)
    assert [r["full_name"] for r in client.get("/api/v1/farmers?search=achol", headers=h).json()] == ["Achol Akol"]
    assert len(client.get("/api/v1/farmers?search=%2B211900000001", headers=h).json()) == 1


def test_search_treats_wildcards_literally_and_resists_injection(client, conn):
    h = auth(client, JUBA)
    assert client.get("/api/v1/farmers?search=%25", headers=h).json() == []
    assert client.get("/api/v1/farmers?search=_", headers=h).json() == []
    assert client.get("/api/v1/farmers", params={"search": "'; DROP TABLE farmers; --"}, headers=h).status_code == 200
    assert conn.execute("SELECT COUNT(*) FROM farmers").fetchone()[0] == 20


def test_create_a_farmer(client):
    h = auth(client, JUBA)
    r = client.post("/api/v1/farmers", json={"full_name": "  Akuol Deng  ", "phone_number": "+211911111111", "preferred_language": "jba"}, headers=h)
    assert r.status_code == 201
    body = r.json()
    assert body["full_name"] == "Akuol Deng" and body["cooperative_id"] == 1 and body["county_name"] == "Juba" and body["node_count"] == 0
    assert body["preferred_language"] == "jba"
    assert len(client.get("/api/v1/farmers", headers=h).json()) == 11


@pytest.mark.parametrize("body, field", [
    ({"full_name": "A", "phone_number": "+211911111111"}, "full_name"),
    ({"full_name": "x" * 101, "phone_number": "+211911111111"}, "full_name"),
    ({"full_name": "   ", "phone_number": "+211911111111"}, "full_name"),
    ({"phone_number": "+211911111111"}, "full_name"),
    ({"full_name": "Akuol Deng"}, "phone_number"),
    ({"full_name": "Akuol Deng", "phone_number": "0911111111"}, "phone_number"),
    ({"full_name": "Akuol Deng", "phone_number": "+211 91111111"}, "phone_number"),
    ({"full_name": "Akuol Deng", "phone_number": "+21191111111"}, "phone_number"),
    ({"full_name": "Akuol Deng", "phone_number": "+2119111111111"}, "phone_number"),
    ({"full_name": "Akuol Deng", "phone_number": "+254712345678"}, "phone_number"),
    ({"full_name": "Akuol Deng", "phone_number": "211911111111"}, "phone_number"),
    ({"full_name": "Akuol Deng", "phone_number": ""}, "phone_number"),
    ({"full_name": "Akuol Deng", "phone_number": "+211911111111", "preferred_language": "fr"}, "preferred_language"),
    ({"full_name": "Akuol Deng", "phone_number": "+211911111111", "role": "ADMIN"}, "role"),
])
def test_create_validation_names_the_field_at_fault(client, conn, body, field):
    r = client.post("/api/v1/farmers", json=body, headers=auth(client, JUBA))
    assert r.status_code == 422 and field in r.json()["fields"]
    assert conn.execute("SELECT COUNT(*) FROM farmers").fetchone()[0] == 20


def test_duplicate_phone_is_refused(client):
    r = client.post("/api/v1/farmers", json={"full_name": "Someone Else", "phone_number": "+211900000001"}, headers=auth(client, JUBA))
    assert r.status_code == 409 and "already registered" in r.json()["detail"]


def test_an_operator_cannot_create_for_another_cooperative(client):
    h = auth(client, JUBA)
    assert client.post("/api/v1/farmers", json={**GOOD, "cooperative_id": 2}, headers=h).status_code == 403
    assert client.post("/api/v1/farmers", json={**GOOD, "cooperative_id": 1}, headers=h).status_code == 201


def test_admin_must_choose_an_existing_cooperative(client):
    h = auth(client, ADMIN)
    assert "cooperative_id" in client.post("/api/v1/farmers", json=GOOD, headers=h).json()["fields"]
    assert "cooperative_id" in client.post("/api/v1/farmers", json={**GOOD, "cooperative_id": 999}, headers=h).json()["fields"]
    r = client.post("/api/v1/farmers", json={**GOOD, "cooperative_id": 2}, headers=h)
    assert r.status_code == 201 and r.json()["cooperative_id"] == 2


def test_update_a_farmer(client):
    h = auth(client, JUBA)
    r = client.patch("/api/v1/farmers/3", json={"full_name": "Nyibol Chol Mayen", "phone_number": "+211922222222"}, headers=h)
    assert r.status_code == 200 and r.json()["full_name"] == "Nyibol Chol Mayen" and r.json()["phone_number"] == "+211922222222"
    assert client.patch("/api/v1/farmers/3", json={"preferred_language": "jba"}, headers=h).json()["preferred_language"] == "jba"


@pytest.mark.parametrize("body", [{}, {"phone_number": "12345"}, {"full_name": "A"}, {"preferred_language": "xx"}, {"cooperative_id": 2}])
def test_update_validation(client, body):
    assert client.patch("/api/v1/farmers/3", json=body, headers=auth(client, JUBA)).status_code == 422


def test_update_cannot_steal_another_farmers_phone(client):
    assert client.patch("/api/v1/farmers/3", json={"phone_number": "+211900000001"}, headers=auth(client, JUBA)).status_code == 409


def test_cannot_update_or_delete_another_cooperatives_farmer(client):
    h = auth(client, JUBA)  # farmer 11 belongs to Bor
    assert client.patch("/api/v1/farmers/11", json={"full_name": "Hijacked"}, headers=h).status_code == 404
    assert client.delete("/api/v1/farmers/11", headers=h).status_code == 404
    assert client.patch("/api/v1/farmers/999", json={"full_name": "Nobody"}, headers=h).status_code == 404


def test_delete_a_farmer_with_no_records(client):
    h = auth(client, JUBA)
    new_id = client.post("/api/v1/farmers", json=GOOD, headers=h).json()["farmer_id"]
    assert client.delete(f"/api/v1/farmers/{new_id}", headers=h).status_code == 204
    assert all(r["farmer_id"] != new_id for r in client.get("/api/v1/farmers", headers=h).json())


def test_delete_is_blocked_while_the_farmer_has_a_node(client):
    r = client.delete("/api/v1/farmers/1", headers=auth(client, JUBA))
    assert r.status_code == 409 and "field nodes" in r.json()["detail"]


def test_delete_is_blocked_while_the_farmer_has_a_listing(client):
    h = auth(client, JUBA)
    new_id = client.post("/api/v1/farmers", json=GOOD, headers=h).json()["farmer_id"]
    client.post("/api/v1/listings", json={"crop_code": "SORGHUM", "volume_kg": 100, "asking_price_ssp_per_kg": 800, "farmer_id": new_id}, headers=h)
    assert "listings" in client.delete(f"/api/v1/farmers/{new_id}", headers=h).json()["detail"]
