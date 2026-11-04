"""Saved alerts: a buyer hears by email when matching stock is listed."""
import os

from tests.conftest import BUYER, JUBA, auth


def log():
    p = os.environ["EMAIL_LOG_PATH"]
    return open(p).read() if os.path.exists(p) else ""


def save(client, **over):
    body = {"crop_code": "SORGHUM", "county_name": "Juba", "min_volume_kg": 500, **over}
    return client.post("/api/v1/watches", json=body, headers=auth(client, BUYER))


def post_listing(client, volume=800, crop="SORGHUM"):
    return client.post("/api/v1/listings", json={"crop_code": crop, "volume_kg": volume, "asking_price_ssp_per_kg": 900}, headers=auth(client, JUBA))


def test_a_matching_listing_emails_the_buyer(client):
    assert save(client).status_code == 201
    assert post_listing(client).status_code == 201
    text = log()
    assert BUYER in text and "New Sorghum listed in Juba" in text
    assert "phone" not in text.lower() and "+211" not in text


def test_non_matching_listings_send_nothing(client):
    save(client)
    post_listing(client, volume=100)                 # too small
    post_listing(client, crop="GROUNDNUT")           # wrong crop
    assert "listed in" not in log()


def test_at_most_one_email_a_day_per_alert(client):
    save(client)
    post_listing(client)
    post_listing(client)
    assert log().count("New Sorghum listed") == 1


def test_a_buyer_manages_only_their_own_alerts(client):
    wid = save(client).json()["watch_id"]
    assert [w["watch_id"] for w in client.get("/api/v1/watches", headers=auth(client, BUYER)).json()] == [wid]
    assert client.get("/api/v1/watches", headers=auth(client, JUBA)).status_code == 403
    assert client.delete(f"/api/v1/watches/{wid}", headers=auth(client, BUYER)).status_code == 204
    assert client.delete(f"/api/v1/watches/{wid}", headers=auth(client, BUYER)).status_code == 404


def test_validation_and_limit(client):
    assert save(client, crop_code="NOPE_CROP").status_code == 422
    assert save(client, county_name="Atlantis").status_code == 422
    assert save(client, min_volume_kg=0).status_code == 422
    for _ in range(5):
        assert save(client).status_code == 201
    assert save(client).status_code == 409


def test_any_county_alert_matches_every_county(client):
    save(client, county_name=None)
    post_listing(client)
    assert "New Sorghum listed" in log()
