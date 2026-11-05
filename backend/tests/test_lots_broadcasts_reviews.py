"""Lots and reservations, buyer-demand and weekly price texts, and the reviewer pack."""
from datetime import date, timedelta

import pytest

from app.routers.reviews import SUS, TASKS, sus_score
from tests.conftest import ADMIN, BOR, BUYER, JUBA, auth


def add_listing(client, who=JUBA, crop="SORGHUM", kg=1000, price=800):
    r = client.post("/api/v1/listings", json={"crop_code": crop, "volume_kg": kg, "asking_price_ssp_per_kg": price}, headers=auth(client, who))
    assert r.status_code == 201, r.text
    return r.json()["listing_id"]


def seeded_sorghum(conn, email=JUBA):
    return conn.execute("SELECT listing_id FROM market_listings l JOIN users u ON u.cooperative_id = l.cooperative_id JOIN crops c ON c.crop_id = l.crop_id "
                        "WHERE u.email = ? AND c.crop_code = 'SORGHUM' AND l.status = 'AVAILABLE'", (email,)).fetchone()[0]


@pytest.fixture()
def lot(client, conn):
    a, b = seeded_sorghum(conn), add_listing(client, kg=1800, price=900)   # 4200 kg at 850 and 1800 kg at 900
    r = client.post("/api/v1/lots", json={"crop_code": "SORGHUM", "title": "Juba sorghum, November", "listing_ids": [a, b]}, headers=auth(client, JUBA))
    assert r.status_code == 201, r.text
    return r.json()


# ---- lots ---------------------------------------------------------------------------------------------
def test_a_lot_adds_up_its_listings_with_a_weighted_price(lot):
    assert lot["total_kg"] == 6000 and lot["remaining_kg"] == 6000 and lot["listing_count"] == 2
    assert lot["average_price_ssp_per_kg"] == round((4200 * 850 + 1800 * 900) / 6000, 2)


def test_lot_rules(client, conn):
    h = auth(client, JUBA)
    a = seeded_sorghum(conn)
    g = add_listing(client, crop="GROUNDNUT")
    b = add_listing(client)
    mk = lambda ids, who=JUBA, crop="SORGHUM": client.post("/api/v1/lots", json={"crop_code": crop, "title": "A lot", "listing_ids": ids}, headers=auth(client, who))
    assert mk([a]).status_code == 422                       # at least two
    assert mk([a, a]).status_code == 422                    # two different
    assert mk([a, g]).status_code == 422                    # one crop
    bor = conn.execute("SELECT listing_id FROM market_listings l JOIN users u ON u.cooperative_id = l.cooperative_id WHERE u.email = ? AND l.status = 'AVAILABLE'", (BOR,)).fetchone()[0]
    assert mk([a, bor]).status_code == 422                  # own cooperative only
    client.patch(f"/api/v1/listings/{b}", json={"status": "WITHDRAWN"}, headers=h)
    assert mk([a, b]).status_code == 422                    # available only
    c = add_listing(client)
    assert mk([a, c]).status_code == 201
    assert mk([a, add_listing(client)]).status_code == 422  # already in a lot
    assert client.post("/api/v1/lots", json={"crop_code": "SORGHUM", "title": "x", "listing_ids": [a, c]}, headers=auth(client, BUYER)).status_code == 403


def test_buyers_see_lots_without_farmers_and_staff_see_the_items(client, lot):
    seen = client.get("/api/v1/lots", headers=auth(client, BUYER)).json()
    assert len(seen) == 1 and "items" not in seen[0] and "farmer_name" not in str(seen[0]) and seen[0]["my_reservations"] == []
    staff = client.get("/api/v1/lots", headers=auth(client, JUBA)).json()
    assert len(staff[0]["items"]) == 2
    assert client.get("/api/v1/lots", headers=auth(client, BOR)).json() == []


# ---- reservations -------------------------------------------------------------------------------------
def reserve(client, lot, kg, who=BUYER):
    return client.post(f"/api/v1/lots/{lot['lot_id']}/reservations", json={"volume_kg": kg}, headers=auth(client, who))


def test_reserving_holds_stock_and_cannot_exceed_what_is_free(client, lot):
    r = reserve(client, lot, 2500)
    assert r.status_code == 201 and r.json()["status"] == "PENDING"
    assert client.get("/api/v1/lots", headers=auth(client, BUYER)).json()[0]["remaining_kg"] == 3500
    assert reserve(client, lot, 100).status_code == 409                     # one waiting request per buyer per lot
    assert reserve(client, lot, 99999, who="buyer2@kilimosmart.example").status_code == 422
    assert reserve(client, lot, 3500, who="buyer2@kilimosmart.example").status_code == 201
    assert reserve(client, lot, 1, who=JUBA).status_code == 403


