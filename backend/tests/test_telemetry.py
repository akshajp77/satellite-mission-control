import pytest
from fastapi.testclient import TestClient
from backend.main import app
from backend.simulator import Detector, nominal_change, run_scenario


def test_normal_eclipse_does_not_alert():
    run = run_scenario("normal")
    assert run.first_alert_minute is None
    assert run.detection_delay_minutes is None
    assert all(not r.alert and not r.anomalous for r in run.readings)
    assert run.readings[10].charge_pct == 75
    assert run.readings[25].charge_pct == 60
    assert all(not r.sunlight for r in run.readings[11:26])
    assert all(r.charge_pct == r.expected_charge_pct for r in run.readings)


def test_fault_alerts_on_second_excess_drop():
    run = run_scenario("battery_fault")
    assert run.first_alert_minute == 32
    assert run.detection_delay_minutes == 2
    assert not any(r.alert for r in run.readings[:32])
    assert run.readings[31].anomalous
    assert run.readings[31].charge_pct == 62
    assert run.readings[32].charge_pct == 61.5
    assert run.readings[32].expected_charge_pct == 63.5
    assert run.readings[32].excess_drain_pct_per_minute == 1


def test_detector_uses_illumination_and_resets_streak():
    assert nominal_change(True) == .5
    assert nominal_change(False) == -1
    d = Detector()
    assert d.observe(70, 69, False) == (0, False)
    assert d.observe(69, 68.5, True) == (1, False)
    assert d.observe(68.5, 69, True) == (0, False)
    assert d.observe(69, 68.5, True) == (1, False)
    assert d.observe(68.5, 68, True) == (1, True)


def test_threshold_and_duration():
    assert run_scenario("battery_fault", 1).first_alert_minute is None
    assert run_scenario("battery_fault", .99).first_alert_minute == 32
    assert Detector().observe(70, 69, True, 2) == (1, False)
    with pytest.raises(ValueError):
        Detector().observe(70, 69, True, 0)


def test_endpoint_contract_and_validation():
    with TestClient(app) as client:
        for scenario, alert in [("normal", None), ("battery_fault", 32)]:
            response = client.get("/telemetry", params={"scenario": scenario})
            assert response.status_code == 200
            assert response.headers["cache-control"] == "no-store"
            body = response.json()
            assert body["scenario"] == scenario
            assert body["first_alert_minute"] == alert
            assert len(body["readings"]) == 46
        assert client.get("/telemetry?scenario=unknown").status_code == 422
        for threshold in ["-1", "6", "nan", "inf"]:
            assert client.get(f"/telemetry?threshold={threshold}").status_code == 422
        assert client.get("/telemetry?scenario=battery_fault&threshold=1").json()["first_alert_minute"] is None
