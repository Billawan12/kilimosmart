"""Weeks 8-9: sign-in protection, response headers, password rules and the audit trail."""
import logging

import jwt as pyjwt
import pytest

from app.config import get_settings
from app.security.rate_limit import SlidingWindowLimiter, minutes_text
from tests.conftest import ADMIN, BUYER, JUBA, PASSWORD, auth, login, verify_email


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def slow_limiter(client, clock, account=5, ip=20):
    window = 15 * 60
    client.app.state.login_account_limiter = SlidingWindowLimiter(account, window, clock)
    client.app.state.login_ip_limiter = SlidingWindowLimiter(ip, window, clock)


def wrong(client, email=JUBA):
    return login(client, email, "wrong-password-123")


# ---- the limiter itself -----------------------------------------------------------------------
def test_limiter_blocks_after_max_and_lifts_when_the_window_passes():
    clock = Clock()
    lim = SlidingWindowLimiter(3, 60, clock)
    for _ in range(3):
        assert lim.retry_after("a") == 0
        lim.record("a")
    assert lim.retry_after("a") == 60
    clock.t += 59
    assert lim.retry_after("a") == 1
    clock.t += 1
    assert lim.retry_after("a") == 0


def test_limiter_keys_are_independent_and_clear_resets():
    lim = SlidingWindowLimiter(1, 60, Clock())
    lim.record("a")
    assert lim.retry_after("a") > 0 and lim.retry_after("b") == 0
    lim.clear("a")
    assert lim.retry_after("a") == 0


@pytest.mark.parametrize("args", [(0, 60), (1, 0), (1, -5)])
def test_limiter_rejects_nonsense_settings(args):
    with pytest.raises(ValueError):
        SlidingWindowLimiter(*args)


def test_limiter_memory_is_bounded(monkeypatch):
    import app.security.rate_limit as rl
    monkeypatch.setattr(rl, "_MAX_KEYS", 50)
    clock = Clock()
    lim = SlidingWindowLimiter(5, 10, clock)
    for i in range(50):
        lim.record(f"k{i}")
    clock.t += 11
    lim.record("fresh")  # triggers the clean-up of every expired key
    assert len(lim._events) == 1


@pytest.mark.parametrize("seconds,text", [(1, "1 minute"), (60, "1 minute"), (61, "2 minutes"), (900, "15 minutes")])
def test_minutes_text(seconds, text):
    assert minutes_text(seconds) == text


# ---- sign-in lock-out -------------------------------------------------------------------------
def test_five_wrong_passwords_lock_the_account_even_for_the_right_password(client):
    clock = Clock()
    slow_limiter(client, clock)
    for _ in range(5):
        assert wrong(client).status_code == 401
    locked = wrong(client)
    assert locked.status_code == 429
    assert locked.headers["Retry-After"] == "900"
    assert "15 minutes" in locked.json()["detail"]
    assert login(client, JUBA).status_code == 429  # the correct password is not even checked


def test_lock_lifts_itself_after_the_window(client):
    clock = Clock()
    slow_limiter(client, clock)
    for _ in range(5):
        wrong(client)
    assert login(client, JUBA).status_code == 429
    clock.t += 15 * 60
    assert login(client, JUBA).status_code == 200


def test_a_good_sign_in_resets_the_count(client):
    slow_limiter(client, Clock())
    for _ in range(4):
        wrong(client)
    assert login(client, JUBA).status_code == 200
    for _ in range(4):
        assert wrong(client).status_code == 401  # would have been locked without the reset


def test_one_account_being_locked_does_not_lock_another(client):
    slow_limiter(client, Clock())
    for _ in range(6):
        wrong(client)
    assert login(client, JUBA).status_code == 429
    assert login(client, BUYER).status_code == 200


def test_unknown_emails_are_throttled_too(client):
    slow_limiter(client, Clock())
    codes = [wrong(client, "nobody@kilimosmart.example").status_code for _ in range(6)]
    assert codes == [401] * 5 + [429]


def test_spraying_many_emails_from_one_address_hits_the_address_limit(client):
    slow_limiter(client, Clock(), account=5, ip=8)
    codes = [wrong(client, f"guess{i}@kilimosmart.example").status_code for i in range(9)]
    assert codes == [401] * 8 + [429]
    assert login(client, JUBA).status_code == 429  # a real account is also refused from that address


def test_email_case_does_not_dodge_the_lock(client):
    slow_limiter(client, Clock())
    for e in (JUBA, JUBA.upper(), JUBA.title(), JUBA, JUBA.upper()):
        wrong(client, e)
    assert wrong(client).status_code == 429


def test_inactive_account_with_right_password_does_not_count_as_a_failure(client, conn):
    slow_limiter(client, Clock())
    conn.execute("UPDATE users SET is_active = 0 WHERE email = ?", (JUBA,))
    conn.commit()
    for _ in range(8):
        assert login(client, JUBA).status_code == 403


def test_limits_come_from_the_environment(monkeypatch, conn):
    monkeypatch.setenv("LOGIN_MAX_FAILURES", "2")
    monkeypatch.setenv("LOGIN_WINDOW_MINUTES", "1")
    from fastapi.testclient import TestClient
    from app.main import create_app
    c = TestClient(create_app())
    assert [wrong(c).status_code for _ in range(3)] == [401, 401, 429]
    assert c.post("/api/v1/auth/login", json={"email": JUBA, "password": PASSWORD}).headers["Retry-After"] in ("59", "60")
    assert get_settings().login_max_failures == 2


