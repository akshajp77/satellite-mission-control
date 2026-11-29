"""Repeatable, minute-resolution energy-balance scenarios (not hardware telemetry)."""
from typing import Literal
from pydantic import BaseModel

Scenario = Literal["normal", "battery_fault"]
CAPACITY_WH = 100.0
NOMINAL_LOAD_W = 60.0
SOLAR_POWER_W = 90.0
ECLIPSE_START = 10
ECLIPSE_END = 25
FAULT_START = 30
FAULT_LOAD_W = 60.0
DURATION_MINUTES = 45
DEFAULT_THRESHOLD = 0.25  # percentage points per minute, strictly exceeded


def nominal_change(sunlight: bool, minutes: float = 1) -> float:
    """Expected charge change in percentage points from nominal net power."""
    solar = SOLAR_POWER_W if sunlight else 0.0
    return (solar - NOMINAL_LOAD_W) * minutes / 60 / CAPACITY_WH * 100


def clamp(charge: float) -> float:
    return max(0.0, min(100.0, charge))


class Detector:
    """Only measured charge, interval duration and illumination enter detection."""
    def __init__(self, threshold: float = DEFAULT_THRESHOLD):
        if threshold < 0:
            raise ValueError("threshold must be nonnegative")
        self.threshold = threshold
        self.consecutive = 0

    def observe(self, previous: float, actual: float, sunlight: bool,
                minutes: float = 1) -> tuple[float, bool]:
        if minutes <= 0:
            raise ValueError("minutes must be positive")
        predicted = clamp(previous + nominal_change(sunlight, minutes))
        excess_drain = (predicted - actual) / minutes
        self.consecutive = self.consecutive + 1 if excess_drain > self.threshold else 0
        return round(excess_drain, 6), self.consecutive >= 2


class Reading(BaseModel):
    sequence: int
    minute: int
    charge_pct: float
    expected_charge_pct: float
    sunlight: bool  # illumination during the interval ending at this reading
    excess_drain_pct_per_minute: float
    anomalous: bool
    alert: bool


class Telemetry(BaseModel):
    source: str = "simulator"
    scenario: Scenario
    sample_interval_minutes: int = 1
    duration_minutes: int = DURATION_MINUTES
    threshold_pct_per_minute: float
    eclipse_start_minute: int = ECLIPSE_START
    eclipse_end_minute: int = ECLIPSE_END
    fault_start_minute: int | None
    first_alert_minute: int | None
    detection_delay_minutes: int | None
    readings: list[Reading]


def run_scenario(scenario: Scenario, threshold: float = DEFAULT_THRESHOLD) -> Telemetry:
    if scenario not in ("normal", "battery_fault"):
        raise ValueError("unknown scenario")
    detector = Detector(threshold)
    actual = expected = 70.0
    readings = [Reading(sequence=0, minute=0, charge_pct=actual,
                        expected_charge_pct=expected, sunlight=True,
                        excess_drain_pct_per_minute=0, anomalous=False, alert=False)]
    first_alert = None
    for minute in range(1, DURATION_MINUTES + 1):
        interval_start = minute - 1
        sunlight = not ECLIPSE_START <= interval_start < ECLIPSE_END
        previous = actual
        expected = clamp(expected + nominal_change(sunlight))
        # Fault injection belongs to the plant, never to Detector.
        extra_load = FAULT_LOAD_W if scenario == "battery_fault" and interval_start >= FAULT_START else 0
        actual = clamp(actual + nominal_change(sunlight) - extra_load / 60 / CAPACITY_WH * 100)
        excess, alert = detector.observe(previous, actual, sunlight)
        if alert and first_alert is None:
            first_alert = minute
        readings.append(Reading(sequence=minute, minute=minute, charge_pct=round(actual, 4),
                                expected_charge_pct=round(expected, 4), sunlight=sunlight,
                                excess_drain_pct_per_minute=excess,
                                anomalous=detector.consecutive > 0, alert=alert))
    # Ground truth is used here only for evaluation, after detection is complete.
    fault_start = FAULT_START if scenario == "battery_fault" else None
    return Telemetry(scenario=scenario, threshold_pct_per_minute=threshold,
                     fault_start_minute=fault_start, first_alert_minute=first_alert,
                     detection_delay_minutes=first_alert - fault_start
                     if first_alert is not None and fault_start is not None else None,
                     readings=readings)
