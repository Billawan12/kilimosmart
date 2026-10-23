"""The audit trail: security and operations events an administrator can read in the app."""
import logging
import sqlite3

from app.services import audit_db
from tests.conftest import ADMIN, BUYER, JUBA, PASSWORD, auth, login


def trail(client, query=""):
    return client.get("/api/v1/admin/audit" + query, headers=auth(client, ADMIN))


def test_only_administrators_can_read_the_trail(client):
    assert client.get("/api/v1/admin/audit", headers=auth(client, JUBA)).status_code == 403
    assert client.get("/api/v1/admin/audit", headers=auth(client, BUYER)).status_code == 403
    assert client.get("/api/v1/admin/audit").status_code == 401


def test_sign_ins_are_recorded_newest_first(client):
    login(client, JUBA)
    rows = trail(client).json()
    assert rows[0]["action"] == "login_ok" and rows[0]["level"] == "INFO"
    assert [r["audit_id"] for r in rows] == sorted((r["audit_id"] for r in rows), reverse=True)


def test_a_failed_sign_in_is_a_warning_and_never_holds_the_password(client):
    login(client, JUBA, password="Wrong-Password-1!")
    rows = trail(client, "?level=WARNING").json()
    assert any(r["action"] == "login_failed" for r in rows)
    everything = str(trail(client).json())
    assert "Wrong-Password-1!" not in everything and PASSWORD not in everything
    assert "password_hash" not in everything and "access_token" not in everything


def test_filters_and_limit(client):
    for _ in range(3):
        login(client, JUBA)
    assert {r["action"] for r in trail(client, "?action=login_ok").json()} == {"login_ok"}
    assert len(trail(client, "?limit=2").json()) == 2
    assert trail(client, "?limit=0").status_code == 422 and trail(client, "?level=DEBUG").status_code == 422


def test_node_keys_are_never_written(client, sms):
    nid = client.get("/api/v1/nodes", headers=auth(client, JUBA)).json()[0]["node_id"]
    key = client.post(f"/api/v1/nodes/{nid}/rotate-key", headers=auth(client, JUBA)).json()["node_key"]
    rows = trail(client, "?action=node_key_rotated").json()
    assert len(rows) == 1 and key not in str(rows)


def test_rule_changes_are_recorded(client):
    rule = client.get("/api/v1/rules", headers=auth(client, ADMIN)).json()[0]
    client.patch(f"/api/v1/rules/{rule['rule_id']}", json={"threshold": rule["threshold"]}, headers=auth(client, ADMIN))
    assert any(r["action"] == "rule_updated" for r in trail(client).json())


def test_old_rows_are_pruned(client, monkeypatch, conn):
    monkeypatch.setattr(audit_db, "_KEEP", 3)
    log = logging.getLogger(audit_db.LOGGER)
    for i in range(8):
        log.info("probe n=%s", i)
    n = conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0]
    assert n == 3


def test_a_broken_audit_database_never_breaks_the_request(client, monkeypatch, tmp_path):
    ok = login(client, JUBA)
    assert ok.status_code == 200
    handler = next(h for h in logging.getLogger(audit_db.LOGGER).handlers if isinstance(h, audit_db.DbAuditHandler))
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path))  # a folder, not a database
    handler.emit(logging.LogRecord("x", logging.INFO, __file__, 1, "login_ok user_id=1", None, None))  # must not raise


def test_installing_twice_adds_one_handler():
    audit_db.install(); audit_db.install()
    assert sum(isinstance(h, audit_db.DbAuditHandler) for h in logging.getLogger(audit_db.LOGGER).handlers) == 1
