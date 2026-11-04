"""Inbound SMS: a farmer texts a question and it appears in the cooperative's question inbox.

The SMS gateway (Africa's Talking) calls this endpoint when a farmer's text arrives. The call is accepted
only with the shared secret in the X-Gateway-Secret header. The system gives no advice of its own: the text
is logged as a question, and a person at the cooperative answers it.
"""
import hmac
import logging
import re
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.config import get_settings
from app.database import get_db

router = APIRouter(prefix="/api/v1/sms", tags=["sms"])
audit = logging.getLogger("kilimosmart.security")
_PHONE = re.compile(r"^\+\d{8,15}$")
DUPLICATE_WINDOW_MINUTES = 10  # gateways retry; the same text from the same farmer in this window is one question


async def _read(request: Request) -> dict:
    ctype = request.headers.get("content-type", "")
    try:
        if "json" in ctype:
            data = await request.json()
        else:  # Africa's Talking posts a form
            data = dict(await request.form())
    except Exception:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Could not read the message.")
    return data if isinstance(data, dict) else {}


@router.post("/inbound")
async def inbound(request: Request, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    secret = get_settings().sms_inbound_secret
    if not secret:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found.")  # switched off: the endpoint does not exist
    given = request.headers.get("x-gateway-secret", "")
    if not hmac.compare_digest(given.encode(), secret.encode()):
        audit.warning("inbound_sms_refused ip=%s", request.client.host if request.client else "unknown")
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not allowed.")
    data = await _read(request)
    phone = str(data.get("from", "")).replace(" ", "")
    text = " ".join(str(data.get("text", "")).split())[:500]
    if not _PHONE.match(phone) or not text:
        raise HTTPException(422, "A sender number and some text are needed.")
    farmer = conn.execute("SELECT farmer_id, cooperative_id FROM farmers WHERE phone_number = ?", (phone,)).fetchone()
    # The reply never says whether the number is known, so the endpoint cannot be used to find out who is registered.
    if farmer is None:
        audit.info("inbound_sms_unknown_number")
        return {"status": "received"}
    dup = conn.execute(
        "SELECT 1 FROM farmer_questions WHERE farmer_id = ? AND question = ? AND created_at > datetime('now', ?)",
        (farmer["farmer_id"], text, f"-{DUPLICATE_WINDOW_MINUTES} minutes")).fetchone()
    if dup is None:
        cur = conn.execute("INSERT INTO farmer_questions(cooperative_id, farmer_id, question) VALUES (?, ?, ?)",
                           (farmer["cooperative_id"], farmer["farmer_id"], text))
        conn.commit()
        audit.info("inbound_sms_logged question=%s farmer=%s", cur.lastrowid, farmer["farmer_id"])
    return {"status": "received"}
