"""A deterministic demo battery; elapsed seconds are deliberately accelerated."""
import math
from datetime import datetime

from pydantic import BaseModel


class Reading(BaseModel):
    sequence: int
    timestamp: datetime
    charge_pct: float
    voltage_v: float
    current_a: float
    temperature_c: float
    mode: str


def sample(sequence: int, timestamp: datetime, elapsed: float) -> Reading:
    # A 120-second demo orbit: charge rises in sunlight and falls in eclipse.
    phase = 2 * math.pi * elapsed / 120
    charge = 70 + 15 * math.sin(phase)
    charging = math.cos(phase) >= 0
    return Reading(
        sequence=sequence, timestamp=timestamp,
        charge_pct=round(charge, 2),
        voltage_v=round(12 + 4.8 * charge / 100, 3),
        current_a=1.8 if charging else -1.4,
        temperature_c=round(24 + 3 * math.sin(phase - 0.5), 2),
        mode="charging" if charging else "discharging",
    )
