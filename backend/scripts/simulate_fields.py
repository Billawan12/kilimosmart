"""Field-node simulator.

Posts readings to the ingest API exactly as real hardware would, so the rest of the system cannot tell
the difference. The readings are SIMULATED. The agronomic index is a made-up 0 to 100 score, not a laboratory
measurement of any nutrient.

Examples (run from the backend folder, with the API running):

  python -m scripts.simulate_fields --list
  python -m scripts.simulate_fields --scenario dry-down --device NODE-JUBA-SORG-001 --key <key>
  KILIMOSMART_NODE_KEY=<key> python -m scripts.simulate_fields --scenario heat-spike --device NODE-JUBA-GNUT-001
  python -m scripts.simulate_fields --scenario normal --nodes-file simulator_nodes.json
"""
from __future__ import annotations

import argparse
import json
import math
import os
import random
import sys
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

SCENARIOS = {
    "normal": "Healthy field: steady moisture, a daily temperature cycle. No alerts.",
    "dry-down": "Soil dries out. Groundnut (limit 25) alerts before sorghum (limit 20).",
    "heat-spike": "A heatwave pushes the temperature above 38 degrees C for several hours.",
    "nutrient-low": "The simulated agronomic index slides below the Warning limits.",
    "recovery": "Soil dries out, an alert fires, then rain restores the moisture.",
    "bad-data": "Deliberately bad requests, to show the system refusing and logging them.",
}


@dataclass
class Request:
    payload: dict
    key: str | None = None          # overrides the node's key (used by bad-data)
    expect: int | None = None       # status the system should answer with
    note: str = ""


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _stamp(t: datetime) -> str:
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def _diurnal(hour: float) -> float:
    return 28 + 6 * math.sin(2 * math.pi * (hour - 9) / 24)  # coolest before dawn, warmest mid-afternoon


def _values(scenario: str, i: int, n: int, hour: float, rng: random.Random) -> tuple[float, float, float]:
    x = i / max(n - 1, 1)
    noise = lambda a: rng.uniform(-a, a)  # noqa: E731
    temp = _diurnal(hour) + noise(0.6)
    moisture, index = 38 + 3 * math.sin(i / 6) + noise(1.0), 62 + noise(3.0)
    if scenario == "dry-down":
        moisture, index = 11 + 37 * math.exp(-3.2 * x) + noise(0.6), 70 - 25 * x + noise(2.0)
    elif scenario == "heat-spike":
        moisture = 35 + noise(1.0)
        temp = 31 + 2 * math.sin(2 * math.pi * (hour - 9) / 24) + noise(0.6) + 10 * math.exp(-(((i - n / 2) / max(n / 10, 1)) ** 2))
    elif scenario == "nutrient-low":
        index = 70 - 50 * x + noise(1.5)
    elif scenario == "recovery":
        moisture = (11 + 37 * math.exp(-3.2 * (x / 0.6)) if x < 0.6 else 40 + noise(1.5)) + noise(0.6)
        index = 66 + noise(3.0)
    return round(clamp(moisture, 0, 100), 1), round(clamp(temp, -10, 60), 1), round(clamp(index, 0, 100), 1)


def build_requests(scenario: str, device: str, count: int = 24, step_minutes: int = 60, now: datetime | None = None, seed: int = 1) -> list[Request]:
    """The requests a scenario sends. Pure and deterministic: the same arguments always give the same list."""
    if scenario not in SCENARIOS:
        raise ValueError(f"Unknown scenario {scenario!r}. Choose from: {', '.join(SCENARIOS)}")
    now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc).replace(microsecond=0)
    start = now - timedelta(minutes=step_minutes * (count - 1))
    rng = random.Random(seed)

    def reading(i: int) -> dict:
        t = start + timedelta(minutes=step_minutes * i)
        m, c, ix = _values(scenario, i, count, t.hour + t.minute / 60, rng)
        return {"device_uid": device, "soil_moisture_percentage": m, "ambient_temperature_c": c, "agronomic_index": ix, "recorded_at": _stamp(t)}

    if scenario != "bad-data":
        return [Request(reading(i), expect=None) for i in range(count)]

    good = reading(0)
    return [
        Request(good, expect=201, note="a good reading"),
        Request({**reading(1), "soil_moisture_percentage": 140}, expect=422, note="moisture above 100"),
        Request({**reading(2), "ambient_temperature_c": "hot"}, expect=422, note="temperature sent as text"),
        Request({**reading(3), "recorded_at": "2026-10-01T09:00:00"}, expect=422, note="time without a time zone"),
        Request({**reading(4), "recorded_at": _stamp(now + timedelta(days=2))}, expect=422, note="time two days in the future"),
        Request({**reading(5), "device_uid": "NODE-DOES-NOT-EXIST"}, expect=401, note="a device that is not registered"),
        Request(reading(6), key="not-the-real-key-" + "x" * 30, expect=401, note="the wrong secret key"),
        Request(dict(good), expect=409, note="the first reading sent again"),
    ]


