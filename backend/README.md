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
uvicorn app.main:app --reload --port 8000
pytest
```

## Notes

- `schema.sql` defines 13 tables in Third Normal Form. County is reached through `cooperatives`, never stored on farmers or listings.
- Passwords use bcrypt. Node keys are long random strings, stored as SHA-256 hashes in `sensor_nodes.node_key_hash`.
- Seed people, phone numbers and cooperatives are synthetic. The Juba Arabic template is a marked placeholder awaiting a fluent speaker.
- Every login failure returns the same message, and unknown emails cost the same time as wrong passwords.
- `app/security/passwords.py` and `tokens.py` are named to avoid shadowing the `bcrypt` and `jwt` packages.

## Endpoints so far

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

## Known gaps (planned for Weeks 8-9)

The ingest endpoint has no rate limit, so an unauthenticated caller could fill the rejection log. No email verification, no rate limiting on login or registration, and `users` has no `created_at`, so the Access requests list cannot show when a request was made.
