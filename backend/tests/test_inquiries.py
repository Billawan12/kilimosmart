"""Buyer inquiries: a buyer asks a cooperative about a listing; the cooperative answers by email."""
from tests.conftest import ADMIN, BOR, BUYER, JUBA, auth


def listings(client, who=BUYER):
    return client.get("/api/v1/listings", headers=auth(client, who)).json()


def available(client, county):
    return next(l for l in listings(client) if l["county_name"] == county and l["status"] == "AVAILABLE")


def ask(client, listing_id, message="Can you hold this for a week?", who=BUYER, **extra):
    return client.post(f"/api/v1/listings/{listing_id}/inquiries", json={"message": message, **extra}, headers=auth(client, who))


def test_a_buyer_can_ask_about_an_available_listing(client):
    l = available(client, "Juba")
    r = ask(client, l["listing_id"], volume_kg=500)
    assert r.status_code == 201
    b = r.json()
    assert b["status"] == "NEW" and b["volume_kg"] == 500 and b["cooperative_name"] == l["cooperative_name"]


def test_a_buyer_sees_only_their_own_inquiries_and_no_buyer_or_farmer_fields(client):
    ask(client, available(client, "Juba")["listing_id"])
    rows = client.get("/api/v1/inquiries", headers=auth(client, BUYER)).json()
    assert len(rows) == 1
    assert "buyer_email" not in rows[0] and "buyer_name" not in rows[0] and "cooperative_id" not in rows[0]
    text = str(rows).lower()
    assert "phone" not in text and "+211" not in text and not any(k.startswith("farmer") for k in rows[0])


def test_the_cooperative_sees_who_asked_so_it_can_reply(client):
    ask(client, available(client, "Juba")["listing_id"])
    rows = client.get("/api/v1/inquiries", headers=auth(client, JUBA)).json()
    assert len(rows) == 1 and rows[0]["buyer_email"] == BUYER and rows[0]["buyer_name"]


def test_each_cooperative_sees_only_its_own_inquiries(client):
    ask(client, available(client, "Juba")["listing_id"])
    ask(client, available(client, "Bor")["listing_id"])
    assert len(client.get("/api/v1/inquiries", headers=auth(client, JUBA)).json()) == 1
    assert len(client.get("/api/v1/inquiries", headers=auth(client, BOR)).json()) == 1
    assert len(client.get("/api/v1/inquiries", headers=auth(client, ADMIN)).json()) == 2


def test_staff_can_mark_an_inquiry_handled_and_reopen_it(client):
    iid = ask(client, available(client, "Juba")["listing_id"]).json()["inquiry_id"]
    r = client.patch(f"/api/v1/inquiries/{iid}", json={"status": "HANDLED"}, headers=auth(client, JUBA))
    assert r.status_code == 200 and r.json()["status"] == "HANDLED"
    assert client.get("/api/v1/inquiries", headers=auth(client, BUYER)).json()[0]["status"] == "HANDLED"
    assert client.patch(f"/api/v1/inquiries/{iid}", json={"status": "NEW"}, headers=auth(client, JUBA)).json()["status"] == "NEW"


def test_another_cooperative_cannot_touch_the_inquiry(client):
    iid = ask(client, available(client, "Juba")["listing_id"]).json()["inquiry_id"]
    assert client.patch(f"/api/v1/inquiries/{iid}", json={"status": "HANDLED"}, headers=auth(client, BOR)).status_code == 404
    assert client.patch(f"/api/v1/inquiries/{iid}", json={"status": "HANDLED"}, headers=auth(client, BUYER)).status_code == 403
    assert client.patch(f"/api/v1/inquiries/{iid}", json={"status": "DONE"}, headers=auth(client, JUBA)).status_code == 422


def test_only_buyers_can_ask(client):
    lid = available(client, "Juba")["listing_id"]
    assert ask(client, lid, who=JUBA).status_code == 403
    assert ask(client, lid, who=ADMIN).status_code == 403
    assert client.post(f"/api/v1/listings/{lid}/inquiries", json={"message": "hi"}).status_code == 401


def test_the_message_and_volume_are_checked(client):
    lid, vol = (lambda l: (l["listing_id"], l["volume_kg"]))(available(client, "Juba"))
    assert ask(client, lid, message="   ").status_code == 422
    assert ask(client, lid, message="x" * 501).status_code == 422
    assert ask(client, lid, volume_kg=0).status_code == 422
    r = ask(client, lid, volume_kg=vol + 1)
    assert r.status_code == 422 and "volume_kg" in r.json()["fields"]
    assert ask(client, lid, message="Hello", extra_field=1).status_code == 422
    assert ask(client, lid, volume_kg=vol).status_code == 201


def test_reserved_withdrawn_and_unknown_listings_cannot_be_asked_about(client, conn):
    reserved = next(l for l in listings(client) if l["status"] == "RESERVED")
    r = ask(client, reserved["listing_id"])
    assert r.status_code == 409 and "reserved" in r.json()["detail"]
    lid = available(client, "Juba")["listing_id"]
    conn.execute("UPDATE market_listings SET status = 'WITHDRAWN' WHERE listing_id = ?", (lid,)); conn.commit()
    assert ask(client, lid).status_code == 404
    assert ask(client, 99999).status_code == 404


def test_a_buyer_cannot_flood_one_listing(client):
    lid = available(client, "Juba")["listing_id"]
    assert [ask(client, lid).status_code for _ in range(3)] == [201, 201, 201]
    r = ask(client, lid)
    assert r.status_code == 409 and "waiting" in r.json()["detail"]
    ask_other = ask(client, available(client, "Bor")["listing_id"])
    assert ask_other.status_code == 201


def test_a_listing_with_inquiries_cannot_be_deleted_but_can_be_withdrawn(client):
    l = available(client, "Juba")
    ask(client, l["listing_id"])
    h = auth(client, JUBA)
    r = client.delete(f"/api/v1/listings/{l['listing_id']}", headers=h)
    assert r.status_code == 409 and "Withdraw" in r.json()["detail"]
    assert client.patch(f"/api/v1/listings/{l['listing_id']}", json={"status": "WITHDRAWN"}, headers=h).status_code == 200


def test_inquiries_are_written_to_the_audit_trail(client):
    iid = ask(client, available(client, "Juba")["listing_id"]).json()["inquiry_id"]
    client.patch(f"/api/v1/inquiries/{iid}", json={"status": "HANDLED"}, headers=auth(client, JUBA))
    actions = [r["action"] for r in client.get("/api/v1/admin/audit", headers=auth(client, ADMIN)).json()]
    assert "inquiry_sent" in actions and "inquiry_handled" in actions
