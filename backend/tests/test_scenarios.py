"""The scenario runner is part of the evidence for the report, so it must keep passing."""
import subprocess
import sys
from pathlib import Path


def test_every_scenario_check_passes():
    root = Path(__file__).resolve().parent.parent
    out = subprocess.run([sys.executable, "-m", "scripts.run_scenarios", "--no-write"], cwd=root, capture_output=True, text=True, timeout=180)
    assert out.returncode == 0, out.stdout[-2000:] + out.stderr[-1000:]
    assert "checks passed" in out.stdout and "FAIL" not in out.stdout
