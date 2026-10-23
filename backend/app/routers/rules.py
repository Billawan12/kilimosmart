import logging
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, status

from app.database import get_db
from app.errors import FieldError
from app.schemas.rule import RuleIn, RuleOut, RulePatch, TemplateOut, threshold_problem
from app.schemas.user import UserOut
from app.services.auth_service import require_role
from app.services.scope import crop_id_for

router = APIRouter(prefix="/api/v1/rules", tags=["rules"])
STAFF = require_role("OPERATOR", "ADMIN")
ADMIN = require_role("ADMIN")
audit = logging.getLogger("kilimosmart.security")

_SELECT = """
SELECT r.rule_id, cr.crop_code, cr.crop_name, r.metric, r.operator, r.threshold, r.severity,
       t.template_key, t.body AS template_body, r.is_active
FROM alert_rules r
JOIN crops cr ON cr.crop_id = r.crop_id
JOIN alert_templates t ON t.template_id = r.template_id
"""


def _out(row: sqlite3.Row) -> dict:
    d = dict(row)
    d["is_active"] = bool(d["is_active"])
    return d


def _template_id(conn: sqlite3.Connection, key: str) -> int:
    row = conn.execute("SELECT template_id FROM alert_templates WHERE template_key = ?", (key,)).fetchone()
    if row is None:
        raise FieldError("template_key", "Unknown message template.")
    return row["template_id"]


def _rule(conn: sqlite3.Connection, rule_id: int) -> sqlite3.Row:
    row = conn.execute(_SELECT + " WHERE r.rule_id = ?", (rule_id,)).fetchone()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Rule not found.")
    return row


@router.get("", response_model=list[RuleOut])
def list_rules(conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(STAFF)):
    return [_out(r) for r in conn.execute(_SELECT + " ORDER BY cr.crop_code, r.metric, r.severity").fetchall()]


@router.get("/templates", response_model=list[TemplateOut])
def list_templates(conn: sqlite3.Connection = Depends(get_db), _: UserOut = Depends(STAFF)):
    return [dict(r) for r in conn.execute("SELECT template_id, template_key, locale, body FROM alert_templates ORDER BY template_key").fetchall()]


@router.post("", response_model=RuleOut, status_code=status.HTTP_201_CREATED)
def create_rule(body: RuleIn, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(ADMIN)):
    crop_id = crop_id_for(conn, body.crop_code)
    template_id = _template_id(conn, body.template_key)
    try:
        cur = conn.execute(
            "INSERT INTO alert_rules(crop_id, metric, operator, threshold, severity, template_id, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (crop_id, body.metric, body.operator, body.threshold, body.severity, template_id, int(body.is_active)),
        )
    except sqlite3.IntegrityError:
        raise HTTPException(status.HTTP_409_CONFLICT, "A rule for this crop, metric and severity already exists. Edit that rule instead.")
    conn.commit()
    audit.info("rule_created rule=%s %s %s %s %s by_admin=%s", cur.lastrowid, body.crop_code, body.metric, body.operator, body.threshold, admin.user_id)
    return _out(_rule(conn, cur.lastrowid))


@router.patch("/{rule_id}", response_model=RuleOut)
def update_rule(rule_id: int, body: RulePatch, conn: sqlite3.Connection = Depends(get_db), admin: UserOut = Depends(ADMIN)):
    current = _rule(conn, rule_id)
    changes = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    if "threshold" in changes:
        problem = threshold_problem(current["metric"], changes["threshold"])
        if problem:
            raise FieldError("threshold", problem)
    if "template_key" in changes:
        changes["template_id"] = _template_id(conn, changes.pop("template_key"))
    if "is_active" in changes:
        changes["is_active"] = int(changes["is_active"])
    columns = {"operator": "operator", "threshold": "threshold", "template_id": "template_id", "is_active": "is_active"}
    sets = ", ".join(f"{columns[k]} = ?" for k in changes)
    conn.execute(f"UPDATE alert_rules SET {sets} WHERE rule_id = ?", (*changes.values(), rule_id))
    conn.commit()
    audit.info("rule_updated rule=%s changes=%s by_admin=%s", rule_id, ",".join(sorted(k for k in body.model_dump(exclude_unset=True))), admin.user_id)
    return _out(_rule(conn, rule_id))