def run(requests: list[Request], post, key: str, pause: float = 0.0, out=print) -> dict:
    """Send requests with `post(path, body, headers)`. Returns a summary. `post` is httpx or a test client."""
    summary = {"sent": 0, "accepted": 0, "rejected": 0, "alerts": 0, "unexpected": 0}
    for r in requests:
        resp = post("/api/v1/telemetry", r.payload, {"X-Node-Key": r.key or key})
        summary["sent"] += 1
        p = r.payload
        line = f"{str(p.get('recorded_at', ''))[11:16]}  moisture {p.get('soil_moisture_percentage')}  temp {p.get('ambient_temperature_c')}  index {p.get('agronomic_index')}  -> {resp.status_code}"
        if resp.status_code == 201:
            summary["accepted"] += 1
            for a in resp.json().get("alerts", []):
                summary["alerts"] += 1
                line += f"  ALERT {a['severity']} {a['metric']} (SMS {a['sms_status']})"
        else:
            summary["rejected"] += 1
        if r.expect is not None:
            ok = resp.status_code == r.expect
            summary["unexpected"] += 0 if ok else 1
            line += f"   [{r.note}: {'as expected' if ok else 'UNEXPECTED, wanted ' + str(r.expect)}]"
        out(line)
        if pause:
            time.sleep(pause)
    return summary


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Simulate a field node posting readings to KilimoSmart.")
    ap.add_argument("--list", action="store_true", help="list the scenarios and exit")
    ap.add_argument("--scenario", choices=list(SCENARIOS), default="normal")
    ap.add_argument("--device", help="device ID of a registered node, e.g. NODE-JUBA-SORG-001")
    ap.add_argument("--key", help="the node's secret key (or set KILIMOSMART_NODE_KEY)")
    ap.add_argument("--nodes-file", help="JSON file mapping device IDs to keys, to simulate several nodes")
    ap.add_argument("--api", default=os.environ.get("API_BASE_URL", "http://localhost:8000"))
    ap.add_argument("--count", type=int, default=24, help="number of readings (default 24)")
    ap.add_argument("--step-minutes", type=int, default=60, help="simulated minutes between readings (default 60)")
    ap.add_argument("--interval", type=float, default=0.3, help="real seconds to wait between posts (default 0.3)")
    ap.add_argument("--seed", type=int, default=1, help="random seed, so a run can be repeated exactly")
    a = ap.parse_args(argv)

    if a.list:
        for name, text in SCENARIOS.items():
            print(f"  {name:13} {text}")
        return 0
    if a.count < 1 or a.count > 500 or a.step_minutes < 1:
        print("Use --count from 1 to 500 and --step-minutes of at least 1.", file=sys.stderr)
        return 2
    nodes: dict[str, str] = {}
    if a.nodes_file:
        with open(a.nodes_file, encoding="utf-8") as fh:
            nodes = json.load(fh)
    elif a.device and (a.key or os.environ.get("KILIMOSMART_NODE_KEY")):
        nodes = {a.device: a.key or os.environ["KILIMOSMART_NODE_KEY"]}
    else:
        print("Give --device and --key (or KILIMOSMART_NODE_KEY), or --nodes-file. Try --list.", file=sys.stderr)
        return 2

    import httpx  # imported here so the scenario code above has no dependency on it

    try:
        with httpx.Client(base_url=a.api, timeout=20) as client:
            post = lambda path, body, headers: client.post(path, json=body, headers=headers)  # noqa: E731
            total = {"sent": 0, "accepted": 0, "rejected": 0, "alerts": 0, "unexpected": 0}
            for device, key in nodes.items():
                print(f"\n{device}: scenario '{a.scenario}', {a.count} readings")
                s = run(build_requests(a.scenario, device, a.count, a.step_minutes, seed=a.seed), post, key, a.interval)
                total = {k: total[k] + s[k] for k in total}
    except httpx.HTTPError as e:
        print(f"\nCould not reach the API at {a.api} ({e.__class__.__name__}). Is the back end running?", file=sys.stderr)
        return 1
    print(f"\nDone: {total['sent']} sent, {total['accepted']} accepted, {total['rejected']} refused, {total['alerts']} alerts raised.")
    return 1 if total["unexpected"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