# ---- access-request throttle ------------------------------------------------------------------
def request_access(client, n):
    return client.post("/api/v1/auth/register", json={
        "full_name": "Test Buyer", "email": f"buyer.limit{n}@example.org", "password": "A-long-passphrase-2026"})


def test_access_requests_are_limited_per_address(client):
    codes = [request_access(client, i).status_code for i in range(6)]
    assert codes == [202] * 5 + [429]


def test_duplicate_email_requests_count_the_same_as_new_ones(client):
    codes = [request_access(client, 1).status_code for _ in range(6)]
    assert codes == [202] * 5 + [429]  # no difference an attacker could use to find existing emails


# ---- response headers -------------------------------------------------------------------------
@pytest.mark.parametrize("method,path", [("get", "/api/v1/health"), ("get", "/api/v1/auth/me"), ("get", "/docs")])
def test_defensive_headers_on_every_response(client, method, path):
    r = getattr(client, method)(path)
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["referrer-policy"] == "no-referrer"
    assert "geolocation=()" in r.headers["permissions-policy"]


def test_api_responses_are_not_cacheable_but_docs_are_not_forced(client):
    assert client.get("/api/v1/health").headers["cache-control"] == "no-store"
    assert "cache-control" not in client.get("/docs").headers


def test_error_and_token_responses_also_carry_the_headers(client):
    assert login(client, JUBA).headers["cache-control"] == "no-store"
    bad = client.get("/api/v1/auth/me")
    assert bad.status_code == 401 and bad.headers["x-frame-options"] == "DENY"


def test_cors_still_works_with_the_headers_middleware(client):
    r = client.options("/api/v1/auth/login", headers={
        "Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type"})
    assert r.status_code == 200 and r.headers["access-control-allow-origin"] == "http://localhost:5173"


# ---- password rules ---------------------------------------------------------------------------
@pytest.mark.parametrize("password", ["password1234", "Password1234", "qwertyuiop", "aaaaaaaaaaaa", "KilimoSmart123"])
def test_common_or_repetitive_passwords_are_refused(client, password):
    r = client.post("/api/v1/auth/register", json={"full_name": "Test Buyer", "email": "x.y@example.org", "password": password})
    assert r.status_code == 422 and "password" in r.json()["fields"]


def test_a_long_passphrase_of_ordinary_words_is_accepted(client):
    assert request_access(client, 99).status_code == 202


# ---- tokens -----------------------------------------------------------------------------------
def test_a_token_with_the_none_algorithm_is_refused(client):
    forged = pyjwt.encode({"sub": "1", "exp": 4102444800}, key=None, algorithm="none")
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


def test_a_token_survives_only_while_the_account_is_active(client, conn):
    headers = auth(client, JUBA)
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200
    conn.execute("UPDATE users SET is_active = 0 WHERE email = ?", (JUBA,))
    conn.commit()
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401


# ---- audit trail ------------------------------------------------------------------------------
def test_failed_and_locked_sign_ins_are_logged_without_the_password(client, caplog):
    slow_limiter(client, Clock())
    with caplog.at_level(logging.INFO, logger="kilimosmart.security"):
        for _ in range(6):
            wrong(client)
    text = caplog.text
    assert "login_failed" in text and "login_locked" in text and JUBA in text
    assert "wrong-password-123" not in text


def test_successful_sign_in_and_admin_decisions_are_logged(client, conn, caplog):
    with caplog.at_level(logging.INFO, logger="kilimosmart.security"):
        login(client, JUBA)
        request_access(client, 7)
        admin = auth(client, ADMIN)
        pending = client.get("/api/v1/admin/access-requests", headers=admin).json()
        uid = pending[0]["user_id"]
        verify_email(conn, pending[0]["email"])
        client.post(f"/api/v1/admin/access-requests/{uid}/approve", headers=admin)
    assert "login_ok" in caplog.text and "register_requested" in caplog.text
    assert f"access_approved user_id={uid}" in caplog.text and PASSWORD not in caplog.text


# ---- ingest flood protection ------------------------------------------------------------------
def test_a_flood_of_refused_readings_is_stopped_before_it_fills_the_rejection_log(client, conn, sms):
    from tests.conftest import ingest
    client.app.state.ingest_reject_limiter = SlidingWindowLimiter(5, 60)
    codes = [ingest(client, key="wrong-key").status_code for _ in range(8)]
    assert codes == [401] * 5 + [429] * 3
    assert conn.execute("SELECT COUNT(*) FROM ingest_rejections").fetchone()[0] == 5  # the three blocked ones were not logged
    blocked = ingest(client, key="wrong-key")
    assert "Try again in" in blocked.json()["detail"] and blocked.headers["Retry-After"]


def test_good_readings_and_repeats_do_not_count_against_the_limit(client, conn, sms):
    from tests.conftest import ingest, when
    client.app.state.ingest_reject_limiter = SlidingWindowLimiter(2, 60)
    at = when(30)
    assert ingest(client, at=at).status_code == 201
    assert [ingest(client, at=at).status_code for _ in range(4)] == [409] * 4  # repeats are normal retries
    assert ingest(client, at=when(20)).status_code == 201


def test_a_blocked_address_is_also_blocked_for_good_readings_until_the_window_passes(client, sms):
    from tests.conftest import ingest, when
    clock = Clock()
    client.app.state.ingest_reject_limiter = SlidingWindowLimiter(2, 60, clock)
    for _ in range(2):
        ingest(client, key="nope")
    assert ingest(client, at=when(10)).status_code == 429
    clock.t += 61
    assert ingest(client, at=when(10)).status_code == 201
