"""Season calendar, farmer questions and the cooperative pulse."""
from datetime import date, timedelta

from tests.conftest import ADMIN, BOR, BUYER, JUBA, auth


def day(offset=0):
    return (date.today() + timedelta(days=offset)).isoformat()


def task(client, who=JUBA, **over):
    body = {"crop_code": "SORGHUM", "title": "Weeding", "message": "Time to weed your sorghum.", "due_date": day(3), **over}
    return client.post("/api/v1/season-tasks", json=body, headers=auth(client, who))


def farmer_id(client, who=JUBA):
    return client.get("/api/v1/farmers", headers=auth(client, who)).json()[0]["farmer_id"]


# ---- season calendar
def test_an_operator_can_plan_a_reminder_for_their_cooperative(client):
    r = task(client)
    assert r.status_code == 201
    b = r.json()
    assert b["status"] == "SCHEDULED" and b["crop_code"] == "SORGHUM" and b["sent_count"] == 0


def test_the_calendar_is_scoped_to_the_cooperative(client):
    task(client); task(client, who=BOR)
    assert len(client.get("/api/v1/season-tasks", headers=auth(client, JUBA)).json()) == 1
    assert len(client.get("/api/v1/season-tasks", headers=auth(client, ADMIN)).json()) == 2


def test_buyers_cannot_use_the_calendar(client):
    assert client.get("/api/v1/season-tasks", headers=auth(client, BUYER)).status_code == 403
    assert client.get("/api/v1/pulse", headers=auth(client, BUYER)).status_code == 403


def test_bad_input_is_refused_with_plain_messages(client):
    assert task(client, due_date="soon").status_code == 422
    assert task(client, due_date="2026-02-31").status_code == 422
    assert task(client, title="   ").status_code == 422
    assert task(client, message="x" * 321).status_code == 422
    assert task(client, crop_code="MAIZE").status_code == 422
    assert task(client, cooperative_id=2).status_code == 403  # operators cannot plan for another cooperative


def test_overdue_is_flagged_only_while_scheduled(client):
    task(client, due_date=day(-2))
    row = client.get("/api/v1/season-tasks", headers=auth(client, JUBA)).json()[0]
    assert row["is_overdue"] is True


def test_sending_texts_every_farmer_growing_that_crop_and_logs_it(client, sms, conn):
    t = task(client).json()
    n = client.get(f"/api/v1/season-tasks/{t['task_id']}/recipients", headers=auth(client, JUBA)).json()["count"]
    assert n >= 1
    r = client.post(f"/api/v1/season-tasks/{t['task_id']}/send", headers=auth(client, JUBA))
    assert r.status_code == 200
    b = r.json()
    assert b["status"] == "SENT" and b["sent_count"] == n and b["failed_count"] == 0 and b["sent_at"]
    assert len(sms.sent) == n and sms.sent[0][1] == "KILIMOSMART: Time to weed your sorghum."
    assert conn.execute("SELECT COUNT(*) FROM advisory_messages WHERE kind='SEASON'").fetchone()[0] == n


def test_a_reminder_is_sent_only_once_and_then_locked(client, sms):
    t = task(client).json()["task_id"]
    h = auth(client, JUBA)
    assert client.post(f"/api/v1/season-tasks/{t}/send", headers=h).status_code == 200
    assert client.post(f"/api/v1/season-tasks/{t}/send", headers=h).status_code == 409
    assert client.patch(f"/api/v1/season-tasks/{t}", json={"title": "New"}, headers=h).status_code == 409
    assert client.delete(f"/api/v1/season-tasks/{t}", headers=h).status_code == 409
    assert len(sms.sent) >= 1 and len({p for p, _ in sms.sent}) == len(sms.sent)


def test_a_gateway_failure_is_recorded_not_hidden(client, conn):
    from tests.conftest import FakeProvider
    from app.services.sms import get_sms_provider
    client.app.dependency_overrides[get_sms_provider] = lambda: FakeProvider(boom=True)
    t = task(client).json()["task_id"]
    b = client.post(f"/api/v1/season-tasks/{t}/send", headers=auth(client, JUBA)).json()
    assert b["sent_count"] == 0 and b["failed_count"] >= 1


def test_nobody_to_text_is_explained(client, sms, conn):
    conn.execute("UPDATE sensor_nodes SET status = 'INACTIVE'"); conn.commit()
    t = task(client).json()["task_id"]
    r = client.post(f"/api/v1/season-tasks/{t}/send", headers=auth(client, JUBA))
    assert r.status_code == 409 and "active" in r.json()["detail"] and sms.sent == []
    assert client.get("/api/v1/season-tasks", headers=auth(client, JUBA)).json()[0]["status"] == "SCHEDULED"


