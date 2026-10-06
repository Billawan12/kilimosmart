import time

import jwt as pyjwt
import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.config import get_settings
from app.security.node_keys import generate_node_key, hash_node_key, verify_node_key
from app.security.passwords import hash_password, verify_password
from app.security.tokens import ALGORITHM, create_access_token, decode_token
from app.services.auth_service import require_role
from tests.conftest import PASSWORD, login

OPERATOR = "operator.juba@kilimosmart.example"


def test_login_returns_token_and_user_without_password_hash(client):
    r = login(client, OPERATOR)
    assert r.status_code == 200
    body = r.json()
    assert body["token_type"] == "bearer" and body["access_token"]
    assert body["expires_in"] == 24 * 3600
    assert body["user"]["role"] == "OPERATOR"
    assert body["user"]["county_name"] == "Juba"
    assert "password" not in r.text and "hash" not in r.text


def test_wrong_password_and_unknown_email_look_identical(client):
    wrong = login(client, OPERATOR, "wrong-password")
    unknown = login(client, "nobody@kilimosmart.example")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_login_is_case_insensitive_on_email(client):
    assert login(client, OPERATOR.upper()).status_code == 200


def test_inactive_user_cannot_log_in(client, conn):
    conn.execute("UPDATE users SET is_active = 0 WHERE email = ?", (OPERATOR,))
    conn.commit()
    ok = login(client, OPERATOR)
    assert ok.status_code == 403 and "not active" in ok.json()["detail"]  # only said after the right password
    assert login(client, OPERATOR, "wrong-password").status_code == 401  # a wrong password learns nothing


@pytest.mark.parametrize("payload", [
    {}, {"email": OPERATOR}, {"password": PASSWORD},
    {"email": "not-an-email", "password": PASSWORD},
    {"email": OPERATOR, "password": ""},
    {"email": OPERATOR, "password": "x" * 73},
    {"email": OPERATOR, "password": PASSWORD, "role": "ADMIN"},  # extra field refused
])
def test_login_validation_rejects_bad_payloads(client, payload):
    assert client.post("/api/v1/auth/login", json=payload).status_code == 422


def test_me_returns_current_user(client):
    token = login(client, OPERATOR).json()["access_token"]
    r = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    assert r.json()["email"] == OPERATOR
    assert "password_hash" not in r.json()


def test_me_without_token_is_401(client):
    assert client.get("/api/v1/auth/me").status_code == 401


def test_me_with_tampered_or_garbage_token_is_401(client):
    token = login(client, OPERATOR).json()["access_token"]
    for bad in (token[:-3] + "abc", "not.a.token", ""):
        r = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {bad}"})
        assert r.status_code == 401


def test_expired_token_is_401(client):
    settings = get_settings()
    expired = pyjwt.encode(
        {"sub": "1", "role": "ADMIN", "exp": int(time.time()) - 10}, settings.jwt_secret, algorithm=ALGORITHM
    )
    r = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"})
    assert r.status_code == 401


def test_token_signed_with_another_secret_is_401(client):
    forged = pyjwt.encode({"sub": "1", "exp": int(time.time()) + 600}, "some-other-secret-value-0123456789", algorithm=ALGORITHM)
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


def test_token_for_a_deactivated_user_stops_working(client, conn):
    token = login(client, OPERATOR).json()["access_token"]
    conn.execute("UPDATE users SET is_active = 0 WHERE email = ?", (OPERATOR,))
    conn.commit()
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_require_role_allows_and_blocks(conn):
    from app.main import create_app

    app = create_app()

    @app.get("/admin-only")
    def admin_only(user=Depends(require_role("ADMIN"))):
        return {"ok": True}

    c = TestClient(app)
    admin = login(c, "admin@kilimosmart.example").json()["access_token"]
    buyer = login(c, "buyer1@kilimosmart.example").json()["access_token"]
    assert c.get("/admin-only", headers={"Authorization": f"Bearer {admin}"}).status_code == 200
    assert c.get("/admin-only", headers={"Authorization": f"Bearer {buyer}"}).status_code == 403
    assert c.get("/admin-only").status_code == 401


def test_health_endpoint(client):
    assert client.get("/api/v1/health").json() == {"status": "ok"}


def test_password_hashing_roundtrip():
    h = hash_password("Correct-Horse-1")
    assert h != "Correct-Horse-1" and h.startswith("$2")
    assert verify_password("Correct-Horse-1", h)
    assert not verify_password("correct-horse-1", h)
    assert not verify_password("x" * 100, h)
    assert not verify_password("anything", "not-a-hash")


def test_token_roundtrip_carries_role_and_cooperative():
    payload = decode_token(create_access_token(7, "OPERATOR", 3))
    assert payload["sub"] == "7" and payload["role"] == "OPERATOR" and payload["coop"] == 3


def test_node_keys():
    key = generate_node_key()
    assert key.startswith("nk_") and len(key) > 40
    h = hash_node_key(key)
    assert verify_node_key(key, h)
    assert not verify_node_key(key + "x", h)
