"""Season calendar, farmer questions and the cooperative pulse.

Season tasks are planned advisory texts the operator writes and sends. Questions are logged by staff
(a farmer asked by text or phone) and answered by SMS. The system never invents agronomic advice: every
word that reaches a farmer was typed or approved by a person at the cooperative.
"""
import logging
import re
import sqlite3
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.database import get_db
from app.errors import FieldError
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.scope import create_scope, crop_id_for, read_scope
from app.services.sms import SmsProvider, get_sms_provider

router = APIRouter(tags=["advisory"])
STAFF = require_role("OPERATOR", "ADMIN")
audit = logging.getLogger("kilimosmart.security")
ANSWER_WINDOW_HOURS = 24
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

_TASK = """
SELECT t.task_id, t.cooperative_id, t.title, t.message, t.due_date, t.status, t.sent_at, t.created_at,
       cr.crop_code, cr.crop_name, c.name AS cooperative_name,
       (SELECT COUNT(*) FROM advisory_messages m WHERE m.task_id = t.task_id AND m.status = 'SENT')   AS sent_count,
       (SELECT COUNT(*) FROM advisory_messages m WHERE m.task_id = t.task_id AND m.status = 'FAILED') AS failed_count
FROM season_tasks t
JOIN crops cr ON cr.crop_id = t.crop_id
JOIN cooperatives c ON c.cooperative_id = t.cooperative_id
"""
_QUESTION = """
SELECT q.question_id, q.cooperative_id, q.farmer_id, q.question, q.answer, q.status, q.reply_status, q.created_at, q.answered_at,
       f.full_name AS farmer_name, f.phone_number, c.name AS cooperative_name,
       EXISTS (SELECT 1 FROM sms_optouts o WHERE o.farmer_id = q.farmer_id) AS opted_out
FROM farmer_questions q
JOIN farmers f ON f.farmer_id = q.farmer_id
JOIN cooperatives c ON c.cooperative_id = q.cooperative_id
"""


def _today() -> date:
    return datetime.now(timezone.utc).date()


def _valid_date(v: str) -> str:
    if not _DATE.match(v):
        raise ValueError("Use the date format YYYY-MM-DD.")
    try:
        date.fromisoformat(v)
    except ValueError:
        raise ValueError("That date does not exist.")
    return v


