"""The KilimoSmart assistant: answers questions about the system's own records.

It is a rule-based helper, not a language model. It looks the question up, runs a fixed read-only query
and reports what the database says right now. It never gives farming advice: agronomic questions are
sent to the cooperative's question inbox, where a person answers them.
"""
import re
import sqlite3

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.database import get_db
from app.routers.advisory import pulse
from app.schemas.user import UserOut
from app.services.auth_service import require_role

router = APIRouter(tags=["assistant"])
ANY = require_role("OPERATOR", "ADMIN", "BUYER")

ADVICE_WORDS = re.compile(r"\b(plant|planting|sow|sowing|seed|seeds|fertili[sz]er|manure|pest|pests|insect|disease|fungus|spray|weed|weeding|harvest(?:ing)? time|when (?:should|do) i|how (?:much|many) (?:water|seed)|irrigat\w*|yield)\b", re.I)

STAFF_SUGGESTIONS = ["What needs attention today?", "Which fields are driest?", "What reminders are due?", "How much is available to sell?"]
BUYER_SUGGESTIONS = ["How much sorghum is available?", "What is the groundnut price?", "What can you help with?"]


class AskIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(..., max_length=300)

    @field_validator("message")
    @classmethod
    def _m(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Type a question first.")
        return v


def _has(text: str, *words: str) -> bool:
    return any(w in text for w in words)


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _market(conn, user: UserOut, text: str) -> dict:
    crop = "SORGHUM" if "sorghum" in text else "GROUNDNUT" if _has(text, "groundnut", "peanut") else None
    where, params = ["l.status = 'AVAILABLE'"], []
    if crop:
        where.append("cr.crop_code = ?"); params.append(crop)
    if user.role == "OPERATOR":
        where.append("l.cooperative_id = ?"); params.append(user.cooperative_id)
    rows = conn.execute(
        f"""SELECT cr.crop_name, COUNT(*) AS offers, SUM(l.volume_kg) AS kg,
                   SUM(l.asking_price_ssp_per_kg * l.volume_kg) / SUM(l.volume_kg) AS avg_price,
                   MIN(l.asking_price_ssp_per_kg) AS low, MAX(l.asking_price_ssp_per_kg) AS high
            FROM market_listings l JOIN crops cr ON cr.crop_id = l.crop_id WHERE {' AND '.join(where)} GROUP BY cr.crop_name ORDER BY cr.crop_name""", params).fetchall()
    if not rows:
        return {"reply": "No " + (crop.lower() + " " if crop else "") + "offers are available right now.", "links": []}
    lines = [f"{r['crop_name']}: {r['kg']:,.0f} kg in {_plural(r['offers'], 'offer', 'offers')}, "
             f"asking {r['low']:,.0f}" + (f" to {r['high']:,.0f}" if r['high'] != r['low'] else "") + f" SSP per kg (average {r['avg_price']:,.0f})." for r in rows]
    link = "/app/inventory" if user.role == "BUYER" else "/app/listings"
    return {"reply": "Available now. " + " ".join(lines), "links": [{"label": "Open the offers" if user.role == "BUYER" else "Open listings", "href": link}]}


def _fields(conn, user: UserOut) -> dict:
    where, params = "", []
    if user.role == "OPERATOR":
        where, params = " AND f.cooperative_id = ?", [user.cooperative_id]
    rows = conn.execute(
        f"""SELECT n.device_uid, f.full_name, cr.crop_name, r.soil_moisture_percentage AS moisture
            FROM sensor_nodes n JOIN farmers f ON f.farmer_id = n.farmer_id JOIN crops cr ON cr.crop_id = n.crop_id
            JOIN telemetry_readings r ON r.reading_id = (SELECT reading_id FROM telemetry_readings t WHERE t.node_id = n.node_id ORDER BY recorded_at DESC, reading_id DESC LIMIT 1)
            WHERE n.status = 'ACTIVE'{where} ORDER BY r.soil_moisture_percentage LIMIT 3""", params).fetchall()
    if not rows:
        return {"reply": "No active node has reported a reading yet.", "links": []}
    lines = [f"{r['full_name']} ({r['crop_name']}) at {r['moisture']:.0f}%" for r in rows]
    return {"reply": "Driest fields by the latest reading: " + "; ".join(lines) + ". Readings in this project are simulated.", "links": [{"label": "Open field nodes", "href": "/app/nodes"}]}


def _counts(conn, user: UserOut) -> dict:
    where, params = "", []
    if user.role == "OPERATOR":
        where, params = " WHERE cooperative_id = ?", [user.cooperative_id]
    farmers = conn.execute("SELECT COUNT(*) FROM farmers" + where, params).fetchone()[0]
    return {"reply": f"{_plural(farmers, 'farmer is', 'farmers are')} registered.", "links": [{"label": "Open farmers", "href": "/app/farmers"}]}


def answer(conn: sqlite3.Connection, user: UserOut, message: str) -> dict:
    text = message.lower()
    buyer = user.role == "BUYER"
    if _has(text, "help", "what can you", "who are you") or re.search(r"\b(hi|hello|hey)\b", text):
        what = ("how much of each crop is on offer and at what price" if buyer else
                "what needs attention today, open farmer questions, season reminders, buyer inquiries, the driest fields, recent alerts, stock on offer and farmer counts")
        return {"reply": f"I answer from this system's own records. Ask me {what}. I do not give farming advice.", "links": []}
    if _has(text, "price", "sell", "listing", "offer", "stock", "available", "volume", "how much", "kg", "tonne"):
        if ADVICE_WORDS.search(text) and not _has(text, "price", "available", "offer", "stock", "volume"):
            pass
        else:
            return _market(conn, user, text)
    if buyer:
        return {"reply": "I can only help buyers with offers and prices. Try asking how much sorghum is available.", "links": []}
    if ADVICE_WORDS.search(text):
        return {"reply": "I can't give farming advice because it has to come from a person who knows the farmer's field. "
                         "Log the question in the inbox and your cooperative's adviser can answer it by SMS.",
                "links": [{"label": "Open farmer questions", "href": "/app/questions"}]}
    p = pulse(None, conn, user)
    c = p["counts"]
    if _has(text, "attention", "today", "urgent", "summary", "overview", "pulse", "what needs"):
        if not p["attention"]:
            return {"reply": "Nothing needs attention right now. No late questions, overdue reminders, new inquiries or silent nodes.", "links": []}
        return {"reply": "Needs attention: " + " ".join(a["text"] for a in p["attention"]), "links": [{"label": "Open the pulse", "href": "/app/pulse"}]}
    if _has(text, "question", "asked", "inbox"):
        late = f" {c['late_questions']} of them are past the 24-hour window." if c["late_questions"] else ""
        return {"reply": f"{_plural(c['open_questions'], 'farmer question is', 'farmer questions are')} waiting for an answer.{late}", "links": [{"label": "Open farmer questions", "href": "/app/questions"}]}
    if _has(text, "remind", "season", "due", "calendar", "schedule", "task"):
        return {"reply": f"{_plural(c['tasks_due_this_week'], 'reminder is', 'reminders are')} due in the next 7 days and {c['overdue_tasks']} overdue.", "links": [{"label": "Open the season calendar", "href": "/app/season"}]}
    if _has(text, "inquir", "buyer"):
        return {"reply": f"{_plural(c['new_inquiries'], 'buyer inquiry needs', 'buyer inquiries need')} a reply.", "links": [{"label": "Open inquiries", "href": "/app/inquiries"}]}
    if _has(text, "dry", "moisture", "field", "node", "silent", "driest", "water"):
        r = _fields(conn, user)
        if c["silent_nodes"]:
            r["reply"] += f" {_plural(c['silent_nodes'], 'node has', 'nodes have')} been silent for over a day."
        return r
    if _has(text, "alert", "critical", "warning"):
        return {"reply": f"{_plural(c['critical_alerts_7d'], 'critical alert was', 'critical alerts were')} sent in the last 7 days.", "links": [{"label": "Open the SMS log", "href": "/app/sms"}]}
    if _has(text, "farmer", "member", "register"):
        return _counts(conn, user)
    return {"reply": "I didn't understand that one. I can answer questions about what needs attention, farmer questions, reminders, inquiries, the driest fields, alerts, stock on offer and farmer counts.", "links": []}


@router.post("/api/v1/assistant")
def ask(body: AskIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(ANY)):
    out = answer(conn, user, body.message)
    out["suggestions"] = BUYER_SUGGESTIONS if user.role == "BUYER" else STAFF_SUGGESTIONS
    out["note"] = "Answered from this system's records. Not a language model and not farming advice."
    return out
