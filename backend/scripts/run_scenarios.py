"""Run the proposal's scenarios against a fresh, throw-away database and print a results table.

    python -m scripts.run_scenarios            # prints the table, writes docs/scenario-results.md
    python -m scripts.run_scenarios --json     # machine-readable

Every row is a check the system either passes or fails; nothing is estimated. Timings are measured in-process
(no network between client and server), so they show the software's own cost, not a field connection's.
Exit status is 1 if any check fails, so this can run in CI.
"""
from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PASSWORD = "Scenario-Password-2026!"
KEYS = {"NODE-JUBA-SORG-001": "dev-key-juba-sorg-001", "NODE-BOR-GNUT-001": "dev-key-bor-gnut-001", "NODE-BOR-SORG-001": "dev-key-bor-sorg-001"}


def _stamp(t: datetime) -> str:
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def run() -> dict:
    tmp = tempfile.mkdtemp(prefix="kilimosmart-scenarios-")
    os.environ.update({"JWT_SECRET": "scenario-secret-scenario-secret-1234567", "BCRYPT_ROUNDS": "4", "DATABASE_PATH": f"{tmp}/s.db",
                       "SEED_PASSWORD": PASSWORD, "EMAIL_LOG_PATH": f"{tmp}/email.log", "SMS_PROVIDER": "LOG", "SMS_LOG_PATH": f"{tmp}/sms.log"})
    sys.path.insert(0, str(ROOT))
    from fastapi.testclient import TestClient

    from app.database import connect, init_schema
    from app.main import create_app
    from app.services.sms import SendResult, get_sms_provider
    from scripts.seed_data import seed

    conn = connect()
    init_schema(conn)
    seed(conn)
    app = create_app()

    class Recorder:
        name = "LOG"

        def __init__(self):
            self.sent = []

        def send(self, phone, body):
            self.sent.append((phone, body))
            return SendResult(True, ref=f"scn-{len(self.sent)}")

    rec = Recorder()
    app.dependency_overrides[get_sms_provider] = lambda: rec
    c = TestClient(app)
    rows: list[dict] = []

    def check(objective: str, scenario: str, expected: str, observed: str, ok: bool):
        rows.append({"objective": objective, "scenario": scenario, "expected": expected, "observed": observed, "result": "PASS" if ok else "FAIL"})

    def login(email):
        return {"Authorization": "Bearer " + c.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}).json()["access_token"]}

    admin, juba, buyer = login("admin@kilimosmart.example"), login("operator.juba@kilimosmart.example"), login("buyer1@kilimosmart.example")
    now = datetime.now(timezone.utc).replace(microsecond=0)

    def post(device, moisture, temp, index, at, key="USE"):
        k = KEYS.get(device, "x") if key == "USE" else key
        body = {"device_uid": device, "soil_moisture_percentage": moisture, "ambient_temperature_c": temp, "agronomic_index": index, "recorded_at": _stamp(at)}
        t0 = time.perf_counter()
        r = c.post("/api/v1/telemetry", json=body, headers={"X-Node-Key": k} if k else {})
        return r, (time.perf_counter() - t0) * 1000

    # SO1: the telemetry contract ---------------------------------------------------------------------------
    lat, codes = [], []
    for i in range(60):
        r, ms = post("NODE-JUBA-SORG-001", 40.0, 30.0, 60.0, now - timedelta(minutes=2 * (i + 1)))
        lat.append(ms)
        codes.append(r.status_code)
    p95 = sorted(lat)[int(len(lat) * 0.95) - 1]
    check("SO1", "60 valid readings", "all answered 201", f"{codes.count(201)} of 60 answered 201", codes.count(201) == 60)
    check("SO1", "Ingest speed (in-process)", "median under 200 ms", f"median {statistics.median(lat):.1f} ms, 95th percentile {p95:.1f} ms", statistics.median(lat) < 200)
    bad = {
        "moisture 140 (out of range)": post("NODE-JUBA-SORG-001", 140.0, 30.0, 60.0, now - timedelta(minutes=300))[0].status_code,
        "unknown device": post("NODE-NOPE-999", 40.0, 30.0, 60.0, now - timedelta(minutes=301))[0].status_code,
        "wrong key": post("NODE-JUBA-SORG-001", 40.0, 30.0, 60.0, now - timedelta(minutes=302), key="wrong")[0].status_code,
        "no key": post("NODE-JUBA-SORG-001", 40.0, 30.0, 60.0, now - timedelta(minutes=303), key=None)[0].status_code,
    }
    check("SO1", "Bad requests refused", "422, 401, 401, 401", ", ".join(str(v) for v in bad.values()), list(bad.values()) == [422, 401, 401, 401])
    logged = conn.execute("SELECT COUNT(*) FROM ingest_rejections").fetchone()[0]
    check("SO1", "Refusals are logged", "4 rows in ingest_rejections", f"{logged} rows", logged == 4)

    # SO2 + SO3: Juba dry-down -> rule -> SMS -> audit ---------------------------------------------------------
    rec.sent.clear()
    before = conn.execute("SELECT COUNT(*) FROM sms_messages").fetchone()[0]
    for i, m in enumerate([30, 24, 19.5, 17, 14, 11]):
        post("NODE-JUBA-SORG-001", float(m), 30.0, 60.0, now + timedelta(seconds=i + 1 - 600))  # recent, ascending
    limit = conn.execute("SELECT r.threshold FROM alert_rules r JOIN crops c ON c.crop_id = r.crop_id WHERE c.crop_code = 'SORGHUM' AND r.metric = 'SOIL_MOISTURE'").fetchone()[0]
    moisture_texts = [b for _, b in rec.sent if "Soil moisture" in b]
    check("SO2", "Juba sorghum dry-down", f"one moisture text when moisture falls below {limit:g}%, then none (24-hour cooldown)", f"{len(moisture_texts)} text(s)", len(moisture_texts) == 1)
    body = moisture_texts[0] if moisture_texts else ""
    check("SO2", "Text matches the rule table", "KILIMOSMART: Soil moisture low (19.5%). Irrigate or mulch if water is available. Reply not required.", body,
          body == "KILIMOSMART: Soil moisture low (19.5%). Irrigate or mulch if water is available. Reply not required.")
    rows_sms = conn.execute("SELECT COUNT(*) FROM sms_messages").fetchone()[0] - before
    listed = c.get("/api/v1/sms", headers=admin).json()
    check("SO3", "Every alert has an SMS row", f"{len(rec.sent)} messages sent = {len(rec.sent)} rows", f"{rows_sms} rows; the admin log lists {len(listed)}", rows_sms == len(rec.sent) and len(listed) >= rows_sms)

    rec.sent.clear()
    post("NODE-BOR-SORG-001", 19.5, 30.0, 60.0, now - timedelta(minutes=4))   # a different farmer and county, the same crop and value
    twin = [b for _, b in rec.sent if "Soil moisture" in b]
    check("SO2", "Same input, same output", "a Bor sorghum node at 19.5% gets exactly the same text", twin[0] if twin else "no text", bool(twin) and twin[0] == body)

    # Bor heat spike ----------------------------------------------------------------------------------------------
    rec.sent.clear()
    r, _ = post("NODE-BOR-GNUT-001", 40.0, 41.0, 60.0, now - timedelta(minutes=5))
    heat = [b for _, b in rec.sent if "temperature" in b.lower()]
    check("SO2", "Bor groundnut heat spike (41 °C)", "one high-temperature text", f"{len(heat)} text(s): {heat[0] if heat else '-'}", len(heat) == 1)

    # SO4: listings and buyer view --------------------------------------------------------------------------------
    created = c.post("/api/v1/listings", json={"crop_code": "SORGHUM", "volume_kg": 1500, "asking_price_ssp_per_kg": 830}, headers=juba)
    seen = c.get("/api/v1/listings?county_name=Juba&crop_code=SORGHUM", headers=buyer).json()
    leaks = [k for row in seen for k in row if k in ("farmer_id", "farmer_name", "phone_number")]
    check("SO4", "Operator posts a listing", "201 Created", str(created.status_code), created.status_code == 201)
    check("SO4", "Buyer filters by county and crop", "the new listing appears", f"{len(seen)} listing(s), newest {seen[0]['volume_kg'] if seen else '-'} kg", any(x["volume_kg"] == 1500 for x in seen))
    check("SO4", "Buyer sees no farmer details", "no farmer id, name or phone in the response", "none found" if not leaks else f"leaked: {leaks}", not leaks)
    check("SO4", "Buyer cannot read rules or farmers", "403, 403", f"{c.get('/api/v1/rules', headers=buyer).status_code}, {c.get('/api/v1/farmers', headers=buyer).status_code}",
          c.get("/api/v1/rules", headers=buyer).status_code == 403 and c.get("/api/v1/farmers", headers=buyer).status_code == 403)

    # SO5: data and security -----------------------------------------------------------------------------------------
    import sqlite3
    try:
        conn.execute("INSERT INTO farmers(cooperative_id, full_name, phone_number, created_by_user_id) VALUES (999, 'Nobody', '+211900099999', 1)")
        fk = "accepted"
    except sqlite3.IntegrityError:
        fk = "refused"
    conn.rollback()  # the refused insert opened a transaction; release it so the API can write
    check("SO5", "Foreign keys enforced", "a farmer in a missing cooperative is refused", fk, fk == "refused")
    hashes = [r[0] for r in conn.execute("SELECT password_hash FROM users")]
    check("SO5", "Passwords stored as bcrypt", "every hash starts with $2", f"{sum(h.startswith('$2') for h in hashes)} of {len(hashes)}", all(h.startswith("$2") for h in hashes))
    me = c.get("/api/v1/auth/me", headers=admin).text + c.get("/api/v1/admin/users", headers=admin).text
    check("SO5", "Hashes never returned", "no password_hash in any account response", "none found" if "password_hash" not in me and "$2b$" not in me else "FOUND", "password_hash" not in me and "$2b$" not in me)
    tables = conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").fetchone()[0]
    check("SO5", "Schema size", "36 tables created", f"{tables} tables", tables == 36)

    # Extensions: field reports, stations, call list, lots ------------------------------------------------------------------
    fid = conn.execute("SELECT farmer_id FROM farmers ORDER BY farmer_id LIMIT 1").fetchone()[0]
    post("NODE-JUBA-SORG-001", 28.0, 30.0, 60.0, now - timedelta(minutes=1))
    c.post("/api/v1/field-reports", json={"farmer_id": fid, "moisture_percentage": 25}, headers=juba)
    rep = c.get("/api/v1/field-reports", headers=juba).json()
    check("Ext", "Field report compared with node", "difference recorded against the nearest node reading", f"{rep['summary']['compared']} compared, mean difference {rep['summary']['mean_absolute_difference']}", rep["summary"]["compared"] >= 1)
    a = conn.execute("SELECT listing_id FROM market_listings WHERE status = 'AVAILABLE' AND cooperative_id = 1 AND crop_id = (SELECT crop_id FROM crops WHERE crop_code = 'SORGHUM') ORDER BY listing_id").fetchall()
    lot = c.post("/api/v1/lots", json={"crop_code": "SORGHUM", "title": "Scenario lot", "listing_ids": [x[0] for x in a[:2]]}, headers=juba).json()
    res = c.post(f"/api/v1/lots/{lot['lot_id']}/reservations", json={"volume_kg": 500}, headers=buyer)
    check("Ext", "Lot and reservation", "reservation holds 500 kg; remaining drops by 500", f"{res.status_code}; remaining {c.get('/api/v1/lots', headers=buyer).json()[0]['remaining_kg']:g} of {lot['total_kg']:g} kg",
          res.status_code == 201 and c.get("/api/v1/lots", headers=buyer).json()[0]["remaining_kg"] == lot["total_kg"] - 500)
    conn.close()
    return {"generated_at": _stamp(datetime.now(timezone.utc)), "rows": rows, "passed": sum(r["result"] == "PASS" for r in rows), "total": len(rows)}


def to_markdown(report: dict) -> str:
    lines = ["# Scenario results", "", f"Generated {report['generated_at']} on a fresh, seeded, throw-away database.",
             "Timings are in-process (no network), so they measure the software only.", "",
             f"**{report['passed']} of {report['total']} checks passed.**", "",
             "| Objective | Scenario | Expected | Observed | Result |", "|---|---|---|---|---|"]
    for r in report["rows"]:
        cell = lambda s: str(s).replace("|", "\\|")  # noqa: E731
        lines.append(f"| {r['objective']} | {cell(r['scenario'])} | {cell(r['expected'])} | {cell(r['observed'])} | {r['result']} |")
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--no-write", action="store_true", help="do not write docs/scenario-results.md")
    args = ap.parse_args()
    report = run()
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(to_markdown(report))
    if not args.no_write:
        out = ROOT / "docs" / "scenario-results.md"
        out.parent.mkdir(exist_ok=True)
        out.write_text(to_markdown(report), encoding="utf-8")
    return 0 if report["passed"] == report["total"] else 1


if __name__ == "__main__":
    sys.exit(main())