def test_the_cooperative_confirms_and_the_lot_closes_when_fully_confirmed(client, conn, lot):
    rid = reserve(client, lot, 6000).json()["reservation_id"]
    assert client.post(f"/api/v1/reservations/{rid}/decision", json={"decision": "CONFIRMED"}, headers=auth(client, BOR)).status_code == 404
    assert client.post(f"/api/v1/reservations/{rid}/decision", json={"decision": "CONFIRMED"}, headers=auth(client, BUYER)).status_code == 403
    assert client.post(f"/api/v1/reservations/{rid}/decision", json={"decision": "CONFIRMED"}, headers=auth(client, JUBA)).json()["status"] == "CONFIRMED"
    assert client.post(f"/api/v1/reservations/{rid}/decision", json={"decision": "DECLINED"}, headers=auth(client, JUBA)).status_code == 409
    assert conn.execute("SELECT status FROM lots").fetchone()[0] == "CLOSED"
    assert {r[0] for r in conn.execute("SELECT status FROM market_listings WHERE listing_id IN (SELECT listing_id FROM lot_items)")} == {"RESERVED"}
    assert client.get("/api/v1/lots", headers=auth(client, BUYER)).json() == []   # closed lots leave the buyer's list


def test_cancelling_a_confirmed_reservation_reopens_the_lot(client, conn, lot):
    rid = reserve(client, lot, 6000).json()["reservation_id"]
    client.post(f"/api/v1/reservations/{rid}/decision", json={"decision": "CONFIRMED"}, headers=auth(client, JUBA))
    assert client.post(f"/api/v1/reservations/{rid}/cancel", headers=auth(client, "buyer2@kilimosmart.example")).status_code == 404
    assert client.post(f"/api/v1/reservations/{rid}/cancel", headers=auth(client, BUYER)).json()["status"] == "CANCELLED"
    assert conn.execute("SELECT status FROM lots").fetchone()[0] == "OPEN"
    assert {r[0] for r in conn.execute("SELECT status FROM market_listings WHERE listing_id IN (SELECT listing_id FROM lot_items)")} == {"AVAILABLE"}


def test_an_unanswered_request_lapses_by_itself(client, conn, lot):
    rid = reserve(client, lot, 1000).json()["reservation_id"]
    conn.execute("UPDATE reservations SET expires_at = datetime('now', '-1 minute')")
    conn.commit()
    mine = client.get("/api/v1/reservations", headers=auth(client, BUYER)).json()
    assert mine[0]["status"] == "EXPIRED"
    assert client.get("/api/v1/lots", headers=auth(client, BUYER)).json()[0]["remaining_kg"] == 6000   # the stock is free again
    r = client.post(f"/api/v1/reservations/{rid}/decision", json={"decision": "CONFIRMED"}, headers=auth(client, JUBA))
    assert r.status_code == 409 and "lapsed" in r.json()["detail"]
    assert reserve(client, lot, 1000).status_code == 201                                                  # and the buyer may ask again


def test_buyers_never_get_other_peoples_contact_details_in_reservations(client, lot):
    reserve(client, lot, 100)
    mine = client.get("/api/v1/reservations", headers=auth(client, BUYER)).json()[0]
    assert "buyer_email" not in mine and "buyer_name" not in mine
    staff = client.get("/api/v1/reservations", headers=auth(client, JUBA)).json()[0]
    assert staff["buyer_email"] == BUYER
    assert client.get("/api/v1/reservations", headers=auth(client, BOR)).json() == []


def test_a_lot_with_live_reservations_cannot_be_deleted(client, lot):
    reserve(client, lot, 100)
    assert client.delete(f"/api/v1/lots/{lot['lot_id']}", headers=auth(client, JUBA)).status_code == 409
    rid = client.get("/api/v1/reservations", headers=auth(client, BUYER)).json()[0]["reservation_id"]
    client.post(f"/api/v1/reservations/{rid}/cancel", headers=auth(client, BUYER))
    assert client.delete(f"/api/v1/lots/{lot['lot_id']}", headers=auth(client, BOR)).status_code == 404
    assert client.delete(f"/api/v1/lots/{lot['lot_id']}", headers=auth(client, JUBA)).status_code == 204
    assert client.get("/api/v1/lots", headers=auth(client, JUBA)).json() == []


