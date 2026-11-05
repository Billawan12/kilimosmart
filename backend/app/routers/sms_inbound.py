"""Inbound SMS: a farmer texts the system. A few fixed words get an automatic reply; anything else is a question.

Words are read in English or Modern Standard Arabic (نعم, سعر, مساعدة, إيقاف, ابدأ) and the reply comes back
in the language the farmer used or chose.

OK, YES or 1    says the farmer acted on their latest alert. 2 or NO says they could not. Both are shown to the cooperative.
SOIL DRY/WET/FINE (or SOIL and a moisture number) is a field report for the cooperative. It never sends an alert by itself.
WEEKLY / WEEKLY OFF  turns the Monday price text on or off.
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
from datetime import datetime, timezone
import re
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.config import get_settings
from app.database import get_db
from app.services.sms import SmsProvider, get_sms_provider
from app.services.soil_reports import farmer_crops, needs_attention, parse_soil, save_report

router = APIRouter(prefix="/api/v1/sms", tags=["sms"])
audit = logging.getLogger("kilimosmart.security")
_PHONE = re.compile(r"^\+\d{8,15}$")
DUPLICATE_WINDOW_MINUTES = 10  # gateways retry; the same text from the same farmer in this window is one question


ACK_WINDOW_HOURS = 48

# Every automatic reply in both languages. Arabic is Modern Standard Arabic and starts with the Arabic form of the
# name so the whole message reads right to left in the farmer's messaging app.
MSG = {
    "en": {
        "no_alert": "KILIMOSMART: Thank you. There is no recent alert waiting for a reply. Text HELP for the words we understand.",
        "noted": "KILIMOSMART: Thank you, we have noted that you got the alert.",
        "no_listings": "KILIMOSMART: No produce is listed for sale in your county right now. Ask your cooperative.",
        "prices": "KILIMOSMART: Average asking prices in your county: {parts}. Asking prices, not sale prices.",
        "price_part": "{crop} {avg:,.0f} SSP/kg ({n} listing{s})",
        "help": "KILIMOSMART: OK = I did it. 2 = I could not. SOIL DRY, WET or FINE reports your soil. PRICE = prices. STOP or START. Other texts go to your cooperative.",
        "could_not": "KILIMOSMART: Thank you. We have told your cooperative that you could not act on the alert.",
        "soil": "KILIMOSMART: Thank you. We have told your cooperative what you saw in your field.",
        "soil_flag": "KILIMOSMART: Thank you. Your report is below our alert level. Your cooperative has been told and will follow up.",
        "weekly_on": "KILIMOSMART: You will get the market prices every Monday. Text WEEKLY OFF to stop them.",
        "weekly_off": "KILIMOSMART: No more weekly price texts. Text WEEKLY to turn them on again.",
        "stopped": "KILIMOSMART: You will get no more texts from us. Text START to turn them on again.",
        "started": "KILIMOSMART: Texts are on again. Text HELP to see what you can send us.",
    },
    "ar": {
        "no_alert": "كيلموسمارت: شكرًا. لا يوجد تنبيه حديث ينتظر ردًا. أرسل «مساعدة» لمعرفة الكلمات التي نفهمها.",
        "noted": "كيلموسمارت: شكرًا، سجّلنا أنك استلمت التنبيه.",
        "no_listings": "كيلموسمارت: لا يوجد محصول معروض للبيع في منطقتك حاليًا. اسأل تعاونيتك.",
        "prices": "كيلموسمارت: متوسط الأسعار المطلوبة في منطقتك: {parts}. هذه أسعار مطلوبة وليست أسعار بيع.",
        "price_part": "{crop} {avg:,.0f} جنيه للكيلوغرام (عدد العروض: {n})",
        "help": "كيلموسمارت: «نعم» نفّذت. «2» لم أتمكن. «تربة جافة» أو «تربة جيدة» لحال تربتك. «سعر» للأسعار. «إيقاف» أو «ابدأ». غير ذلك يصل لتعاونيتك.",
        "could_not": "كيلموسمارت: شكرًا. أبلغنا تعاونيتك بأنك لم تتمكن من تنفيذ التنبيه.",
        "soil": "كيلموسمارت: شكرًا. أبلغنا تعاونيتك بما رأيته في حقلك.",
        "soil_flag": "كيلموسمارت: شكرًا. تقريرك أقل من مستوى التنبيه لدينا. أبلغنا تعاونيتك وستتابع معك.",
        "weekly_on": "كيلموسمارت: ستصلك أسعار السوق كل يوم اثنين. أرسل «اسبوعي ايقاف» لإيقافها.",
        "weekly_off": "كيلموسمارت: لن تصلك أسعار الأسبوع بعد الآن. أرسل «اسبوعي» لتشغيلها من جديد.",
        "stopped": "كيلموسمارت: لن تصلك رسائل منا بعد الآن. أرسل «ابدأ» لتشغيلها من جديد.",
        "started": "كيلموسمارت: عادت الرسائل. أرسل «مساعدة» لمعرفة ما يمكنك إرساله.",
    },
}
CROP_AR = {"Sorghum": "ذرة رفيعة", "Groundnut": "فول سوداني"}


def _reply(provider: SmsProvider, phone: str, body: str) -> None:
    try:
        provider.send(phone, body)
    except Exception:  # an automatic reply must never make the gateway retry the inbound text
        audit.warning("inbound_sms_reply_failed")


_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
_ARABIC_MARKS = re.compile("[\u064B-\u065F\u0670\u0640]")  # vowel marks and the stretching line
_ARABIC_LETTER = re.compile("[\u0621-\u064A\u0660-\u0669\u06F0-\u06F9]")  # letters or Arabic-form digits


def normalise(text: str) -> str:
    """Reduce a short text to its letters and digits so 'OK', 'ok!', 'نَعَم' and 'نعم.' all match a keyword."""
    t = _ARABIC_MARKS.sub("", text.lower().translate(_ARABIC_DIGITS))
    t = t.translate(str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ة": "ه"}))
    return re.sub("[^a-z0-9\u0621-\u064A]", "", t)


def _record_outcome(conn: sqlite3.Connection, farmer: sqlite3.Row, lang: str, outcome: str) -> str:
    row = conn.execute(
        "SELECT e.event_id FROM alert_events e JOIN sms_messages s ON s.event_id = e.event_id AND s.status = 'SENT' "
        "WHERE e.farmer_id = ? AND e.created_at >= datetime('now', ?) "
        "AND NOT EXISTS (SELECT 1 FROM alert_acknowledgements a WHERE a.event_id = e.event_id) ORDER BY e.event_id DESC LIMIT 1",
        (farmer["farmer_id"], f"-{ACK_WINDOW_HOURS} hours")).fetchone()
    if row is None:
        return MSG[lang]["no_alert"]
    conn.execute("INSERT INTO alert_acknowledgements(event_id, farmer_id, outcome) VALUES (?, ?, ?)", (row["event_id"], farmer["farmer_id"], outcome))
    audit.info("alert_outcome event=%s farmer=%s outcome=%s", row["event_id"], farmer["farmer_id"], outcome)
    return MSG[lang]["noted" if outcome == "ACTED" else "could_not"]


def _ok(conn: sqlite3.Connection, farmer: sqlite3.Row, lang: str) -> str | None:
    return _record_outcome(conn, farmer, lang, "ACTED")


def _could_not(conn: sqlite3.Connection, farmer: sqlite3.Row, lang: str) -> str | None:
    return _record_outcome(conn, farmer, lang, "COULD_NOT")


def _weekly_on(conn: sqlite3.Connection, farmer: sqlite3.Row, lang: str) -> str:
    conn.execute("UPDATE farmers SET weekly_prices = 1 WHERE farmer_id = ?", (farmer["farmer_id"],))
    return MSG[lang]["weekly_on"]


def _weekly_off(conn: sqlite3.Connection, farmer: sqlite3.Row, lang: str) -> str:
    conn.execute("UPDATE farmers SET weekly_prices = 0 WHERE farmer_id = ?", (farmer["farmer_id"],))
    return MSG[lang]["weekly_off"]


def _price(conn: sqlite3.Connection, farmer: sqlite3.Row, lang: str) -> str:
    rows = conn.execute(
        "SELECT cr.crop_name, COUNT(*) AS n, SUM(l.volume_kg * l.asking_price_ssp_per_kg) / SUM(l.volume_kg) AS avg "
        "FROM market_listings l JOIN crops cr ON cr.crop_id = l.crop_id JOIN cooperatives c ON c.cooperative_id = l.cooperative_id "
        "WHERE l.status = 'AVAILABLE' AND c.region_id = (SELECT c2.region_id FROM cooperatives c2 WHERE c2.cooperative_id = ?) "
        "GROUP BY cr.crop_id ORDER BY cr.crop_name", (farmer["cooperative_id"],)).fetchall()
    if not rows:
        return MSG[lang]["no_listings"]
    sep = "؛ " if lang == "ar" else "; "
    parts = sep.join(MSG[lang]["price_part"].format(
        crop=CROP_AR.get(r["crop_name"], r["crop_name"]) if lang == "ar" else r["crop_name"],
        avg=r["avg"], n=r["n"], s="s" if r["n"] != 1 else "") for r in rows)
    return MSG[lang]["prices"].format(parts=parts)


def _help(conn: sqlite3.Connection, farmer: sqlite3.Row, lang: str) -> str:
    return MSG[lang]["help"]


def _stop(conn: sqlite3.Connection, farmer: sqlite3.Row, lang: str) -> str:
    conn.execute("INSERT OR IGNORE INTO sms_optouts(farmer_id) VALUES (?)", (farmer["farmer_id"],))
    audit.info("sms_opt_out farmer=%s", farmer["farmer_id"])
    return MSG[lang]["stopped"]


def _start(conn: sqlite3.Connection, farmer: sqlite3.Row, lang: str) -> str:
    conn.execute("DELETE FROM sms_optouts WHERE farmer_id = ?", (farmer["farmer_id"],))
    # Texting START is the farmer's own consent: record it with the date, so the cooperative can show it.
    conn.execute("UPDATE farmers SET consent_at = datetime('now'), consent_source = 'SMS' WHERE farmer_id = ?", (farmer["farmer_id"],))
    audit.info("sms_opt_in farmer=%s", farmer["farmer_id"])
    return MSG[lang]["started"]


# Words are matched after normalise(): English and Modern Standard Arabic.
KEYWORDS = {}
for _words, _fn in (
    (("ok", "yes", "1", "نعم", "تم", "موافق"), _ok),
    (("2", "no", "لا", "لم", "مستطع"), _could_not),
    (("weekly", "اسبوعي"), _weekly_on),
    (("weeklyoff", "stopweekly", "اسبوعيايقاف", "ايقافاسبوعي"), _weekly_off),
    (("price", "prices", "سعر", "اسعار", "الاسعار"), _price),
    (("help", "مساعده"), _help),
    (("stop", "unsubscribe", "ايقاف", "توقف", "الغاء", "الغاءالاشتراك"), _stop),
    (("start", "ابدا", "بدء", "تشغيل"), _start),
):
    for _w in _words:
        KEYWORDS[_w] = _fn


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


@router.post("/delivery")
async def delivery_report(request: Request, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    """The carrier's delivery report for one message (Africa's Talking posts: id, status, phoneNumber, failureReason).

    Accepted only with the same shared secret as inbound texts. It updates the message's delivery status so the
    cooperative can see which texts really arrived, not only which ones the gateway accepted.
    """
    secret = get_settings().sms_inbound_secret
    if not secret:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found.")
    if not hmac.compare_digest(request.headers.get("x-gateway-secret", "").encode(), secret.encode()):
        audit.warning("delivery_report_refused ip=%s", request.client.host if request.client else "unknown")
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not allowed.")
    data = await _read(request)
    ref, word = str(data.get("id", "")).strip()[:100], str(data.get("status", "")).strip()[:40]
    if not ref or not word:
        raise HTTPException(422, "A message id and a status are needed.")
    done = word.lower() in ("success", "delivered")
    conn.execute("UPDATE sms_messages SET delivery_status = ?, delivered_at = CASE WHEN ? THEN datetime('now') ELSE delivered_at END WHERE provider_ref = ?", (word, done, ref))
    conn.commit()
    return {"status": "received"}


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
    farmer = conn.execute("SELECT farmer_id, cooperative_id, preferred_language FROM farmers WHERE phone_number = ?", (phone,)).fetchone()
    # The reply never says whether the number is known, so the endpoint cannot be used to find out who is registered.
    if farmer is None:
        audit.info("inbound_sms_unknown_number")
        return {"status": "received"}
    word = normalise(text)
    # Reply in Arabic when the farmer wrote Arabic or chose Arabic; otherwise in English.
    lang = "ar" if _ARABIC_LETTER.search(text) or farmer["preferred_language"] == "ar" else "en"
    soil = parse_soil(text)
    if soil is not None:
        state, moisture = soil
        stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        save_report(conn, farmer["farmer_id"], farmer["cooperative_id"], state, moisture, "SMS", stamp)
        conn.commit()
        flagged = needs_attention(conn, farmer["farmer_id"], state, moisture) and (moisture is not None)
        _reply(provider, phone, MSG[lang]["soil_flag" if flagged else "soil"])
        return {"status": "received"}
    if word in KEYWORDS:
        reply = KEYWORDS[word](conn, farmer, lang)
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
