# KilimoSmart back end

Python 3.12, FastAPI, Pydantic v2, SQLite with explicit parameterised SQL (no ORM), bcrypt, PyJWT.

## Setup

See the root `README.md`. Short version:

```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env     # then set JWT_SECRET
python -m scripts.init_db
python -m scripts.seed_data    # safe to run again
python -m scripts.demo_fill    # optional: synthetic demonstration records
uvicorn app.main:app --reload --port 8000
pytest
```

## Notes

- `schema.sql` defines 36 tables in Third Normal Form. County is reached through `cooperatives`, never stored on farmers or listings.
- Passwords use bcrypt. Node keys are long random strings, stored as SHA-256 hashes in `sensor_nodes.node_key_hash`.
- Seed people, phone numbers and cooperatives are synthetic. Arabic text is standard Arabic and has not yet been reviewed by a native speaker.
- Every login failure returns the same message, and unknown emails cost the same time as wrong passwords.
- `app/security/passwords.py` and `tokens.py` are named to avoid shadowing the `bcrypt` and `jwt` packages.

## Main endpoints (full list at `/docs` when the server runs)

Operators only ever see their own cooperative's records. Administrators see everything. Buyers see only the listings endpoints, in a smaller shape with no farmer data.

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/health` | anyone |
| POST | `/api/v1/auth/login`, `/api/v1/auth/register` | anyone |
| GET | `/api/v1/auth/me` | signed in |
| POST | `/api/v1/telemetry` | a field node, with its `X-Node-Key` header |
| GET, POST | `/api/v1/farmers` | operator, admin |
| PATCH, DELETE | `/api/v1/farmers/{id}` | operator, admin |
| GET, POST | `/api/v1/nodes` | operator, admin |
| PATCH, DELETE | `/api/v1/nodes/{id}` | operator, admin |
| POST | `/api/v1/nodes/{id}/rotate-key` | operator, admin |
| GET | `/api/v1/nodes/{id}/readings` | operator, admin |
| GET | `/api/v1/listings`, `/api/v1/listings/summary` | operator, admin, buyer |
| POST, PATCH, DELETE | `/api/v1/listings`, `/api/v1/listings/{id}` | operator, admin |
| GET | `/api/v1/rules`, `/api/v1/rules/templates` | operator, admin |
| POST, PATCH | `/api/v1/rules`, `/api/v1/rules/{id}` | admin |
| GET | `/api/v1/sms`, `/api/v1/overview` | operator, admin |
| GET | `/api/v1/rejections` | admin |
| GET | `/api/v1/crops`, `/api/v1/regions` | signed in |
| GET | `/api/v1/cooperatives` | operator, admin |
| GET, POST, DELETE | `/api/v1/admin/access-requests...` | admin |
| GET | `/api/v1/admin/audit` | admin |
| POST | `/api/v1/nodes/{id}/drill`, GET `/api/v1/nodes/drill/scenarios` | operator, admin |
| GET | `/api/v1/listings/price-trend` | operator, admin, buyer |
| POST | `/api/v1/listings/{id}/inquiries` | buyer |
| GET | `/api/v1/inquiries` | operator, admin, buyer (each sees their own scope) |
| PATCH | `/api/v1/inquiries/{id}` | operator, admin |

## Validation

Every body is checked by a strict Pydantic model (unknown fields are refused). A failed check returns status 422 with one plain sentence per field, for example `{"fields": {"phone_number": "Use +211 followed by 9 digits, with no spaces."}}`, which the forms show next to the field. Conflicts (a duplicate phone number or device ID) return 409. Records are never deleted while other records depend on them.

## Telemetry, alerts and SMS

A node posts `{device_uid, soil_moisture_percentage, ambient_temperature_c, agronomic_index, recorded_at}` to `POST /api/v1/telemetry` with its secret in an `X-Node-Key` header. The body is checked strictly (numbers must be numbers, the time needs a zone, unknown fields are refused). A reading is refused, and the reason logged for administrators, when:

| Answer | Why |
|---|---|
| 401 | key missing, key wrong, or device unknown (the reply is identical, so it cannot be used to find device IDs) |
| 403 | the node has been set inactive |
| 413 | body over 4 KB |
| 422 | a value is out of range or malformed, or the time is more than 5 minutes ahead or 30 days old |
| 409 | the node already sent a reading for that time |

An accepted reading is stored, then the rule engine compares it with the active rules for the node's crop. When a rule fires and the same rule has not already alerted that node within `ALERT_COOLDOWN_HOURS` (default 24, measured on reading time), an alert event and a QUEUED SMS are recorded first, and only then is the message sent. A failed send leaves the alert on record with status FAILED and the reason; it never makes the node's request fail. Messages use the farmer's language only when a reviewed template exists, so a template still marked as a placeholder is never sent. Text is cut to 160 characters.

`SMS_PROVIDER=LOG` (default) writes each message to `SMS_LOG_PATH`. `SMS_PROVIDER=AFRICAS_TALKING` calls the Africa's Talking messaging API (the sandbox unless `AFRICASTALKING_SANDBOX=false`). The sandbox only simulates delivery, and the provider has been tested against simulated gateway replies, not yet against the live sandbox.

The simulator, `python -m scripts.simulate_fields --help`, posts through this same endpoint, so the rest of the system cannot tell it from hardware.

## Accounts and registration

- **Farmers never register.** An operator adds them, and they only receive SMS.
- **Operators and administrators are created by an administrator** (seed data for now). Nobody can self-register into those roles, because an operator can see farmers' phone numbers.
- **Buyers request access** on `/register`. The account is created inactive (`users.is_active = 0`) and an administrator approves or rejects it on the Access requests page.
- The role is never read from the request, and the reply is identical whether or not the email already exists, so the form cannot be used to discover who has an account.
- A correct password on an inactive account gets "not active yet". A wrong password always gets the same generic message.

## Security controls (Weeks 8-9)

| Control | Where | Behaviour |
|---|---|---|
| Password hashing | `security/passwords.py` | bcrypt, 12 rounds (`BCRYPT_ROUNDS`); passwords over 72 bytes are refused, never silently cut |
| Sign-in lock | `routers/auth.py`, `security/rate_limit.py` | 5 wrong passwords per address and account (`LOGIN_MAX_FAILURES`) inside 15 minutes (`LOGIN_WINDOW_MINUTES`) gives 429 with `Retry-After`. A locked account is refused before the password is checked. 20 failures from one address across all accounts (`LOGIN_IP_MAX_FAILURES`) locks that address. A good sign-in resets the account count |
| Access-request limit | `routers/auth.py` | 5 requests per address per hour (`REGISTER_MAX_PER_HOUR`); duplicates count like new emails, so nothing leaks |
| Ingest flood limit | `routers/telemetry.py` | 30 refused readings per address per minute (`INGEST_REJECT_MAX_PER_MINUTE`), then 429 without writing to the rejection log. Good readings and repeats (409) do not count |
| Password rules | `schemas/user.py` | at least 10 characters, not containing the email, not on a short list of common passwords (NIST SP 800-63B) |
| Response headers | `security/headers.py` | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a restrictive `Permissions-Policy`, and `Cache-Control: no-store` on every `/api/` response |
| Audit trail | logger `kilimosmart.security` | `login_ok`, `login_failed`, `login_locked`, `register_requested`, `access_approved`, `access_rejected`, `ingest_limited`. Passwords and keys are never logged |

The counters live in the memory of one server process. They reset on restart and are not shared between processes, which is enough for this single-server prototype. The address used is the direct peer address; `X-Forwarded-For` is not trusted because any client can forge it, so behind a reverse proxy this needs configuring.

## Reports (Weeks 10-11)

Staff only (operator or admin). Operators see their own cooperative; admins see all.

| Endpoint | What it returns |
|---|---|
| `GET /api/v1/reports/summary?days=30` | Totals, a "needs attention" list, alerts by county/crop/severity, SMS delivery, readings, field nodes (silent after 24 hours), farmers with most alerts, harvest by county/crop/status, and (admin only) refused readings by reason |
| `GET /api/v1/reports/alerts.csv?days=30` | The alert log as a CSV file. No phone numbers. Cells that start with `=`, `+`, `-` or `@` are prefixed so a spreadsheet will not run them as formulas |

`days` is 1 to 365. The page is at `/app/reports`.

## Drills, inquiries, audit trail and price trend (Week 12)

- **Field drill.** `POST /api/v1/nodes/{id}/drill` with `{"scenario": "NORMAL" | "DRY_SPELL" | "HEAT_WAVE" | "LOW_NUTRIENTS"}` stores one simulated reading chosen from the crop's own active rules, then runs it through the same code as a real reading (rules, cooldown, SMS). The answer says what was saved, which alerts were sent, and how many were held back by the cooldown. With `SMS_PROVIDER=AFRICAS_TALKING` a drill texts the farmer's real phone, so use it only on demonstration farmers.
- **Buyer inquiries.** A buyer asks about one available listing (`buyer_inquiries`, table 14). The cooperative sees the buyer's name and email and replies by email; the system sends no email. A buyer never sees farmers or phone numbers. At most 3 unanswered questions per buyer per listing. A listing with inquiries cannot be deleted, only withdrawn.
- **Audit trail.** The existing `kilimosmart.security` log lines are also stored in `audit_log` (table 15) by `app/services/audit_db.py`, newest 5,000 kept, and read by admins at `GET /api/v1/admin/audit` and `/app/audit`. New events: `drill_run`, `node_key_rotated`, `rule_created`, `rule_updated`, `inquiry_sent`, `inquiry_handled`. Passwords, tokens and node keys are never written.
- **Price trend.** `GET /api/v1/listings/price-trend?days=90` returns the volume-weighted average asking price per crop per day listings were posted, market-wide and anonymous. Sold and withdrawn listings count. A listing's price is stored once, so an edited price counts at its current value. For a demonstration chart run `python -m scripts.seed_price_history` (invented, back-dated listings; not real market data).
- **Existing databases** gain the two new tables when the API starts (`init_schema` runs at startup and only creates what is missing), or run `python -m scripts.init_db`.

## Known gaps

No email verification, so a buyer request is only checked by an administrator. `users` has no `created_at`, so the Access requests list cannot show when a request was made. Tokens cannot be revoked before they expire (24 hours), except that switching an account off stops its token working at once.

## Season calendar, farmer questions, pulse and assistant (Week 13)
- **Season calendar** (`season_tasks`, table 16). An operator plans an advisory text for one crop with a date. Nothing is sent until the operator chooses Send now, which texts every farmer in the cooperative with an active node growing that crop. Sent reminders cannot be edited or deleted. Every text is recorded in `advisory_messages` (table 18).
- **Farmer questions** (`farmer_questions`, table 17). Staff log a question a farmer asked by text or phone and answer it by SMS. Questions open for over 24 hours are flagged.
- **Pulse.** `GET /api/v1/pulse` counts what needs attention (late questions, overdue reminders, new buyer inquiries, silent nodes, critical alerts in 7 days).
- **Assistant.** `POST /api/v1/assistant` is a rule-based helper, not a language model. It runs fixed read-only lookups scoped to the user's cooperative and refuses farming advice, pointing staff to the question inbox. Buyers only get stock and price answers.
- The system never writes agronomic advice. Every word that reaches a farmer was typed by a person.

| Method | Path | Who |
|---|---|---|
| GET, POST | `/api/v1/season-tasks` | operator, admin |
| PATCH, DELETE | `/api/v1/season-tasks/{id}` | operator, admin |
| GET | `/api/v1/season-tasks/{id}/recipients` | operator, admin |
| POST | `/api/v1/season-tasks/{id}/send` | operator, admin |
| GET, POST | `/api/v1/questions` | operator, admin |
| POST | `/api/v1/questions/{id}/answer` | operator, admin |
| GET | `/api/v1/pulse` | operator, admin |
| POST | `/api/v1/assistant` | operator, admin, buyer |


## Field, outcome and market additions (November 2026)

Fourteen additions are listed against the objectives in `docs/FEATURE-MAP.md`; the five-minute demonstration is in `docs/DEMO-SCRIPT.md`. New tables: `field_reports`, `node_farmers`, `crop_stages`, `plantings`, `rule_stage_overrides`, `call_tasks`, `outbound_texts`, `review_sessions`, `review_answers`, `lots`, `lot_items`, `reservations`. New columns on existing tables are added to an existing database when the API starts (`upgrade_columns`), so no data is lost. Run `python -m scripts.run_scenarios` to regenerate `docs/scenario-results.md`.

Inbound texts now understand `1` or `OK` (acted), `2` or `NO` (could not), `SOIL DRY|WET|FINE|<number>`, `WEEKLY` and `WEEKLYOFF`, in English and Arabic. `POST /api/v1/sms/delivery` takes delivery reports from the gateway and needs the same secret header as the inbound endpoint.