def _text(v: str, what: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError(f"Write the {what}.")
    return v


class TaskIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    crop_code: str
    title: str = Field(..., max_length=80)
    message: str = Field(..., max_length=320)
    due_date: str
    cooperative_id: int | None = None

    @field_validator("title")
    @classmethod
    def _t(cls, v):
        return _text(v, "title")

    @field_validator("message")
    @classmethod
    def _m(cls, v):
        return _text(v, "message")

    @field_validator("due_date")
    @classmethod
    def _d(cls, v):
        return _valid_date(v)


class TaskPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str | None = Field(None, max_length=80)
    message: str | None = Field(None, max_length=320)
    due_date: str | None = None
    status: Literal["SCHEDULED", "SKIPPED"] | None = None

    @field_validator("title")
    @classmethod
    def _t(cls, v):
        return None if v is None else _text(v, "title")

    @field_validator("message")
    @classmethod
    def _m(cls, v):
        return None if v is None else _text(v, "message")

    @field_validator("due_date")
    @classmethod
    def _d(cls, v):
        return None if v is None else _valid_date(v)


class QuestionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    farmer_id: int
    question: str = Field(..., max_length=500)

    @field_validator("question")
    @classmethod
    def _q(cls, v):
        return _text(v, "question")


class AnswerIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    answer: str = Field(..., max_length=320)

    @field_validator("answer")
    @classmethod
    def _a(cls, v):
        return _text(v, "answer")


def _own_task(conn, task_id: int, user: UserOut) -> sqlite3.Row:
    row = conn.execute(_TASK + " WHERE t.task_id = ?", (task_id,)).fetchone()
    if row is None or (user.role == "OPERATOR" and row["cooperative_id"] != user.cooperative_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found.")
    return row


def _own_question(conn, qid: int, user: UserOut) -> sqlite3.Row:
    row = conn.execute(_QUESTION + " WHERE q.question_id = ?", (qid,)).fetchone()
    if row is None or (user.role == "OPERATOR" and row["cooperative_id"] != user.cooperative_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question not found.")
    return row


def _deliver(conn, provider: SmsProvider, *, kind: str, farmer_id: int, phone: str, body: str,
             task_id: int | None = None, question_id: int | None = None) -> bool:
    try:
        res = provider.send(phone, body)
        ok, ref = res.ok, res.ref
    except Exception:  # a broken gateway must never lose the record that we tried
        ok, ref = False, None
    conn.execute(
        "INSERT INTO advisory_messages(kind, task_id, question_id, farmer_id, phone_number, body, provider, provider_ref, status) VALUES (?,?,?,?,?,?,?,?,?)",
        (kind, task_id, question_id, farmer_id, phone, body, provider.name, ref, "SENT" if ok else "FAILED"))
    return ok


# ---------------------------------------------------------------- season calendar
@router.get("/api/v1/season-tasks")
def list_tasks(crop_code: str | None = None, task_status: Literal["SCHEDULED", "SENT", "SKIPPED"] | None = Query(None, alias="status"),
               cooperative_id: int | None = None, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    where, params = [], []
    scope = read_scope(user, cooperative_id)
    if scope is not None:
        where.append("t.cooperative_id = ?"); params.append(scope)
    if crop_code:
        where.append("cr.crop_code = ?"); params.append(crop_code)
    if task_status:
        where.append("t.status = ?"); params.append(task_status)
    sql = _TASK + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY t.due_date, t.task_id"
    today = _today().isoformat()
    out = []
    for r in conn.execute(sql, params).fetchall():
        d = dict(r)
        d["is_overdue"] = d["status"] == "SCHEDULED" and d["due_date"] < today
        out.append(d)
    return out


@router.post("/api/v1/season-tasks", status_code=status.HTTP_201_CREATED)
def create_task(body: TaskIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    coop = create_scope(conn, user, body.cooperative_id)
    crop = crop_id_for(conn, body.crop_code)
    cur = conn.execute("INSERT INTO season_tasks(cooperative_id, crop_id, title, message, due_date) VALUES (?,?,?,?,?)",
                       (coop, crop, body.title, body.message, body.due_date))
    conn.commit()
    audit.info("season_task_created task=%s by_user=%s", cur.lastrowid, user.user_id)
    return dict(_own_task(conn, cur.lastrowid, user))


@router.patch("/api/v1/season-tasks/{task_id}")
def edit_task(task_id: int, body: TaskPatch, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    row = _own_task(conn, task_id, user)
    if row["status"] == "SENT":
        raise HTTPException(status.HTTP_409_CONFLICT, "This reminder was already sent, so it can no longer be changed.")
    changes = body.model_dump(exclude_none=True)
    if changes:
        sets = ", ".join(f"{k} = ?" for k in changes)  # keys come from the model's own field names, never from the request
        conn.execute(f"UPDATE season_tasks SET {sets} WHERE task_id = ?", (*changes.values(), task_id))
        conn.commit()
    return dict(_own_task(conn, task_id, user))


@router.delete("/api/v1/season-tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(task_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    row = _own_task(conn, task_id, user)
    if row["status"] == "SENT":
        raise HTTPException(status.HTTP_409_CONFLICT, "A sent reminder stays on record and cannot be deleted.")
    conn.execute("DELETE FROM season_tasks WHERE task_id = ?", (task_id,))
    conn.commit()


def _recipients(conn, task: sqlite3.Row) -> list[sqlite3.Row]:
    """Farmers of the cooperative who have an active node growing this crop and have not texted STOP."""
    return conn.execute(
        """SELECT DISTINCT f.farmer_id, f.phone_number FROM farmers f
           JOIN sensor_nodes n ON n.farmer_id = f.farmer_id AND n.status = 'ACTIVE'
           JOIN crops cr ON cr.crop_id = n.crop_id
           WHERE f.cooperative_id = ? AND cr.crop_code = ?
             AND NOT EXISTS (SELECT 1 FROM sms_optouts o WHERE o.farmer_id = f.farmer_id) ORDER BY f.farmer_id""", (task["cooperative_id"], task["crop_code"])).fetchall()


@router.get("/api/v1/season-tasks/{task_id}/recipients")
def task_recipients(task_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    return {"count": len(_recipients(conn, _own_task(conn, task_id, user)))}


@router.post("/api/v1/season-tasks/{task_id}/send")
def send_task(task_id: int, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF),
              provider: SmsProvider = Depends(get_sms_provider)):
    task = _own_task(conn, task_id, user)
    if task["status"] != "SCHEDULED":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only a scheduled reminder can be sent.")
    people = _recipients(conn, task)
    if not people:
        raise HTTPException(status.HTTP_409_CONFLICT, f"No farmer in this cooperative has an active {task['crop_name']} node and still wants texts, so nobody would receive this.")
    body = f"KILIMOSMART: {task['message']}"
    sent = sum(_deliver(conn, provider, kind="SEASON", task_id=task_id, farmer_id=p["farmer_id"], phone=p["phone_number"], body=body) for p in people)
    conn.execute("UPDATE season_tasks SET status = 'SENT', sent_at = datetime('now') WHERE task_id = ?", (task_id,))
    conn.commit()
    skipped = conn.execute(
        """SELECT COUNT(DISTINCT f.farmer_id) FROM farmers f JOIN sensor_nodes n ON n.farmer_id = f.farmer_id AND n.status = 'ACTIVE'
           JOIN crops cr ON cr.crop_id = n.crop_id JOIN sms_optouts o ON o.farmer_id = f.farmer_id
           WHERE f.cooperative_id = ? AND cr.crop_code = ?""", (task["cooperative_id"], task["crop_code"])).fetchone()[0]
    audit.info("season_task_sent task=%s sent=%s failed=%s skipped_opted_out=%s by_user=%s", task_id, sent, len(people) - sent, skipped, user.user_id)
    return {**dict(_own_task(conn, task_id, user)), "skipped_opted_out": skipped}


# ---------------------------------------------------------------- farmer questions
def _question_dict(r: sqlite3.Row) -> dict:
    d = dict(r)
    d["opted_out"] = bool(d.get("opted_out"))
    created = datetime.fromisoformat(d["created_at"]).replace(tzinfo=timezone.utc)
    d["due_at"] = (created + timedelta(hours=ANSWER_WINDOW_HOURS)).strftime("%Y-%m-%d %H:%M:%S")
    end = datetime.fromisoformat(d["answered_at"]).replace(tzinfo=timezone.utc) if d["answered_at"] else datetime.now(timezone.utc)
    d["is_overdue"] = (end - created) > timedelta(hours=ANSWER_WINDOW_HOURS)
    return d


@router.get("/api/v1/questions")
def list_questions(q_status: Literal["OPEN", "ANSWERED"] | None = Query(None, alias="status"), cooperative_id: int | None = None,
                   conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    where, params = [], []
    scope = read_scope(user, cooperative_id)
    if scope is not None:
        where.append("q.cooperative_id = ?"); params.append(scope)
    if q_status:
        where.append("q.status = ?"); params.append(q_status)
    sql = _QUESTION + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY (q.status = 'OPEN') DESC, q.created_at, q.question_id"
    return [_question_dict(r) for r in conn.execute(sql, params).fetchall()]


@router.post("/api/v1/questions", status_code=status.HTTP_201_CREATED)
def log_question(body: QuestionIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    f = conn.execute("SELECT farmer_id, cooperative_id FROM farmers WHERE farmer_id = ?", (body.farmer_id,)).fetchone()
    if f is None or (user.role == "OPERATOR" and f["cooperative_id"] != user.cooperative_id):
        raise FieldError("farmer_id", "Choose a farmer from your cooperative.")
    cur = conn.execute("INSERT INTO farmer_questions(cooperative_id, farmer_id, question) VALUES (?,?,?)",
                       (f["cooperative_id"], body.farmer_id, body.question))
    conn.commit()
    audit.info("question_logged question=%s by_user=%s", cur.lastrowid, user.user_id)
    return _question_dict(_own_question(conn, cur.lastrowid, user))


@router.post("/api/v1/questions/{question_id}/answer")
def answer_question(question_id: int, body: AnswerIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF),
                    provider: SmsProvider = Depends(get_sms_provider)):
    q = _own_question(conn, question_id, user)
    if q["status"] == "ANSWERED":
        raise HTTPException(status.HTTP_409_CONFLICT, "This question already has an answer.")
    if q["opted_out"]:  # the farmer texted STOP: keep the answer on record but send nothing
        ok = False
        audit.info("answer_not_sent_opted_out question=%s", question_id)
    else:
        ok = _deliver(conn, provider, kind="ANSWER", question_id=question_id, farmer_id=q["farmer_id"], phone=q["phone_number"], body=f"KILIMOSMART: {body.answer}")
    conn.execute("UPDATE farmer_questions SET answer = ?, status = 'ANSWERED', reply_status = ?, answered_at = datetime('now') WHERE question_id = ?",
                 (body.answer, "SENT" if ok else "FAILED", question_id))
    conn.commit()
    audit.info("question_answered question=%s sms=%s by_user=%s", question_id, "sent" if ok else "failed", user.user_id)
    return _question_dict(_own_question(conn, question_id, user))


# ---------------------------------------------------------------- pulse
@router.get("/api/v1/pulse")
def pulse(cooperative_id: int | None = None, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    """What needs a person's attention today, with the counts behind it."""
    scope = read_scope(user, cooperative_id)
    cw = " AND {col} = ?" if scope is not None else ""
    p = [scope] if scope is not None else []
    one = lambda sql, extra=(): conn.execute(sql, extra).fetchone()[0]

    open_q = one("SELECT COUNT(*) FROM farmer_questions q WHERE q.status = 'OPEN'" + cw.format(col="q.cooperative_id"), p)
    late_q = one("SELECT COUNT(*) FROM farmer_questions q WHERE q.status = 'OPEN' AND q.created_at < datetime('now', ?)" + cw.format(col="q.cooperative_id"),
                 [f"-{ANSWER_WINDOW_HOURS} hours", *p])
    today = _today().isoformat()
    week = (_today() + timedelta(days=7)).isoformat()
    overdue_t = one("SELECT COUNT(*) FROM season_tasks t WHERE t.status = 'SCHEDULED' AND t.due_date < ?" + cw.format(col="t.cooperative_id"), [today, *p])
    soon_t = one("SELECT COUNT(*) FROM season_tasks t WHERE t.status = 'SCHEDULED' AND t.due_date BETWEEN ? AND ?" + cw.format(col="t.cooperative_id"), [today, week, *p])
    new_inq = one("SELECT COUNT(*) FROM buyer_inquiries i JOIN market_listings l ON l.listing_id = i.listing_id WHERE i.status = 'NEW'" + cw.format(col="l.cooperative_id"), p)
    crit = one("""SELECT COUNT(*) FROM alert_events e JOIN alert_rules r ON r.rule_id = e.rule_id JOIN farmers f ON f.farmer_id = e.farmer_id
                  WHERE r.severity = 'CRITICAL' AND e.created_at >= datetime('now', '-7 days')""" + cw.format(col="f.cooperative_id"), p)
    silent = one("""SELECT COUNT(*) FROM sensor_nodes n JOIN farmers f ON f.farmer_id = n.farmer_id
                    WHERE n.status = 'ACTIVE' AND COALESCE((SELECT MAX(recorded_at) FROM telemetry_readings t WHERE t.node_id = n.node_id), '') < strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day')"""
                 + cw.format(col="f.cooperative_id"), p)

    attention = []
    if late_q:
        attention.append({"kind": "questions_late", "level": "critical", "text": f"{late_q} farmer {'question is' if late_q == 1 else 'questions are'} past the 24-hour answer window.", "href": "/app/questions"})
    elif open_q:
        attention.append({"kind": "questions_open", "level": "warn", "text": f"{open_q} farmer {'question is' if open_q == 1 else 'questions are'} waiting for an answer.", "href": "/app/questions"})
    if overdue_t:
        attention.append({"kind": "season_overdue", "level": "warn", "text": f"{overdue_t} season {'reminder is' if overdue_t == 1 else 'reminders are'} overdue and not yet sent.", "href": "/app/season"})
    if new_inq:
        attention.append({"kind": "inquiries", "level": "info", "text": f"{new_inq} buyer {'inquiry needs' if new_inq == 1 else 'inquiries need'} a reply.", "href": "/app/inquiries"})
    if silent:
        attention.append({"kind": "silent_nodes", "level": "warn", "text": f"{silent} field {'node has' if silent == 1 else 'nodes have'} been silent for over a day.", "href": "/app/nodes"})
    if crit:
        attention.append({"kind": "critical_alerts", "level": "critical", "text": f"{crit} critical {'alert was' if crit == 1 else 'alerts were'} sent in the last 7 days.", "href": "/app/sms"})
    return {"counts": {"open_questions": open_q, "late_questions": late_q, "overdue_tasks": overdue_t, "tasks_due_this_week": soon_t,
                       "new_inquiries": new_inq, "critical_alerts_7d": crit, "silent_nodes": silent},
            "attention": attention}
