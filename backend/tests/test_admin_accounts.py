"""An administrator creates cooperatives and staff accounts, switches accounts off and resets passwords."""
import pytest

from tests.conftest import ADMIN, BOR, BUYER, JUBA, PASSWORD, auth, login

NEW = {"full_name": "Wau Operator", "email": "operator.wau@kilimosmart.example", "password": "Strong-Pass-2026!", "role": "OPERATOR"}


def coop_id(conn, email=JUBA):
    return conn.execute("SELECT cooperative_id FROM users WHERE email = ?", (email,)).fetchone()[0]


def test_admin_creates_a_cooperative_and_an_operator_who_can_sign_in(client, conn):
    h = auth(client, ADMIN)
    c = client.post("/api/v1/admin/cooperatives", json={"name": "Wau Growers (demo)", "state_name": "Western Bahr el Ghazal", "county_name": "Wau"}, headers=h)
    assert c.status_code == 201
    r = client.post("/api/v1/admin/users", json={**NEW, "cooperative_id": c.json()["cooperative_id"]}, headers=h)
    assert r.status_code == 201 and r.json()["role"] == "OPERATOR" and r.json()["cooperative_name"] == "Wau Growers (demo)"
    assert "password" not in r.text
    ok = login(client, NEW["email"], NEW["password"])
    assert ok.status_code == 200 and ok.json()["user"]["county_name"] == "Wau"


def test_a_duplicate_cooperative_or_email_is_refused(client, conn):
    h = auth(client, ADMIN)
    body = {"name": "Juba Farmers Cooperative (demo)", "state_name": "Central Equatoria", "county_name": "Juba"}
    assert client.post("/api/v1/admin/cooperatives", json=body, headers=h).status_code == 422
    dup = {**NEW, "email": JUBA, "cooperative_id": coop_id(conn)}
    assert client.post("/api/v1/admin/users", json=dup, headers=h).status_code == 422


def test_rules_for_the_role_and_cooperative(client, conn):
    h = auth(client, ADMIN)
    assert client.post("/api/v1/admin/users", json=NEW, headers=h).status_code == 422                       # operator needs a cooperative
    assert client.post("/api/v1/admin/users", json={**NEW, "cooperative_id": 9999}, headers=h).status_code == 422
    assert client.post("/api/v1/admin/users", json={**NEW, "role": "ADMIN", "cooperative_id": coop_id(conn)}, headers=h).status_code == 422
    assert client.post("/api/v1/admin/users", json={**NEW, "role": "BUYER", "cooperative_id": 1}, headers=h).status_code == 422
    assert client.post("/api/v1/admin/users", json={**NEW, "password": "password123", "cooperative_id": coop_id(conn)}, headers=h).status_code == 422


@pytest.mark.parametrize("who", [JUBA, BUYER])
def test_only_an_admin_may_manage_accounts(client, who):
    h = auth(client, who)
    assert client.get("/api/v1/admin/users", headers=h).status_code == 403
    assert client.post("/api/v1/admin/users", json=NEW, headers=h).status_code == 403
    assert client.post("/api/v1/admin/cooperatives", json={"name": "X Co", "state_name": "Y State", "county_name": "Z"}, headers=h).status_code == 403


def test_switching_an_account_off_blocks_sign_in_and_it_can_be_switched_back(client, conn):
    h = auth(client, ADMIN)
    uid = conn.execute("SELECT user_id FROM users WHERE email = ?", (BOR,)).fetchone()[0]
    assert client.patch(f"/api/v1/admin/users/{uid}", json={"is_active": False}, headers=h).json()["is_active"] is False
    assert login(client, BOR).status_code in (401, 403)
    assert client.patch(f"/api/v1/admin/users/{uid}", json={"is_active": True}, headers=h).status_code == 200
    assert login(client, BOR).status_code == 200


def test_an_admin_cannot_lock_everyone_out(client, conn):
    h = auth(client, ADMIN)
    me = conn.execute("SELECT user_id FROM users WHERE email = ?", (ADMIN,)).fetchone()[0]
    assert client.patch(f"/api/v1/admin/users/{me}", json={"is_active": False}, headers=h).status_code == 409


def test_an_unconfirmed_buyer_cannot_be_switched_on_here(client, conn):
    client.post("/api/v1/auth/register", json={"full_name": "New Buyer", "email": "nb@example.com", "password": "Another-Pass-77!"})
    uid = conn.execute("SELECT user_id FROM users WHERE email = 'nb@example.com'").fetchone()[0]
    r = client.patch(f"/api/v1/admin/users/{uid}", json={"is_active": True}, headers=auth(client, ADMIN))
    assert r.status_code == 409


def test_reset_password(client, conn):
    h = auth(client, ADMIN)
    uid = conn.execute("SELECT user_id FROM users WHERE email = ?", (JUBA,)).fetchone()[0]
    assert client.post(f"/api/v1/admin/users/{uid}/reset-password", json={"password": "password123"}, headers=h).status_code == 422
    assert client.post(f"/api/v1/admin/users/{uid}/reset-password", json={"password": "Brand-New-Pass-9!"}, headers=h).status_code == 204
    assert login(client, JUBA).status_code == 401
    assert login(client, JUBA, "Brand-New-Pass-9!").status_code == 200


def test_listing_shows_cooperative_overview_and_never_hashes(client, conn):
    h = auth(client, ADMIN)
    users = client.get("/api/v1/admin/users", headers=h)
    assert users.status_code == 200 and "password_hash" not in users.text and len(users.json()) >= 4
    ov = client.get("/api/v1/admin/cooperatives", headers=h).json()
    assert {"operators", "farmers"} <= set(ov[0])
