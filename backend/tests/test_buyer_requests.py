"""The wanted board: buyers post what they need, cooperatives see it beside their own stock."""
from datetime import date, timedelta

from tests.conftest import ADMIN, BOR, BUYER, JUBA, auth


def body(**over):
    return {"crop_code": "SORGHUM", "county_name": "Juba", "volume_kg": 2000, "max_price_ssp_per_kg": 900,
            "needed_by": (date.today() + timedelta(days=14)).isoformat(), "note": "Delivery to Konyokonyo market", **over}


def post(client, who=BUYER, **over):
    return client.post("/api/v1/buyer-requests", json=body(**over), headers=auth(client, who))


def test_a_buyer_can_post_a_request(client):
    r = post(client)
    assert r.status_code == 201
    d = r.json()
    assert d["status"] == "OPEN" and d["crop_code"] == "SORGHUM" and d["county_name"] == "Juba" and d["volume_kg"] == 2000


def test_a_buyer_sees_only_their_own_and_no_buyer_fields(client):
    post(client)
    rows = client.get("/api/v1/buyer-requests", headers=auth(client, BUYER)).json()
    assert len(rows) == 1 and "buyer_email" not in rows[0] and "buyer_name" not in rows[0]


def test_operators_see_open_requests_with_the_buyer_and_their_matching_stock(client):
    post(client)
    rows = client.get("/api/v1/buyer-requests", headers=auth(client, JUBA)).json()
    assert len(rows) == 1 and rows[0]["buyer_email"] == BUYER and "my_matching_volume_kg" in rows[0]
    avail = sum(l["volume_kg"] for l in client.get("/api/v1/listings", headers=auth(client, JUBA)).json()
                if l["status"] == "AVAILABLE" and l["crop_code"] == "SORGHUM" and l["county_name"] == "Juba")
    assert rows[0]["my_matching_volume_kg"] == avail
    bor = client.get("/api/v1/buyer-requests", headers=auth(client, BOR)).json()[0]
    assert bor["my_matching_volume_kg"] == 0  # a Bor cooperative has no stock in Juba


def test_a_request_for_any_county_matches_stock_anywhere(client):
    post(client, county_name=None)
    row = client.get("/api/v1/buyer-requests", headers=auth(client, JUBA)).json()[0]
    assert row["county_name"] is None


def test_closed_requests_leave_the_board_but_stay_with_the_buyer(client):
    rid = post(client).json()["request_id"]
    r = client.patch(f"/api/v1/buyer-requests/{rid}", json={"status": "CLOSED"}, headers=auth(client, BUYER))
    assert r.status_code == 200 and r.json()["status"] == "CLOSED"
    assert client.get("/api/v1/buyer-requests", headers=auth(client, JUBA)).json() == []
    assert client.get("/api/v1/buyer-requests", headers=auth(client, BUYER)).json()[0]["status"] == "CLOSED"


def test_only_buyers_can_post_or_change_requests(client):
    assert post(client, JUBA).status_code == 403
    assert post(client, ADMIN).status_code == 403
    rid = post(client).json()["request_id"]
    assert client.patch(f"/api/v1/buyer-requests/{rid}", json={"status": "CLOSED"}, headers=auth(client, JUBA)).status_code == 403
    assert client.get("/api/v1/buyer-requests").status_code == 401


def test_a_buyer_cannot_touch_another_buyers_request(client, conn):
    rid = post(client).json()["request_id"]
    conn.execute("UPDATE buyer_requests SET buyer_user_id = (SELECT user_id FROM users WHERE role = 'ADMIN') WHERE request_id = ?", (rid,))
    conn.commit()
    assert client.patch(f"/api/v1/buyer-requests/{rid}", json={"status": "CLOSED"}, headers=auth(client, BUYER)).status_code == 404


def test_bad_input_is_refused_with_a_message_for_each_field(client):
    cases = [({"crop_code": "MAIZE"}, "crop_code"), ({"county_name": "Atlantis"}, "county_name"), ({"volume_kg": 0}, "volume_kg"),
             ({"volume_kg": 2_000_000}, "volume_kg"), ({"max_price_ssp_per_kg": -5}, "max_price_ssp_per_kg"),
             ({"needed_by": (date.today() - timedelta(days=1)).isoformat()}, "needed_by"),
             ({"needed_by": (date.today() + timedelta(days=400)).isoformat()}, "needed_by"), ({"note": "x" * 201}, "note")]
    for over, field in cases:
        r = post(client, **over)
        assert r.status_code == 422 and field in r.json()["fields"], (over, r.text)
    extra = client.post("/api/v1/buyer-requests", json={**body(), "buyer_user_id": 1}, headers=auth(client, BUYER))
    assert extra.status_code == 422


def test_a_buyer_may_have_five_open_requests_at_a_time(client):
    for _ in range(5):
        assert post(client).status_code == 201
    over = post(client)
    assert over.status_code == 409
    rid = client.get("/api/v1/buyer-requests", headers=auth(client, BUYER)).json()[0]["request_id"]
    client.patch(f"/api/v1/buyer-requests/{rid}", json={"status": "CLOSED"}, headers=auth(client, BUYER))
    assert post(client).status_code == 201
