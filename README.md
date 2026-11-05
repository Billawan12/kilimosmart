# KilimoSmart

An SMS-first agricultural advisory and cooperative market-aggregation platform with **simulated** field telemetry for smallholder farmers in Juba and Bor counties, South Sudan.

SWE 4900A Final-Term Project, United States International University-Africa, Fall 2026.
Student: Madut Chan (671336). Supervisor: Dr. Collins Oduor. Programme: BSc. Software Engineering.

> Telemetry in this project is simulated. There are no physical sensors and no live paid SMS.

## What it does

A Python simulator posts soil moisture, temperature and an agronomic index to a FastAPI back end. A rule engine compares each reading with crop thresholds and sends the farmer a short SMS. Cooperative operators register farmers and post pooled crop listings on a web dashboard, and buyers filter available volume by county and crop. Farmers never log in.

## Repository layout

| Folder | Contents |
|---|---|
| `backend/` | FastAPI app, `schema.sql` (36 tables, 3NF), seed and init scripts, pytest tests |
| `frontend/` | React, Vite and Tailwind: public landing page, sign-in, operator and buyer dashboards |
| `docs/` | Wireframes, design tokens, Git workflow |

## Run it locally

You need Python 3.12, Node.js 20 or newer, and Git.

**Back end** (from the `backend` folder):

```bash
python -m venv .venv
# Windows PowerShell:  .venv\Scripts\Activate.ps1      macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # Windows: copy .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"   # paste the output as JWT_SECRET in .env
python -m scripts.init_db
python -m scripts.seed_data
uvicorn app.main:app --reload --port 8000
```

API documentation opens at http://localhost:8000/docs. Run the tests with `pytest`.

**Front end** (from the `frontend` folder, in a second terminal):

```bash
npm install
npm run dev
```

Open http://localhost:5173. Demo accounts are listed on the sign-in page in development. The password is `SEED_PASSWORD` in `backend/.env`.

## Status

| Weeks | Focus | State |
|---|---|---|
| 1-2 | Chapter 1, schema, repo, interface shell, landing page, sign-in, buyer registration | Done |
| 3-4 | Validation, farmer, node, listing and rule management, live pages, per-cooperative access | Done |
| 5-6 | Vertical slice: simulator, telemetry ingest, rule engine, SMS | Done (sandbox gateway not yet tried live) |

Every page reads and writes real records through the API, and the alert path works from end to end.

## See the alert path work (three terminals)

```
# 1  back end                                   2  front end
cd backend && source .venv/bin/activate         cd frontend && npm run dev
python -m scripts.seed_data
uvicorn app.main:app --reload --port 8000

# 3  the simulator posts a drying-out field to the sorghum node in Juba
cd backend && source .venv/bin/activate
python -m scripts.simulate_fields --scenario dry-down --device NODE-JUBA-SORG-001 --key dev-key-juba-sorg-001
```

Then sign in as `operator.juba@kilimosmart.example` and open **SMS log**, **Field nodes** (click Readings for the chart) and **Overview**. Messages are written to `backend/sms_outbox.log` unless you set up the Africa's Talking sandbox in `backend/.env`. Run `python -m scripts.simulate_fields --list` for the other scenarios (`heat-spike`, `nutrient-low`, `recovery`, `bad-data`).

A second run of the same scenario shows no new alert, because the same rule does not text the same node again for 24 hours. To repeat the demo, delete `backend/kilimosmart.db` and run the seed again, or set `ALERT_COOLDOWN_HOURS=0` in `.env` for demonstrations only.

The four demo nodes use **development-only keys** that are written in the seed script. Never use them anywhere shared: give real nodes keys from the Field nodes page, which shows each key once.

## Honest limits

Simulated telemetry cannot prove field reliability. Sandbox SMS does not prove carrier delivery. Alert thresholds are starting values from extension guidance and are not certified. Results are software verification, not a field trial.
