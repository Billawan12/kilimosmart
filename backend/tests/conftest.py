import os

# Settings must exist before the app module is imported.
os.environ.setdefault("JWT_SECRET", "test-secret-test-secret-test-secret-1234")
os.environ["BCRYPT_ROUNDS"] = "4"  # fast hashing in tests only

import pytest
from fastapi.testclient import TestClient

from app.database import connect, init_schema
from app.main import create_app
from scripts.seed_data import seed

PASSWORD = "Test-Password-2026!"


@pytest.fixture()
def db_path(tmp_path, monkeypatch):
    path = str(tmp_path / "test.db")
    monkeypatch.setenv("DATABASE_PATH", path)
    monkeypatch.setenv("SEED_PASSWORD", PASSWORD)
    monkeypatch.setenv("EMAIL_LOG_PATH", str(tmp_path / "email.log"))
    return path


@pytest.fixture()
def conn(db_path):
    c = connect(db_path)
    init_schema(c)
    seed(c)
    yield c
    c.close()


@pytest.fixture()
def client(conn):
    return TestClient(create_app())


def login(client, email, password=PASSWORD):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


JUBA = "operator.juba@kilimosmart.example"
BOR = "operator.bor@kilimosmart.example"
BUYER = "buyer1@kilimosmart.example"
ADMIN = "admin@kilimosmart.example"


def auth(client, email):
    return {"Authorization": f"Bearer {login(client, email).json()['access_token']}"}


# ---- telemetry helpers --------------------------------------------------------------------------
from datetime import datetime, timedelta, timezone  # noqa: E402

from app.services.sms import SendResult, get_sms_provider  # noqa: E402

KEYS = {  # the development-only keys that scripts/seed_data.py gives the four demo nodes
    "NODE-JUBA-SORG-001": "dev-key-juba-sorg-001",
    "NODE-JUBA-GNUT-001": "dev-key-juba-gnut-001",
    "NODE-BOR-SORG-001": "dev-key-bor-sorg-001",
    "NODE-BOR-GNUT-001": "dev-key-bor-gnut-001",
}


class FakeProvider:
    """Records what would have been texted, and can be told to fail."""

    name = "LOG"

    def __init__(self, ok: bool = True, boom: bool = False):
        self.sent, self.ok, self.boom = [], ok, boom

    def send(self, phone, body):
        if self.boom:
            raise RuntimeError("provider exploded")
        self.sent.append((phone, body))
        return SendResult(True, ref=f"fake-{len(self.sent)}") if self.ok else SendResult(False, error="gateway down")


@pytest.fixture()
def sms(client):
    fake = FakeProvider()
    client.app.dependency_overrides[get_sms_provider] = lambda: fake
    return fake


def when(minutes_ago: float = 0) -> str:
    t = datetime.now(timezone.utc).replace(microsecond=0) - timedelta(minutes=minutes_ago)
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def payload(device="NODE-JUBA-SORG-001", moisture=40.0, temp=30.0, index=60.0, at=None, **over):
    return {"device_uid": device, "soil_moisture_percentage": moisture, "ambient_temperature_c": temp,
            "agronomic_index": index, "recorded_at": at or when(), **over}


def ingest(client, body=None, device="NODE-JUBA-SORG-001", key="USE_DEVICE_KEY", **kw):
    body = payload(device=device, **kw) if body is None else body
    k = KEYS.get(device, "unknown") if key == "USE_DEVICE_KEY" else key
    headers = {"X-Node-Key": k} if k is not None else {}
    return client.post("/api/v1/telemetry", json=body, headers=headers)


def verify_email(conn, email):
    """Mark a registered buyer's email as confirmed, as if they had opened the link."""
    conn.execute("UPDATE email_verifications SET verified_at = datetime('now') WHERE user_id = (SELECT user_id FROM users WHERE lower(email) = lower(?))", (email,))
    conn.commit()
