"""Reviewer pack: a supervisor, extension officer or cooperative staff member walks through the system and records
what they thought. It stores only what a real reviewer says; the system never fills in an answer."""
import csv
import io
import sqlite3
from statistics import mean

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.database import get_db
from app.errors import FieldError
from app.routers.reports import _safe
from app.schemas.user import UserOut
from app.services.auth_service import require_role

router = APIRouter(prefix="/api/v1/reviews", tags=["reviews"])
STAFF = require_role("OPERATOR", "ADMIN")
ADMIN = require_role("ADMIN")

# The System Usability Scale (Brooke, 1996): ten statements, answered 1 (strongly disagree) to 5 (strongly agree).
SUS = [
    "I think that I would like to use this system frequently.",
    "I found the system unnecessarily complex.",
    "I thought the system was easy to use.",
    "I think that I would need the support of a technical person to be able to use this system.",
    "I found the various functions in this system were well integrated.",
    "I thought there was too much inconsistency in this system.",
    "I would imagine that most people would learn to use this system very quickly.",
    "I found the system very cumbersome to use.",
    "I felt very confident using the system.",
    "I needed to learn a lot of things before I could get going with this system.",
]
# One short task per part of the system, so the reviewer sees the whole path.
TASKS = [
    ("add_farmer", "Add a farmer, and record that the farmer agreed to receive messages."),
    ("run_drill", "Run a dry-spell test on a field node and read the text that was queued."),
    ("read_log", "Open the text message log and find that message."),
    ("field_report", "Record a soil report for a farmer and see it on the field reports page."),
    ("check_rule", "Open the alert rules and read where a threshold comes from and whether it was reviewed."),
    ("make_lot", "Group two listings into a lot, then see a buyer reserve part of it."),
    ("switch_language", "Switch the screen to Arabic and back."),
]
ITEM_KEYS = {f"sus{i}" for i in range(1, 11)} | {k for k, _ in TASKS}


class AnswerIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    item_key: str
    score: int | None = Field(None, ge=0, le=5)
    comment: str = Field("", max_length=500)


class ReviewIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reviewer_name: str = Field(..., min_length=2, max_length=100)
    reviewer_role: str = Field(..., min_length=2, max_length=100)
    organisation: str = Field("", max_length=100)
    overall_comment: str = Field("", max_length=1000)
    answers: list[AnswerIn] = Field(..., max_length=len(ITEM_KEYS))

    @field_validator("reviewer_name", "reviewer_role", "organisation", "overall_comment")
    @classmethod
    def _trim(cls, v: str) -> str:
        return v.strip()


def sus_score(scores: dict[str, int | None]) -> float | None:
    """SUS: odd statements score (answer - 1), even statements (5 - answer); the sum times 2.5 gives 0 to 100.

    Returns None unless all ten statements were answered, because a partial SUS has no meaning.
    """
    total = 0
    for i in range(1, 11):
        v = scores.get(f"sus{i}")
        if v is None or not 1 <= v <= 5:
            return None
        total += (v - 1) if i % 2 == 1 else (5 - v)
    return round(total * 2.5, 1)


@router.get("/form")
def form(_: UserOut = Depends(STAFF)):
    return {"statements": [{"item_key": f"sus{i}", "text": t} for i, t in enumerate(SUS, start=1)],
            "tasks": [{"item_key": k, "text": t} for k, t in TASKS]}


@router.post("", status_code=status.HTTP_201_CREATED)
def submit(body: ReviewIn, conn: sqlite3.Connection = Depends(get_db), user: UserOut = Depends(STAFF)):
    seen: dict[str, AnswerIn] = {}
    for a in body.answers:
        if a.item_key not in ITEM_KEYS:
            raise FieldError("answers", f"Unknown item {a.item_key}.")
        if a.item_key in seen:
            raise FieldError("answers", f"Item {a.item_key} was answered twice.")
        if a.item_key.startswith("sus") and (a.score is None or not 1 <= a.score <= 5):
            raise FieldError("answers", "Each statement needs an answer from 1 to 5.")
        if not a.item_key.startswith("sus") and a.score not in (0, 1, None):
            raise FieldError("answers", "A task is marked done (1) or not done (0).")
        seen[a.item_key] = a
    cur = conn.execute("INSERT INTO review_sessions(reviewer_name, reviewer_role, organisation, overall_comment, recorded_by_user_id) VALUES (?, ?, ?, ?, ?)",
                       (body.reviewer_name, body.reviewer_role, body.organisation, body.overall_comment, user.user_id))
    conn.executemany("INSERT INTO review_answers(review_id, item_key, score, comment) VALUES (?, ?, ?, ?)",
                     [(cur.lastrowid, a.item_key, a.score, a.comment.strip()) for a in seen.values()])
    conn.commit()
    return {"review_id": cur.lastrowid, "sus_score": sus_score({k: a.score for k, a in seen.items()})}


def _load(conn: sqlite3.Connection) -> list[dict]:
    out = []
    for r in conn.execute("SELECT * FROM review_sessions ORDER BY review_id DESC"):
        answers = {a["item_key"]: a for a in conn.execute("SELECT item_key, score, comment FROM review_answers WHERE review_id = ?", (r["review_id"],))}
        scores = {k: a["score"] for k, a in answers.items()}
        out.append({**dict(r), "sus_score": sus_score(scores),
                    "tasks_done": sum(1 for k, _ in TASKS if scores.get(k) == 1), "tasks_total": len(TASKS),
                    "comments": [{"item_key": k, "comment": a["comment"]} for k, a in answers.items() if a["comment"]]})
    return out


@router.get("")
def list_reviews(conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(ADMIN)):
    rows = _load(conn)
    scored = [r["sus_score"] for r in rows if r["sus_score"] is not None]
    return {"reviews": rows, "count": len(rows), "mean_sus": round(mean(scored), 1) if scored else None}


@router.get("/export.csv")
def export(conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(ADMIN)):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["review_id", "reviewer_name", "reviewer_role", "organisation", "created_at", "sus_score", "tasks_done", "overall_comment"])
    for r in _load(conn):
        w.writerow([_safe(x) for x in (r["review_id"], r["reviewer_name"], r["reviewer_role"], r["organisation"], r["created_at"], r["sus_score"], r["tasks_done"], r["overall_comment"])])
    return Response(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="reviews.csv"'})