# ---- buyer-demand text -----------------------------------------------------------------------------------
def want(client, **over):
    body = {"crop_code": "SORGHUM", "county_name": "Juba", "volume_kg": 2000, "needed_by": (date.today() + timedelta(days=14)).isoformat(), **over}
    r = client.post("/api/v1/buyer-requests", json=body, headers=auth(client, BUYER))
    assert r.status_code == 201, r.text
    return r.json()["request_id"]


def grower(conn, n=2):
    """Make the first n Juba farmers known sorghum growers by recording a planting."""
    ids = [r[0] for r in conn.execute("SELECT f.farmer_id FROM farmers f JOIN users u ON u.cooperative_id = f.cooperative_id WHERE u.email = ? ORDER BY f.farmer_id LIMIT ?", (JUBA, n))]
    crop = conn.execute("SELECT crop_id FROM crops WHERE crop_code = 'SORGHUM'").fetchone()[0]
    for i in ids:
        conn.execute("INSERT INTO plantings(farmer_id, crop_id, planted_on) VALUES (?, ?, date('now', '-10 days'))", (i, crop))
    conn.commit()
    return ids


def test_demand_preview_sends_nothing_then_sends_once_to_growers_only(client, conn, sms):
    ids = grower(conn, 2)
    rid = want(client)
    h = auth(client, JUBA)
    prev = client.post("/api/v1/broadcasts/demand", json={"request_id": rid}, headers=h).json()
    assert prev["recipients"] == 2 and prev["sent"] == 0 and sms.sent == [] and "buyer wants 2,000 kg of Sorghum" in prev["sample"]
    sent = client.post("/api/v1/broadcasts/demand", json={"request_id": rid, "preview": False}, headers=h).json()
    assert sent["sent"] == 2 and len(sms.sent) == 2 and all("tell your cooperative" in b for _, b in sms.sent)
    assert not any("buyer1" in b or "Buyer" in b for _, b in sms.sent)       # the buyer is never named
    again = client.post("/api/v1/broadcasts/demand", json={"request_id": rid, "preview": False}, headers=h).json()
    assert again["recipients"] == 0 and len(sms.sent) == 2                    # nobody is texted twice for one request
    assert conn.execute("SELECT COUNT(*) FROM outbound_texts WHERE kind = 'DEMAND'").fetchone()[0] == 2


def test_demand_skips_farmers_who_opted_out_or_are_on_the_call_list(client, conn, sms):
    a, b = grower(conn, 2)
    conn.execute("INSERT INTO sms_optouts(farmer_id) VALUES (?)", (a,))
    conn.execute("UPDATE farmers SET contact_channel = 'CALL' WHERE farmer_id = ?", (b,))
    conn.commit()
    rid = want(client)
    assert client.post("/api/v1/broadcasts/demand", json={"request_id": rid, "preview": False}, headers=auth(client, JUBA)).json()["recipients"] == 0


def test_demand_checks_the_request_and_the_county(client, conn, sms):
    grower(conn)
    rid = want(client)
    assert client.post("/api/v1/broadcasts/demand", json={"request_id": 9999}, headers=auth(client, JUBA)).status_code == 404
    assert client.post("/api/v1/broadcasts/demand", json={"request_id": rid}, headers=auth(client, BOR)).status_code == 422   # a Juba request, Bor cooperative
    assert client.post("/api/v1/broadcasts/demand", json={"request_id": rid}, headers=auth(client, BUYER)).status_code == 403


def test_an_arabic_farmer_gets_the_arabic_demand_text(client, conn, sms):
    a, _ = grower(conn, 2)
    conn.execute("UPDATE farmers SET preferred_language = 'ar' WHERE farmer_id = ?", (a,))
    conn.commit()
    client.post("/api/v1/broadcasts/demand", json={"request_id": want(client), "preview": False}, headers=auth(client, JUBA))
    assert sum(1 for _, b in sms.sent if b.startswith("كيلموسمارت")) == 1 and "ذرة رفيعة" in [b for _, b in sms.sent if b.startswith("كيلموسمارت")][0]


