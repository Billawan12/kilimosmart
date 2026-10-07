import json

import pytest

from tests.conftest import ADMIN, BOR, BUYER, JUBA, auth

GOOD = {"crop_code": "SORGHUM", "volume_kg": 1000, "asking_price_ssp_per_kg": 950}
BUYER_KEYS = {"listing_id", "cooperative_name", "county_name", "state_name", "crop_code", "crop_name", "volume_kg", "asking_price_ssp_per_kg", "status", "created_at"}


def test_buyers_see_available_and_reserved_but_never_sold_or_withdrawn(client):
    rows = client.get("/api/v1/listings", headers=auth(client, BUYER)).json()
    assert len(rows) == 4 and {r["status"] for r in rows} == {"AVAILABLE", "RESERVED"}


def test_buyer_listings_expose_no_farmer_or_phone_data(client):
    r = client.get("/api/v1/listings", headers=auth(client, BUYER))
    assert all(set(row) == BUYER_KEYS for row in r.json())
    text = r.text.lower()
    assert "phone" not in text and "farmer_" not in text and "+211" not in text
    summary = client.get("/api/v1/listings/summary", headers=auth(client, BUYER))
    assert all(set(row) == {"county_name", "crop_code", "crop_name", "total_volume_kg", "listing_count", "average_price_ssp_per_kg"} for row in summary.json())
    assert "phone" not in summary.text.lower() and "+211" not in summary.text


def test_buyer_filters_combine_with_the_buyer_visibility_rule(client):
    h = auth(client, BUYER)
    assert len(client.get("/api/v1/listings?county_name=Bor", headers=h).json()) == 2
    assert len(client.get("/api/v1/listings?crop_code=SORGHUM", headers=h).json()) == 2
    assert client.get("/api/v1/listings?status=SOLD", headers=h).json() == []
    assert client.get("/api/v1/listings?crop_code=sorghum", headers=h).status_code == 422
    assert client.get("/api/v1/listings?status=BOGUS", headers=h).status_code == 422


def test_summary_totals_only_available_volume_by_county_and_crop(client):
    rows = client.get("/api/v1/listings/summary", headers=auth(client, BUYER)).json()
    got = {(r["county_name"], r["crop_code"]): (r["total_volume_kg"], r["listing_count"]) for r in rows}
    assert got == {("Bor", "SORGHUM"): (5600, 1), ("Juba", "GROUNDNUT"): (1300, 1), ("Juba", "SORGHUM"): (4200, 1)}


def test_summary_uses_a_volume_weighted_average_price(client):
    client.post("/api/v1/listings", json=GOOD, headers=auth(client, JUBA))
    row = next(r for r in client.get("/api/v1/listings/summary?county_name=Juba&crop_code=SORGHUM", headers=auth(client, BUYER)).json())
    assert row["total_volume_kg"] == 5200
    assert row["average_price_ssp_per_kg"] == pytest.approx((4200 * 850 + 1000 * 950) / 5200)


def test_staff_see_their_cooperatives_listings_with_farmer_fields(client):
    juba = client.get("/api/v1/listings", headers=auth(client, JUBA)).json()
    assert len(juba) == 2 and {r["cooperative_name"] for r in juba} == {juba[0]["cooperative_name"]}
    assert "farmer_name" in juba[0]
    assert len(client.get("/api/v1/listings", headers=auth(client, BOR)).json()) == 3
    assert len(client.get("/api/v1/listings", headers=auth(client, ADMIN)).json()) == 5


def test_create_a_listing(client):
    h = auth(client, JUBA)
    r = client.post("/api/v1/listings", json={**GOOD, "farmer_id": 3}, headers=h)
    assert r.status_code == 201
    b = r.json()
    assert b["status"] == "AVAILABLE" and b["farmer_name"] == "Nyibol Chol" and b["county_name"] == "Juba" and b["volume_kg"] == 1000
    assert client.post("/api/v1/listings", json=GOOD, headers=h).json()["farmer_id"] is None


