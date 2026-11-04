"""Bulk farmer import from CSV text."""
from tests.conftest import ADMIN, BUYER, JUBA, auth

GOOD = "full_name,phone_number,preferred_language\nAcuil Deng,+211911000001,en\nNyibol Majok,+211911000002,jba\n"


def imp(client, text, who=JUBA, **extra):
    return client.post("/api/v1/farmers/import", json={"csv_text": text, **extra}, headers=auth(client, who))


def count(conn):
    return conn.execute("SELECT COUNT(*) FROM farmers").fetchone()[0]


def test_good_rows_are_added_to_the_operators_cooperative(client, conn):
    before = count(conn)
    r = imp(client, GOOD)
    assert r.status_code == 200 and r.json()["added"] == 2 and r.json()["errors"] == []
    assert count(conn) == before + 2
    row = conn.execute("SELECT f.preferred_language, u.email FROM farmers f JOIN users u ON u.user_id = f.created_by_user_id WHERE phone_number = '+211911000002'").fetchone()
    assert row["preferred_language"] == "jba" and row["email"] == JUBA


def test_bad_rows_are_reported_by_line_and_good_rows_still_go_in(client, conn):
    text = ("full_name,phone_number\nAcuil Deng,+211911000001\nX,+211911000002\nBad Phone,0911000003\n"
            "Dup Person,+211911000001\nOk Person,+211911000004\n")
    r = imp(client, text).json()
    assert r["added"] == 2 and r["skipped"] == 3
    assert sorted(e["line"] for e in r["errors"]) == [3, 4, 5]
    assert any("twice" in e["message"] for e in r["errors"])


def test_a_number_that_already_exists_is_skipped(client, conn):
    phone = conn.execute("SELECT phone_number FROM farmers LIMIT 1").fetchone()[0]
    r = imp(client, f"full_name,phone_number\nSome One,{phone}\n").json()
    assert r["added"] == 0 and "already registered" in r["errors"][0]["message"]


def test_dry_run_saves_nothing(client, conn):
    before = count(conn)
    r = imp(client, GOOD, dry_run=True).json()
    assert r["added"] == 2 and r["dry_run"] is True and count(conn) == before


def test_header_and_size_rules(client, conn):
    assert imp(client, "name,phone\nA B,+211911000001\n").status_code == 422
    assert imp(client, "full_name,phone_number\n").status_code == 422
    big = "full_name,phone_number\n" + "".join(f"Person {i},+2119{i:08d}\n" for i in range(201))
    assert imp(client, big).status_code == 422


def test_unknown_language_defaults_are_rejected_not_guessed(client, conn):
    r = imp(client, "full_name,phone_number,preferred_language\nAcuil Deng,+211911000001,fr\n").json()
    assert r["added"] == 0 and r["skipped"] == 1


def test_admin_must_choose_a_cooperative_and_a_buyer_is_refused(client, conn):
    assert imp(client, GOOD, who=ADMIN).status_code == 422
    coop = conn.execute("SELECT cooperative_id FROM cooperatives LIMIT 1").fetchone()[0]
    assert imp(client, GOOD, who=ADMIN, cooperative_id=coop).status_code == 200
    assert imp(client, GOOD, who=BUYER).status_code == 403
    assert imp(client, GOOD, who=JUBA, cooperative_id=coop + 100).status_code in (403, 422)
