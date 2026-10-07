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

## Accounts and registration

- **Farmers never register.** An operator adds them, and they only receive SMS.
- **Operators and administrators are created by an administrator** (seed data for now). Nobody can self-register into those roles, because an operator can see farmers' phone numbers.
- **Buyers request access** on `/register`. The account is created inactive (`users.is_active = 0`) and an administrator approves or rejects it on the Access requests page.
- The role is never read from the request, and the reply is identical whether or not the email already exists, so the form cannot be used to discover who has an account.
- A correct password on an inactive account gets "not active yet". A wrong password always gets the same generic message.

## Known gaps (planned for Weeks 8-9)

No email verification, no rate limiting on login or registration, and `users` has no `created_at`, so the Access requests list cannot show when a request was made.