def test_an_operator_cannot_touch_another_cooperatives_task(client, sms):
    t = task(client, who=BOR).json()["task_id"]
    assert client.post(f"/api/v1/season-tasks/{t}/send", headers=auth(client, JUBA)).status_code == 404
    assert client.patch(f"/api/v1/season-tasks/{t}", json={"status": "SKIPPED"}, headers=auth(client, JUBA)).status_code == 404
    assert client.delete(f"/api/v1/season-tasks/{t}", headers=auth(client, JUBA)).status_code == 404


def test_skip_and_delete_a_scheduled_task(client):
    t = task(client).json()["task_id"]; h = auth(client, JUBA)
    assert client.patch(f"/api/v1/season-tasks/{t}", json={"status": "SKIPPED"}, headers=h).json()["status"] == "SKIPPED"
    assert client.delete(f"/api/v1/season-tasks/{t}", headers=h).status_code == 204


# ---- questions
def ask(client, who=JUBA, fid=None, q="When should I plant groundnut?"):
    return client.post("/api/v1/questions", json={"farmer_id": fid or farmer_id(client, who), "question": q}, headers=auth(client, who))


def test_staff_log_a_question_and_answer_it_by_sms(client, sms, conn):
    q = ask(client).json()
    assert q["status"] == "OPEN" and q["is_overdue"] is False and q["farmer_name"]
    r = client.post(f"/api/v1/questions/{q['question_id']}/answer", json={"answer": "Plant when the rains are steady."}, headers=auth(client, JUBA))
    assert r.status_code == 200
    b = r.json()
    assert b["status"] == "ANSWERED" and b["reply_status"] == "SENT" and b["answered_at"]
    assert sms.sent[-1] == (q["phone_number"], "KILIMOSMART: Plant when the rains are steady.")
    assert conn.execute("SELECT COUNT(*) FROM advisory_messages WHERE kind='ANSWER'").fetchone()[0] == 1
    assert client.post(f"/api/v1/questions/{q['question_id']}/answer", json={"answer": "Again"}, headers=auth(client, JUBA)).status_code == 409


def test_a_failed_reply_is_kept_and_shown(client):
    from tests.conftest import FakeProvider
    from app.services.sms import get_sms_provider
    client.app.dependency_overrides[get_sms_provider] = lambda: FakeProvider(ok=False)
    q = ask(client).json()
    b = client.post(f"/api/v1/questions/{q['question_id']}/answer", json={"answer": "Hello"}, headers=auth(client, JUBA)).json()
    assert b["status"] == "ANSWERED" and b["reply_status"] == "FAILED"


def test_questions_are_scoped_and_validated(client):
    ask(client); 
    assert len(client.get("/api/v1/questions", headers=auth(client, BOR)).json()) == 0
    assert len(client.get("/api/v1/questions", headers=auth(client, ADMIN)).json()) == 1
    bor_farmer = farmer_id(client, BOR)
    assert ask(client, JUBA, fid=bor_farmer).status_code == 422  # not your farmer
    assert ask(client, q="  ").status_code == 422
    assert ask(client, q="x" * 501).status_code == 422
    assert client.post("/api/v1/questions/999/answer", json={"answer": "x"}, headers=auth(client, JUBA)).status_code == 404


def test_a_question_older_than_24_hours_is_overdue(client, conn):
    q = ask(client).json()
    conn.execute("UPDATE farmer_questions SET created_at = datetime('now', '-30 hours') WHERE question_id = ?", (q["question_id"],))
    conn.commit()
    row = client.get("/api/v1/questions", headers=auth(client, JUBA)).json()[0]
    assert row["is_overdue"] is True


# ---- pulse
def test_the_pulse_counts_what_needs_attention(client, conn):
    ask(client)
    q = ask(client).json()
    conn.execute("UPDATE farmer_questions SET created_at = datetime('now', '-30 hours') WHERE question_id = ?", (q["question_id"],))
    conn.commit()
    task(client, due_date=day(-1)); task(client, due_date=day(2), title="Later")
    p = client.get("/api/v1/pulse", headers=auth(client, JUBA)).json()
    c = p["counts"]
    assert c["open_questions"] == 2 and c["late_questions"] == 1 and c["overdue_tasks"] == 1 and c["tasks_due_this_week"] == 1
    kinds = [a["kind"] for a in p["attention"]]
    assert "questions_late" in kinds and "season_overdue" in kinds and "questions_open" not in kinds


def test_the_pulse_is_scoped_and_clean_when_nothing_is_wrong(client):
    ask(client)
    assert client.get("/api/v1/pulse", headers=auth(client, BOR)).json()["counts"]["open_questions"] == 0
    assert client.get("/api/v1/pulse", headers=auth(client, ADMIN)).json()["counts"]["open_questions"] == 1
