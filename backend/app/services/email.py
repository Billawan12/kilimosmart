"""Email for buyer verification. The prototype has no mail server, so every message is written to a log file.

This mirrors the SMS LogProvider: the whole flow works and can be tested without any outside service.
A real SMTP or mail-API sender would replace LogEmail behind the same send() call.
"""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from app.config import get_settings


class LogEmail:
    name = "LOG"

    def __init__(self, path: str):
        self.path = Path(path)

    def send(self, to: str, subject: str, body: str) -> bool:
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            with self.path.open("a", encoding="utf-8") as fh:
                fh.write(f"{stamp} | {to} | {subject} | {body}\n")
        except OSError:
            return False
        return True


def send_verification(to: str, token: str) -> bool:
    cfg = get_settings()
    link = f"{cfg.public_base_url}/verify-email?token={token}"
    body = f"Open this link to confirm your email for KilimoSmart. It works for {cfg.verify_hours} hours: {link}"
    return LogEmail(cfg.email_log_path).send(to, "Confirm your email for KilimoSmart", body)


def send_notice(to: str, subject: str, body: str) -> bool:
    """A plain notice to a buyer (a decision on an offer, or a saved alert). Written to the same log as verification mail."""
    return LogEmail(get_settings().email_log_path).send(to, subject, body)
