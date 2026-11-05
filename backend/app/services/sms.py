"""SMS providers. The rest of the system only knows the two-line interface below.

LogProvider writes every message to a file, so the whole alert path works with no gateway.
AfricasTalkingProvider calls the Africa's Talking messaging API (sandbox by default).
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Protocol

import httpx

from app.config import Settings, get_settings

SANDBOX_URL = "https://api.sandbox.africastalking.com/version1/messaging"
LIVE_URL = "https://api.africastalking.com/version1/messaging"
# 100 Processed, 101 Sent, 102 Queued are the gateway's success codes.
OK_CODES = {100, 101, 102}


@dataclass(frozen=True)
class SendResult:
    ok: bool
    ref: str | None = None      # provider message id on success
    error: str | None = None    # short reason on failure
    cost_amount: float | None = None      # what the carrier charged, when the gateway says (e.g. 0.8)
    cost_currency: str | None = None      # ...and in which currency (e.g. KES)


def parse_cost(text: str | None) -> tuple[float | None, str | None]:
    """Africa's Talking reports cost as one string such as 'KES 0.8000'. Anything else means 'not stated'."""
    parts = (text or "").split()
    if len(parts) == 2:
        try:
            amount = float(parts[1])
        except ValueError:
            return None, None
        if amount >= 0 and parts[0].isalpha():
            return amount, parts[0].upper()
    return None, None


class SmsProvider(Protocol):
    name: str

    def send(self, phone: str, body: str) -> SendResult: ...


class LogProvider:
    name = "LOG"

    def __init__(self, path: str):
        self.path = Path(path)

    def send(self, phone: str, body: str) -> SendResult:
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            with self.path.open("a", encoding="utf-8") as fh:
                fh.write(f"{stamp} | {phone} | {body}\n")
        except OSError as e:
            return SendResult(False, error=f"could not write log file: {e.__class__.__name__}")
        return SendResult(True, ref=f"log-{uuid.uuid4().hex[:12]}")


class AfricasTalkingProvider:
    name = "AFRICAS_TALKING"

    def __init__(self, username: str, api_key: str, sender_id: str = "", sandbox: bool = True,
                 client: httpx.Client | None = None, timeout: float = 10.0):
        self.username, self.api_key, self.sender_id = username, api_key, sender_id
        self.url = SANDBOX_URL if sandbox else LIVE_URL
        self.client = client or httpx.Client(timeout=timeout)

    def send(self, phone: str, body: str) -> SendResult:
        data = {"username": self.username, "to": phone, "message": body}
        if self.sender_id:
            data["from"] = self.sender_id
        try:
            r = self.client.post(self.url, data=data, headers={"apiKey": self.api_key, "Accept": "application/json"})
        except httpx.HTTPError as e:
            return SendResult(False, error=f"network error: {e.__class__.__name__}")
        if r.status_code not in (200, 201):
            return SendResult(False, error=f"gateway returned HTTP {r.status_code}")
        try:
            payload = r.json()
            recipients = (payload.get("SMSMessageData") or payload).get("Recipients") or []
        except (ValueError, AttributeError):
            return SendResult(False, error="gateway reply was not understood")
        if not recipients:
            return SendResult(False, error="gateway accepted no recipients")
        first = recipients[0]
        if first.get("statusCode") in OK_CODES:
            amount, currency = parse_cost(first.get("cost"))
            return SendResult(True, ref=first.get("messageId"), cost_amount=amount, cost_currency=currency)
        return SendResult(False, error=f"gateway status: {first.get('status', 'unknown')}")


def provider_from_settings(settings: Settings | None = None) -> SmsProvider:
    s = settings or get_settings()
    if s.sms_provider == "AFRICAS_TALKING":
        return AfricasTalkingProvider(s.at_username, s.at_api_key, s.at_sender_id, s.at_sandbox)
    return LogProvider(s.sms_log_path)


def get_sms_provider() -> SmsProvider:
    """FastAPI dependency. Tests replace this to avoid touching files or the network."""
    return provider_from_settings()
