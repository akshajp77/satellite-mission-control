from datetime import datetime, timezone
import time

from fastapi.testclient import TestClient

from backend.main import app
from backend.simulator import sample


def test_orbit_bounds_and_modes():
    now = datetime.now(timezone.utc)
    values = [sample(i, now, i) for i in range(241)]
    assert min(r.charge_pct for r in values) == 55
    assert max(r.charge_pct for r in values) == 85
    assert values[0].mode == "charging"
    assert values[60].mode == "discharging"
    assert values[0].charge_pct == values[120].charge_pct


def test_endpoint_samples_independently_and_bounds_history():
    with TestClient(app) as client:
        first = client.get("/telemetry")
        assert first.status_code == 200
        assert first.headers["cache-control"] == "no-store"
        assert first.json()["readings"][0]["charge_pct"] == 70
        assert client.get("/telemetry").json()["readings"][0] == first.json()["readings"][0]
        time.sleep(1.1)
        latest = client.get("/telemetry").json()["readings"]
        assert latest[-1]["sequence"] > latest[0]["sequence"]
        assert latest[-1]["timestamp"] > latest[0]["timestamp"]
        for i in range(200):
            app.state.readings.append(sample(i, datetime.now(timezone.utc), i))
        assert len(client.get("/telemetry").json()["readings"]) == 120
