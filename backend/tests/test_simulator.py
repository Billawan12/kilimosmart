from datetime import datetime, timedelta, timezone

import pytest

from scripts.simulate_fields import SCENARIOS, build_requests, main, run
from tests.conftest import JUBA, KEYS, auth

NOW = datetime(2026, 10, 7, 12, 0, tzinfo=timezone.utc)
DEV = "NODE-JUBA-SORG-001"


def series(scenario, field, **kw):
    return [r.payload[field] for r in build_requests(scenario, DEV, now=NOW, **kw)]


def poster(client):
    return lambda path, body, headers: client.post(path, json=body, headers=headers)


def test_a_run_can_be_repeated_exactly_and_changes_with_the_seed():
    a = build_requests("dry-down", DEV, 24, 60, NOW, seed=7)
    assert a == build_requests("dry-down", DEV, 24, 60, NOW, seed=7)
    assert a != build_requests("dry-down", DEV, 24, 60, NOW, seed=8)


def test_an_unknown_scenario_is_refused():
    with pytest.raises(ValueError, match="Unknown scenario"):
        build_requests("tornado", DEV)


@pytest.mark.parametrize("scenario", [s for s in SCENARIOS if s != "bad-data"])
def test_every_scenario_sends_valid_ordered_readings_ending_now(scenario):
    reqs = build_requests(scenario, DEV, 24, 30, NOW)
    assert len(reqs) == 24
    times = [datetime.fromisoformat(r.payload["recorded_at"].replace("Z", "+00:00")) for r in reqs]
    assert times[-1] == NOW and all(b - a == timedelta(minutes=30) for a, b in zip(times, times[1:]))
    for r in reqs:
        p = r.payload
        assert 0 <= p["soil_moisture_percentage"] <= 100 and -10 <= p["ambient_temperature_c"] <= 60 and 0 <= p["agronomic_index"] <= 100


def test_dry_down_crosses_the_groundnut_limit_before_the_sorghum_limit():
    m = series("dry-down", "soil_moisture_percentage")
    first_25 = next(i for i, v in enumerate(m) if v < 25)
    first_20 = next(i for i, v in enumerate(m) if v < 20)
    assert first_25 < first_20 and m[0] > 40 and m[-1] < 15


def test_heat_spike_goes_above_38_whatever_the_time_of_day():
    for hour in (0, 6, 12, 18):
        now = datetime(2026, 10, 7, hour, tzinfo=timezone.utc)
        assert max(r.payload["ambient_temperature_c"] for r in build_requests("heat-spike", DEV, now=now)) > 38


def test_nutrient_low_ends_below_both_warning_limits_and_recovery_comes_back():
    assert series("nutrient-low", "agronomic_index")[-1] < 30
    m = series("recovery", "soil_moisture_percentage")
    assert min(m) < 20 and m[-1] > 30


def test_the_normal_scenario_never_crosses_a_seeded_limit():
    reqs = build_requests("normal", DEV, 48, 60, NOW)
    assert all(r.payload["soil_moisture_percentage"] > 25 and r.payload["ambient_temperature_c"] < 36 and r.payload["agronomic_index"] > 35 for r in reqs)


def test_normal_through_the_real_api_raises_no_alerts(client, sms):
    s = run(build_requests("normal", DEV, 24, 60), poster(client), KEYS[DEV], out=lambda _: None)
    assert (s["accepted"], s["alerts"], s["rejected"]) == (24, 0, 0) and sms.sent == []


def test_dry_down_through_the_real_api_texts_once_per_crop_and_groundnut_goes_first(client, sms):
    out = []
    a = run(build_requests("dry-down", "NODE-JUBA-GNUT-001", 24, 60), poster(client), KEYS["NODE-JUBA-GNUT-001"], out=out.append)
    b = run(build_requests("dry-down", DEV, 24, 60), poster(client), KEYS[DEV], out=out.append)
    assert (a["accepted"], a["alerts"], b["accepted"], b["alerts"]) == (24, 1, 24, 1)   # the cooldown holds back the repeats
    assert len(sms.sent) == 2 and all("Soil moisture low" in body for _, body in sms.sent)
    assert any("ALERT CRITICAL SOIL_MOISTURE (SMS SENT)" in line for line in out)
    log = client.get("/api/v1/sms", headers=auth(client, JUBA)).json()
    assert len(log) == 2 and log[0]["status"] == "SENT"


def test_heat_spike_raises_temperature_warnings_not_moisture_ones(client, sms):
    s = run(build_requests("heat-spike", DEV, 24, 60), poster(client), KEYS[DEV], out=lambda _: None)
    assert s["alerts"] == 1 and "High temperature" in sms.sent[0][1]


def test_recovery_alerts_once_even_though_the_soil_recovers(client, sms):
    s = run(build_requests("recovery", DEV, 24, 60), poster(client), KEYS[DEV], out=lambda _: None)
    assert s["alerts"] == 1


def test_bad_data_is_refused_in_exactly_the_ways_it_promises(client, conn, sms):
    out = []
    s = run(build_requests("bad-data", DEV, now=datetime.now(timezone.utc)), poster(client), KEYS[DEV], out=out.append)
    assert s["unexpected"] == 0 and (s["accepted"], s["rejected"]) == (1, 7)
    assert conn.execute("SELECT COUNT(*) FROM telemetry_readings").fetchone()[0] == 1
    assert conn.execute("SELECT COUNT(*) FROM ingest_rejections").fetchone()[0] == 7
    assert all("as expected" in line for line in out)


def test_the_command_line_lists_scenarios_and_checks_its_arguments(capsys):
    assert main(["--list"]) == 0 and "dry-down" in capsys.readouterr().out
    assert main(["--scenario", "normal"]) == 2                         # no device or key
    assert main(["--device", DEV, "--key", "k", "--count", "0"]) == 2   # nonsense count


def test_the_command_line_explains_when_the_api_is_not_running(capsys):
    code = main(["--device", DEV, "--key", "k", "--api", "http://127.0.0.1:9", "--count", "1", "--interval", "0"])
    assert code == 1 and "Is the back end running?" in capsys.readouterr().err
