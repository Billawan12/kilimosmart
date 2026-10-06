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

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/health` | none |
| POST | `/api/v1/auth/login` | none |
| POST | `/api/v1/auth/register` | none (creates an inactive buyer) |
| GET | `/api/v1/auth/me` | Bearer token |
| GET | `/api/v1/admin/access-requests` | Admin |
| POST | `/api/v1/admin/access-requests/{id}/approve` | Admin |
| DELETE | `/api/v1/admin/access-requests/{id}` | Admin |

## Accounts and registration

- **Farmers never register.** An operator adds them, and they only receive SMS.
- **Operators and administrators are created by an administrator** (seed data for now). Nobody can self-register into those roles, because an operator can see farmers' phone numbers.
- **Buyers request access** on `/register`. The account is created inactive (`users.is_active = 0`) and an administrator approves or rejects it on the Access requests page.
- The role is never read from the request, and the reply is identical whether or not the email already exists, so the form cannot be used to discover who has an account.
- A correct password on an inactive account gets "not active yet". A wrong password always gets the same generic message.

## Known gaps (planned for Weeks 8-9)

No email verification, no rate limiting on login or registration, and `users` has no `created_at`, so the Access requests list cannot show when a request was made.