# ---- weekly price text ---------------------------------------------------------------------------------------
def test_weekly_prices_go_only_to_farmers_who_chose_them_and_not_twice_in_a_week(client, conn, sms):
    ids = [r[0] for r in conn.execute("SELECT f.farmer_id FROM farmers f JOIN users u ON u.cooperative_id = f.cooperative_id WHERE u.email = ? ORDER BY f.farmer_id LIMIT 3", (JUBA,))]
    h = auth(client, JUBA)
    assert client.post("/api/v1/broadcasts/prices", json={}, headers=h).json()["recipients"] == 0
    for i in ids[:2]:
        client.patch(f"/api/v1/farmers/{i}", json={"weekly_prices": True}, headers=h)
    prev = client.post("/api/v1/broadcasts/prices", json={}, headers=h).json()
    assert prev["recipients"] == 2 and "Asking prices, not sale prices" in prev["sample"] and sms.sent == []
    sent = client.post("/api/v1/broadcasts/prices", json={"preview": False}, headers=h).json()
    assert sent["sent"] == 2 and len(sms.sent) == 2
    assert client.post("/api/v1/broadcasts/prices", json={"preview": False}, headers=h).json()["recipients"] == 0
    hist = client.get("/api/v1/broadcasts/history", headers=h).json()
    assert hist[0]["kind"] == "PRICES" and hist[0]["sent"] == 2
    assert client.get("/api/v1/broadcasts/history", headers=auth(client, BOR)).json() == []


def test_a_failed_send_is_recorded_and_does_not_stop_the_rest(client, conn, sms):
    from tests.conftest import FakeProvider, get_sms_provider
    ids = grower(conn, 2)
    client.app.dependency_overrides[get_sms_provider] = lambda: FakeProvider(ok=False)
    r = client.post("/api/v1/broadcasts/demand", json={"request_id": want(client), "preview": False}, headers=auth(client, JUBA)).json()
    assert r["sent"] == 0 and r["failed"] == 2
    assert conn.execute("SELECT COUNT(*) FROM outbound_texts WHERE status = 'FAILED'").fetchone()[0] == 2


# ---- reviewer pack ---------------------------------------------------------------------------------------------
def answers(sus=None, done=True):
    sus = sus or [5, 1, 5, 1, 5, 1, 5, 1, 5, 1]
    out = [{"item_key": f"sus{i}", "score": v} for i, v in enumerate(sus, start=1)]
    out += [{"item_key": k, "score": 1 if done else 0} for k, _ in TASKS]
    return out


def submit(client, who=JUBA, **over):
    body = {"reviewer_name": "Dr Reviewer", "reviewer_role": "Extension officer", "organisation": "County office", "answers": answers(), **over}
    return client.post("/api/v1/reviews", json=body, headers=auth(client, who))


def test_sus_scoring_matches_the_published_method():
    assert sus_score({f"sus{i}": (5 if i % 2 else 1) for i in range(1, 11)}) == 100.0     # best possible
    assert sus_score({f"sus{i}": (1 if i % 2 else 5) for i in range(1, 11)}) == 0.0       # worst possible
    assert sus_score({f"sus{i}": 3 for i in range(1, 11)}) == 50.0
    assert sus_score({f"sus{i}": 3 for i in range(1, 10)}) is None                        # partial: no score
    assert len(SUS) == 10


def test_a_review_is_saved_scored_and_visible_only_to_admins(client):
    r = submit(client)
    assert r.status_code == 201 and r.json()["sus_score"] == 100.0
    submit(client, answers=answers([3] * 10, done=False))
    assert client.get("/api/v1/reviews", headers=auth(client, JUBA)).status_code == 403
    data = client.get("/api/v1/reviews", headers=auth(client, ADMIN)).json()
    assert data["count"] == 2 and data["mean_sus"] == 75.0 and data["reviews"][0]["tasks_done"] == 0 and data["reviews"][1]["tasks_done"] == len(TASKS)


def test_a_review_rejects_incomplete_or_invalid_answers(client):
    bad_item = answers() + [{"item_key": "nope", "score": 1}]
    assert submit(client, answers=bad_item).status_code == 422
    dup = answers()[:3] + [answers()[0]]
    assert submit(client, answers=dup).status_code == 422
    out_of_range = answers()
    out_of_range[0]["score"] = 9
    assert submit(client, answers=out_of_range).status_code == 422
    assert submit(client, reviewer_name="x").status_code == 422
    assert submit(client, who=BUYER).status_code == 403


def test_a_partial_review_has_no_sus_score(client):
    r = submit(client, answers=answers()[:4])
    assert r.status_code == 201 and r.json()["sus_score"] is None


def test_the_review_export_neutralises_formulas(client):
    submit(client, reviewer_name="=HYPERLINK(\"http://x\")")
    text = client.get("/api/v1/reviews/export.csv", headers=auth(client, ADMIN)).text
    assert "'=HYPERLINK" in text and ",=HYPERLINK" not in text
    assert client.get("/api/v1/reviews/export.csv", headers=auth(client, JUBA)).status_code == 403


def test_the_form_lists_ten_statements_and_the_tasks(client):
    f = client.get("/api/v1/reviews/form", headers=auth(client, JUBA)).json()
    assert len(f["statements"]) == 10 and len(f["tasks"]) == len(TASKS)
