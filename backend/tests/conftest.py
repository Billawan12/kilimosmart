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
