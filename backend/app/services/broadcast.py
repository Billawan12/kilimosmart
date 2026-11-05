"""Texts that staff choose to send to many farmers: a buyer-demand notice and the weekly price text.

Both go only to farmers who read texts (not the call list), have not texted STOP, and (for demand) grow the crop.
Every text is recorded in outbound_texts, and a farmer is never sent the same notice twice.
"""
from __future__ import annotations

import sqlite3

from app.routers.sms_inbound import CROP_AR, _price
from app.services.sms import SmsProvider
from app.services.soil_reports import farmer_crops

PRICE_REPEAT_DAYS = 6

DEMAND = {
    "en": "KILIMOSMART: A buyer wants {kg:,.0f} kg of {crop} by {date}. If you have some to sell, tell your cooperative.",
    "ar": "كيلموسمارت: يطلب أحد المشترين {kg:,.0f} كغ من {crop} قبل {date}. إن كان لديك ما تبيعه، أخبر تعاونيتك.",
}


def _eligible(conn: sqlite3.Connection, coop_id: int) -> list[sqlite3.Row]:
    return conn.execute(
        "SELECT f.farmer_id, f.phone_number, f.preferred_language, f.cooperative_id, f.weekly_prices FROM farmers f "
        "WHERE f.cooperative_id = ? AND f.contact_channel = 'SMS' "
        "AND NOT EXISTS (SELECT 1 FROM sms_optouts o WHERE o.farmer_id = f.farmer_id) ORDER BY f.farmer_id", (coop_id,)).fetchall()


def _record(conn: sqlite3.Connection, provider: SmsProvider, kind: str, coop_id: int, farmer: sqlite3.Row, body: str,
            request_id: int | None, user_id: int | None) -> bool:
    try:
        res = provider.send(farmer["phone_number"], body)
        ok, ref = res.ok, (res.ref if res.ok else f"FAILED: {res.error}"[:200])
        amount, currency = (getattr(res, "cost_amount", None), getattr(res, "cost_currency", None)) if ok else (None, None)
    except Exception as e:  # noqa: BLE001  one broken send must not stop the rest
        ok, ref, amount, currency = False, f"FAILED: {e.__class__.__name__}"[:200], None, None
    conn.execute(
        "INSERT INTO outbound_texts(kind, cooperative_id, farmer_id, request_id, phone_number, body, provider, provider_ref, status, sent_by_user_id, cost_amount, cost_currency) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (kind, coop_id, farmer["farmer_id"], request_id, farmer["phone_number"], body, provider.name, ref, "SENT" if ok else "FAILED", user_id, amount, currency))
    conn.commit()
    return ok


def demand_recipients(conn: sqlite3.Connection, request: sqlite3.Row, coop_id: int) -> list[sqlite3.Row]:
    out = []
    for f in _eligible(conn, coop_id):
        if request["crop_id"] not in {c["crop_id"] for c in farmer_crops(conn, f["farmer_id"])}:
            continue
        if conn.execute("SELECT 1 FROM outbound_texts WHERE kind = 'DEMAND' AND request_id = ? AND farmer_id = ?", (request["request_id"], f["farmer_id"])).fetchone():
            continue
        out.append(f)
    return out


def demand_body(request: sqlite3.Row, crop_name: str, lang: str) -> str:
    crop = CROP_AR.get(crop_name, crop_name) if lang == "ar" else crop_name
    return DEMAND[lang].format(kg=request["volume_kg"], crop=crop, date=request["needed_by"])


def send_demand(conn: sqlite3.Connection, provider: SmsProvider, request: sqlite3.Row, crop_name: str, coop_id: int,
                user_id: int | None, preview: bool) -> dict:
    people = demand_recipients(conn, request, coop_id)
    sample = demand_body(request, crop_name, "en")
    if preview:
        return {"recipients": len(people), "sample": sample, "sent": 0, "failed": 0}
    sent = failed = 0
    for f in people:
        ok = _record(conn, provider, "DEMAND", coop_id, f, demand_body(request, crop_name, "ar" if f["preferred_language"] == "ar" else "en"), request["request_id"], user_id)
        sent, failed = (sent + 1, failed) if ok else (sent, failed + 1)
    return {"recipients": len(people), "sample": sample, "sent": sent, "failed": failed}


def price_recipients(conn: sqlite3.Connection, coop_id: int) -> list[sqlite3.Row]:
    out = []
    for f in _eligible(conn, coop_id):
        if not f["weekly_prices"]:
            continue
        if conn.execute("SELECT 1 FROM outbound_texts WHERE kind = 'PRICES' AND farmer_id = ? AND created_at >= datetime('now', ?)", (f["farmer_id"], f"-{PRICE_REPEAT_DAYS} days")).fetchone():
            continue
        out.append(f)
    return out


def send_prices(conn: sqlite3.Connection, provider: SmsProvider, coop_id: int, user_id: int | None, preview: bool) -> dict:
    people = price_recipients(conn, coop_id)
    sample = _price(conn, {"cooperative_id": coop_id}, "en")
    if preview:
        return {"recipients": len(people), "sample": sample, "sent": 0, "failed": 0}
    sent = failed = 0
    for f in people:
        lang = "ar" if f["preferred_language"] == "ar" else "en"
        ok = _record(conn, provider, "PRICES", coop_id, f, _price(conn, f, lang), None, user_id)
        sent, failed = (sent + 1, failed) if ok else (sent, failed + 1)
    return {"recipients": len(people), "sample": sample, "sent": sent, "failed": failed}
