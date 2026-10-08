import httpx
import pytest

from app.config import get_settings
from app.services.sms import LIVE_URL, SANDBOX_URL, AfricasTalkingProvider, LogProvider, provider_from_settings

OK = {"SMSMessageData": {"Message": "Sent to 1/1 Total Cost: KES 0.8000", "Recipients": [
    {"number": "+211900000001", "cost": "KES 0.8000", "status": "Success", "statusCode": 101, "messageId": "ATXid_abc123"}]}}


def provider(handler, **kw):
    return AfricasTalkingProvider("sandbox", "secret-api-key", client=httpx.Client(transport=httpx.MockTransport(handler)), **kw)


def test_the_log_provider_appends_one_line_per_message(tmp_path):
    p = LogProvider(str(tmp_path / "out" / "sms.log"))
    r1, r2 = p.send("+211900000001", "first"), p.send("+211900000002", "second")
    assert r1.ok and r1.ref.startswith("log-") and r1.ref != r2.ref
    lines = (tmp_path / "out" / "sms.log").read_text().splitlines()
    assert len(lines) == 2 and lines[0].endswith("| +211900000001 | first")


def test_the_log_provider_reports_a_file_it_cannot_write(tmp_path):
    r = LogProvider(str(tmp_path)).send("+211900000001", "x")   # a directory, not a file
    assert not r.ok and "could not write" in r.error


def test_a_good_gateway_reply_is_success_with_the_message_id():
    seen = {}

    def handler(request):
        seen["url"], seen["headers"], seen["body"] = str(request.url), request.headers, request.content.decode()
        return httpx.Response(201, json=OK)

    r = provider(handler).send("+211900000001", "Hello farmer")
    assert r.ok and r.ref == "ATXid_abc123"
    assert seen["url"] == SANDBOX_URL and seen["headers"]["apikey"] == "secret-api-key"
    assert "username=sandbox" in seen["body"] and "to=%2B211900000001" in seen["body"] and "message=Hello+farmer" in seen["body"]
    assert "from=" not in seen["body"]


def test_a_sender_id_is_added_and_the_live_url_is_used_when_asked():
    seen = {}

    def handler(request):
        seen["url"], seen["body"] = str(request.url), request.content.decode()
        return httpx.Response(201, json=OK)

    provider(handler, sender_id="KILIMO", sandbox=False).send("+211900000001", "x")
    assert seen["url"] == LIVE_URL and "from=KILIMO" in seen["body"]


def test_a_reply_without_the_outer_wrapper_is_understood():
    r = provider(lambda req: httpx.Response(200, json=OK["SMSMessageData"])).send("+211900000001", "x")
    assert r.ok and r.ref == "ATXid_abc123"


@pytest.mark.parametrize("response, why", [
    (httpx.Response(500, text="oops"), "HTTP 500"),
    (httpx.Response(401, text="no"), "HTTP 401"),
    (httpx.Response(201, text="<html>"), "not understood"),
    (httpx.Response(201, json={"SMSMessageData": {"Recipients": []}}), "no recipients"),
    (httpx.Response(201, json={"SMSMessageData": {"Recipients": [{"statusCode": 403, "status": "InvalidPhoneNumber"}]}}), "InvalidPhoneNumber"),
])
def test_a_bad_reply_is_a_failure_with_a_reason(response, why):
    r = provider(lambda req: response).send("+211900000001", "x")
    assert not r.ok and why in r.error and r.ref is None


def test_a_network_failure_is_a_failure_not_a_crash():
    def handler(request):
        raise httpx.ConnectError("no route")

    r = provider(handler).send("+211900000001", "x")
    assert not r.ok and "ConnectError" in r.error


def test_the_api_key_is_never_part_of_a_failure_reason():
    r = provider(lambda req: httpx.Response(500, text="secret-api-key leaked?")).send("+211900000001", "x")
    assert "secret-api-key" not in (r.error or "")


def test_settings_choose_the_provider(monkeypatch, tmp_path):
    monkeypatch.setenv("SMS_LOG_PATH", str(tmp_path / "a.log"))
    assert isinstance(provider_from_settings(get_settings()), LogProvider)
    monkeypatch.setenv("SMS_PROVIDER", "africas_talking")
    monkeypatch.setenv("AFRICASTALKING_API_KEY", "k")
    p = provider_from_settings(get_settings())
    assert isinstance(p, AfricasTalkingProvider) and p.url == SANDBOX_URL
    monkeypatch.setenv("AFRICASTALKING_SANDBOX", "false")
    assert provider_from_settings(get_settings()).url == LIVE_URL


def test_bad_sms_settings_stop_the_app_at_start_up(monkeypatch):
    monkeypatch.setenv("SMS_PROVIDER", "CARRIER_PIGEON")
    with pytest.raises(RuntimeError, match="LOG or AFRICAS_TALKING"):
        get_settings()
    monkeypatch.setenv("SMS_PROVIDER", "AFRICAS_TALKING")
    monkeypatch.setenv("AFRICASTALKING_API_KEY", "")
    with pytest.raises(RuntimeError, match="API_KEY is empty"):
        get_settings()