@pytest.mark.parametrize("over, field", [
    ({"volume_kg": 0}, "volume_kg"), ({"volume_kg": -5}, "volume_kg"), ({"volume_kg": 1_000_001}, "volume_kg"), ({"volume_kg": "lots"}, "volume_kg"),
    ({"asking_price_ssp_per_kg": -1}, "asking_price_ssp_per_kg"), ({"asking_price_ssp_per_kg": 10_000_001}, "asking_price_ssp_per_kg"),
    ({"crop_code": "MAIZE"}, "crop_code"), ({"crop_code": "sorghum"}, "crop_code"),
    ({"farmer_id": 11}, "farmer_id"), ({"farmer_id": 9999}, "farmer_id"),
    ({"status": "SOLD"}, "status"), ({"cooperative_id": 2}, None),
])
def test_create_validation(client, conn, over, field):
    r = client.post("/api/v1/listings", json={**GOOD, **over}, headers=auth(client, JUBA))
    assert r.status_code in (403, 422)
    if field:
        assert field in r.json()["fields"]
    assert conn.execute("SELECT COUNT(*) FROM market_listings").fetchone()[0] == 5


def test_missing_required_fields(client):
    r = client.post("/api/v1/listings", json={"crop_code": "SORGHUM"}, headers=auth(client, JUBA))
    assert r.status_code == 422 and {"volume_kg", "asking_price_ssp_per_kg"} <= set(r.json()["fields"])


def test_buyers_cannot_create_change_or_delete(client):
    h = auth(client, BUYER)
    assert client.post("/api/v1/listings", json=GOOD, headers=h).status_code == 403
    assert client.patch("/api/v1/listings/1", json={"status": "SOLD"}, headers=h).status_code == 403
    assert client.delete("/api/v1/listings/1", headers=h).status_code == 403


def test_update_status_volume_and_price(client):
    h = auth(client, JUBA)  # listing 1 is Juba sorghum
    assert client.patch("/api/v1/listings/1", json={"status": "RESERVED"}, headers=h).json()["status"] == "RESERVED"
    r = client.patch("/api/v1/listings/1", json={"volume_kg": 3900, "asking_price_ssp_per_kg": 900}, headers=h).json()
    assert r["volume_kg"] == 3900 and r["asking_price_ssp_per_kg"] == 900


@pytest.mark.parametrize("body", [{}, {"status": "BOGUS"}, {"volume_kg": 0}, {"asking_price_ssp_per_kg": -3}, {"crop_code": "GROUNDNUT"}])
def test_update_validation(client, body):
    assert client.patch("/api/v1/listings/1", json=body, headers=auth(client, JUBA)).status_code == 422


def test_a_sold_listing_is_frozen(client):
    r = client.patch("/api/v1/listings/5", json={"volume_kg": 1}, headers=auth(client, BOR))  # listing 5 is Bor, SOLD
    assert r.status_code == 409 and "sold" in r.json()["detail"].lower()


def test_other_cooperatives_listings_are_invisible_to_edit(client):
    h = auth(client, JUBA)  # listing 3 belongs to Bor
    assert client.patch("/api/v1/listings/3", json={"status": "SOLD"}, headers=h).status_code == 404
    assert client.delete("/api/v1/listings/3", headers=h).status_code == 404
    assert client.patch("/api/v1/listings/999", json={"status": "SOLD"}, headers=h).status_code == 404


def test_delete_rules(client):
    h = auth(client, JUBA)
    new_id = client.post("/api/v1/listings", json=GOOD, headers=h).json()["listing_id"]
    assert client.delete(f"/api/v1/listings/{new_id}", headers=h).status_code == 204
    client.patch("/api/v1/listings/1", json={"status": "RESERVED"}, headers=h)
    assert client.delete("/api/v1/listings/1", headers=h).status_code == 409
    client.patch("/api/v1/listings/1", json={"status": "WITHDRAWN"}, headers=h)
    assert client.delete("/api/v1/listings/1", headers=h).status_code == 204
    assert client.delete("/api/v1/listings/5", headers=auth(client, BOR)).status_code == 409  # sold stays on record
