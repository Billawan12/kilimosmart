import pytest

from tests.conftest import login, verify_email

NEW = {"full_name": "Amina Buyer", "email": "amina.buyer@example.org", "password": "A-long-passphrase-2026"}
ADMIN = "admin@kilimosmart.example"


def token(client, email):
    return login(client, email).json()["access_token"]


def auth(client, email):
    return {"Authorization": f"Bearer {token(client, email)}"}


def register(client, **over):
    return client.post("/api/v1/auth/register", json={**NEW, **over})


def test_register_creates_an_inactive_buyer_with_a_hashed_password(client, conn):
    r = register(client)
    assert r.status_code == 202 and "approve" in r.json()["message"]
    row = conn.execute("SELECT * FROM users WHERE email = ?", (NEW["email"],)).fetchone()
    assert row["role"] == "BUYER" and row["is_active"] == 0 and row["cooperative_id"] is None
    assert row["password_hash"].startswith("$2") and NEW["password"] not in row["password_hash"]


def test_cannot_sign_in_until_approved(client, conn):
    register(client)
    pending = login(client, NEW["email"], NEW["password"])
    assert pending.status_code == 403 and "not active" in pending.json()["detail"]
    assert login(client, NEW["email"], "wrong-password-123").status_code == 401


def test_admin_approves_then_buyer_can_sign_in(client, conn):
    register(client)
    verify_email(conn, NEW["email"])
    h = auth(client, ADMIN)
    listed = client.get("/api/v1/admin/access-requests", headers=h).json()
    assert [u["email"] for u in listed] == [NEW["email"]] and "password_hash" not in listed[0]
    approved = client.post(f"/api/v1/admin/access-requests/{listed[0]['user_id']}/approve", headers=h)
    assert approved.status_code == 200
    ok = login(client, NEW["email"], NEW["password"])
    assert ok.status_code == 200 and ok.json()["user"]["role"] == "BUYER"
    assert client.get("/api/v1/admin/access-requests", headers=h).json() == []


def test_admin_can_reject_a_request(client, conn):
    register(client)
    h = auth(client, ADMIN)
    uid = client.get("/api/v1/admin/access-requests", headers=h).json()[0]["user_id"]
    assert client.delete(f"/api/v1/admin/access-requests/{uid}", headers=h).status_code == 204
    assert conn.execute("SELECT COUNT(*) FROM users WHERE email = ?", (NEW["email"],)).fetchone()[0] == 0
    assert client.delete(f"/api/v1/admin/access-requests/{uid}", headers=h).status_code == 404


def test_only_pending_buyers_can_be_approved_or_rejected(client, conn):
    h = auth(client, ADMIN)
    operator_id = conn.execute("SELECT user_id FROM users WHERE email = 'operator.juba@kilimosmart.example'").fetchone()[0]
    assert client.post(f"/api/v1/admin/access-requests/{operator_id}/approve", headers=h).status_code == 404
    assert client.delete(f"/api/v1/admin/access-requests/{operator_id}", headers=h).status_code == 404
    assert client.post("/api/v1/admin/access-requests/99999/approve", headers=h).status_code == 404


@pytest.mark.parametrize("email", ["operator.juba@kilimosmart.example", "buyer1@kilimosmart.example"])
def test_non_admins_cannot_use_admin_endpoints(client, email):
    h = auth(client, email)
    assert client.get("/api/v1/admin/access-requests", headers=h).status_code == 403
    assert client.post("/api/v1/admin/access-requests/1/approve", headers=h).status_code == 403
    assert client.get("/api/v1/admin/access-requests").status_code == 401


def test_duplicate_email_gets_the_same_reply_and_no_second_account(client, conn):
    first = register(client)
    again = register(client, full_name="Someone Else")
    existing = register(client, email="OPERATOR.JUBA@kilimosmart.example")
    assert first.status_code == again.status_code == existing.status_code == 202
    assert first.json() == again.json() == existing.json()
    assert conn.execute("SELECT COUNT(*) FROM users WHERE lower(email) = ?", (NEW["email"],)).fetchone()[0] == 1
    # the existing operator's password was not touched
    assert login(client, "operator.juba@kilimosmart.example").status_code == 200


def test_role_cannot_be_chosen_by_the_client(client):
    assert register(client, role="ADMIN").status_code == 422
    assert register(client, cooperative_id=1).status_code == 422
    assert register(client, is_active=1).status_code == 422


@pytest.mark.parametrize("over", [
    {"full_name": ""}, {"full_name": "A"}, {"full_name": "x" * 101}, {"full_name": "   "},
    {"email": "not-an-email"}, {"email": ""},
    {"password": "short"}, {"password": "a" * 73}, {"password": ""},
    {"password": "amina.buyer@example.org"}, {"password": "xx-amina.buyer-2026"},
])
def test_registration_validation_rejects_bad_input(client, conn, over):
    assert register(client, **over).status_code == 422
    assert conn.execute("SELECT COUNT(*) FROM users WHERE role = 'BUYER'").fetchone()[0] == 2  # seed buyers only


def test_name_is_trimmed(client, conn):
    register(client, full_name="  Amina Buyer  ")
    assert conn.execute("SELECT full_name FROM users WHERE email = ?", (NEW["email"],)).fetchone()[0] == "Amina Buyer"
