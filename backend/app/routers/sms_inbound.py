"""Inbound SMS: a farmer texts the system. A few fixed words get an automatic reply; anything else is a question.

OK, YES or 1    confirms the farmer's latest alert (shown to the cooperative as "confirmed").
PRICE           replies with the average asking price of listings in the farmer's county, from real listings.
HELP            replies with the list of words.
STOP / START    turns texts from KilimoSmart off or on for that number. Every outbound path honours it.
Anything else   is logged as a question for the cooperative to answer.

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
from app.services.sms import SmsProvider, get_sms_provider

router = APIRouter(prefix="/api/v1/sms", tags=["sms"])
audit = logging.getLogger("kilimosmart.security")
_PHONE = re.compile(r"^\+\d{8,15}$")
DUPLICATE_WINDOW_MINUTES = 10  # gateways retry; the same text from the same farmer in this window is one question


ACK_WINDOW_HOURS = 48


def _reply(provider: SmsProvider, phone: str, body: str) -> None:
    try:
        provider.send(phone, body)
    except Exception:  # an automatic reply must never make the gateway retry the inbound text
        audit.warning("inbound_sms_reply_failed")


def _ok(conn: sqlite3.Connection, farmer: sqlite3.Row) -> str | None:
    row = conn.execute(
        "SELECT e.event_id FROM alert_events e JOIN sms_messages s ON s.event_id = e.event_id AND s.status = 'SENT' "
        "WHERE e.farmer_id = ? AND e.created_at >= datetime('now', ?) "
        "AND NOT EXISTS (SELECT 1 FROM alert_acknowledgements a WHERE a.event_id = e.event_id) ORDER BY e.event_id DESC LIMIT 1",
        (farmer["farmer_id"], f"-{ACK_WINDOW_HOURS} hours")).fetchone()
    if row is None:
        return "KILIMOSMART: Thank you. There is no recent alert waiting for a reply. Text HELP for the words we understand."
    conn.execute("INSERT INTO alert_acknowledgements(event_id, farmer_id) VALUES (?, ?)", (row["event_id"], farmer["farmer_id"]))
    audit.info("alert_acknowledged event=%s farmer=%s", row["event_id"], farmer["farmer_id"])
    return "KILIMOSMART: Thank you, we have noted that you got the alert."


def _price(conn: sqlite3.Connection, farmer: sqlite3.Row) -> str:
    rows = conn.execute(
        "SELECT cr.crop_name, COUNT(*) AS n, SUM(l.volume_kg * l.asking_price_ssp_per_kg) / SUM(l.volume_kg) AS avg "
        "FROM market_listings l JOIN crops cr ON cr.crop_id = l.crop_id JOIN cooperatives c ON c.cooperative_id = l.cooperative_id "
        "WHERE l.status = 'AVAILABLE' AND c.region_id = (SELECT c2.region_id FROM cooperatives c2 WHERE c2.cooperative_id = ?) "
        "GROUP BY cr.crop_id ORDER BY cr.crop_name", (farmer["cooperative_id"],)).fetchall()
    if not rows:
        return "KILIMOSMART: No produce is listed for sale in your county right now. Ask your cooperative."
    parts = "; ".join(f"{r['crop_name']} {r['avg']:,.0f} SSP/kg ({r['n']} listing{'s' if r['n'] != 1 else ''})" for r in rows)
    return f"KILIMOSMART: Average asking prices in your county: {parts}. Asking prices, not sale prices."


def _help(conn: sqlite3.Connection, farmer: sqlite3.Row) -> str:
    return "KILIMOSMART: OK confirms an alert. PRICE shows market prices. STOP stops our texts. START turns them on. Any other text goes to your cooperative."


def _stop(conn: sqlite3.Connection, farmer: sqlite3.Row) -> str:
    conn.execute("INSERT OR IGNORE INTO sms_optouts(farmer_id) VALUES (?)", (farmer["farmer_id"],))
    audit.info("sms_opt_out farmer=%s", farmer["farmer_id"])
    return "KILIMOSMART: You will get no more texts from us. Text START to turn them on again."


def _start(conn: sqlite3.Connection, farmer: sqlite3.Row) -> str:
    conn.execute("DELETE FROM sms_optouts WHERE farmer_id = ?", (farmer["farmer_id"],))
    audit.info("sms_opt_in farmer=%s", farmer["farmer_id"])
    return "KILIMOSMART: Texts are on again. Text HELP to see what you can send us."


KEYWORDS = {"ok": _ok, "yes": _ok, "1": _ok, "price": _price, "prices": _price, "help": _help, "stop": _stop, "unsubscribe": _stop, "start": _start}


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
async def inbound(request: Request, conn: sqlite3.Connection = Depends(get_db), provider: SmsProvider = Depends(get_sms_provider)) -> dict:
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
    word = re.sub(r"[^a-z0-9]", "", text.lower())
    if word in KEYWORDS:
        reply = KEYWORDS[word](conn, farmer)
        conn.commit()
        if reply:
            _reply(provider, phone, reply)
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
