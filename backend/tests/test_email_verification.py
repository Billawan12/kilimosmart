"""Buyers must confirm their email before an administrator can approve them."""
import re

from tests.conftest import ADMIN, auth, login

NEW = {"full_name": "Amina Buyer", "email": "amina.buyer@example.org", "password": "A-long-passphrase-2026"}


def register(client, **over):
    return client.post("/api/v1/auth/register", json={**NEW, **over})


def emailed_token(db_path_log):
    text = open(db_path_log, encoding="utf-8").read()
    return re.findall(r"token=([\w-]+)", text)[-1]


def log_path(tmp_path):
    return str(tmp_path / "email.log")


def test_registering_sends_a_verification_email_and_stores_only_a_hash(client, conn, tmp_path):
    assert register(client).status_code == 202
    text = open(log_path(tmp_path), encoding="utf-8").read()
    assert NEW["email"] in text and "/verify-email?token=" in text
    token = emailed_token(log_path(tmp_path))
    row = conn.execute("SELECT * FROM email_verifications").fetchone()
    assert row["verified_at"] is None and token not in row["token_hash"] and len(row["token_hash"]) == 64


def test_the_link_confirms_the_email_once(client, conn, tmp_path):
    register(client)
    token = emailed_token(log_path(tmp_path))
    ok = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert ok.status_code == 200
    assert conn.execute("SELECT verified_at FROM email_verifications").fetchone()["verified_at"] is not None
    again = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert again.status_code == 400


def test_a_wrong_or_expired_link_is_refused(client, conn, tmp_path):
    register(client)
    assert client.post("/api/v1/auth/verify-email", json={"token": "x" * 43}).status_code == 400
    assert client.post("/api/v1/auth/verify-email", json={"token": "short"}).status_code == 422
    token = emailed_token(log_path(tmp_path))
    conn.execute("UPDATE email_verifications SET expires_at = datetime('now', '-1 minutes')")
    conn.commit()
    assert client.post("/api/v1/auth/verify-email", json={"token": token}).status_code == 400


def test_admin_cannot_approve_until_the_email_is_confirmed(client, tmp_path):
    register(client)
    h = auth(client, ADMIN)
    row = client.get("/api/v1/admin/access-requests", headers=h).json()[0]
    assert row["email_verified"] is False
    refused = client.post(f"/api/v1/admin/access-requests/{row['user_id']}/approve", headers=h)
    assert refused.status_code == 409 and "email" in refused.json()["detail"]
    assert login(client, NEW["email"], NEW["password"]).status_code == 403
    client.post("/api/v1/auth/verify-email", json={"token": emailed_token(log_path(tmp_path))})
    assert client.get("/api/v1/admin/access-requests", headers=h).json()[0]["email_verified"] is True
    assert client.post(f"/api/v1/admin/access-requests/{row['user_id']}/approve", headers=h).status_code == 200
    assert login(client, NEW["email"], NEW["password"]).status_code == 200


def test_resend_replaces_the_old_link_and_reveals_nothing(client, tmp_path):
    register(client)
    first = emailed_token(log_path(tmp_path))
    r = client.post("/api/v1/auth/resend-verification", json={"email": NEW["email"]})
    unknown = client.post("/api/v1/auth/resend-verification", json={"email": "nobody@example.org"})
    assert r.status_code == 202 and unknown.status_code == 202 and r.json() == unknown.json()
    second = emailed_token(log_path(tmp_path))
    assert second != first
    assert client.post("/api/v1/auth/verify-email", json={"token": first}).status_code == 400
    assert client.post("/api/v1/auth/verify-email", json={"token": second}).status_code == 200


def test_resend_does_nothing_once_verified_and_is_rate_limited(client, tmp_path):
    register(client)
    client.post("/api/v1/auth/verify-email", json={"token": emailed_token(log_path(tmp_path))})
    lines = len(open(log_path(tmp_path), encoding="utf-8").read().splitlines())
    client.post("/api/v1/auth/resend-verification", json={"email": NEW["email"]})
    assert len(open(log_path(tmp_path), encoding="utf-8").read().splitlines()) == lines
    codes = [client.post("/api/v1/auth/resend-verification", json={"email": NEW["email"]}).status_code for _ in range(6)]
    assert 429 in codes


def test_rejecting_a_request_also_removes_its_verification(client, conn):
    register(client)
    h = auth(client, ADMIN)
    uid = client.get("/api/v1/admin/access-requests", headers=h).json()[0]["user_id"]
    assert client.delete(f"/api/v1/admin/access-requests/{uid}", headers=h).status_code == 204
    assert conn.execute("SELECT COUNT(*) FROM email_verifications").fetchone()[0] == 0
