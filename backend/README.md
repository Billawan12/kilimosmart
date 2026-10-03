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
| GET | `/api/v1/auth/me` | Bearer token |
