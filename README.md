# Satellite Mission Control

A Python battery simulator → FastAPI telemetry API → Next.js scenario dashboard.

## Run locally

Requires Python 3.10+ and Node.js 20.9+.

```sh
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.lock.txt
.venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

In another terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open http://127.0.0.1:3000. API docs: http://127.0.0.1:8000/docs.
Stop servers with Ctrl+C.

## Scenarios and API

The existing simulator, `/telemetry` endpoint and dashboard now return complete,
repeatable 45-minute runs instead of a wall-clock live stream. Each run contains
46 readings (minute 0 through 45), so comparisons need no waiting or shared state.

- **Normal**: initial charge 70%; normal eclipse from minute 10 up to minute 25.
- **Battery Fault**: same eclipse, plus 60 W of extra load starting at minute 30.
- Both use a 100 Wh battery, 60 W nominal load, and 90 W generation in sunlight
  (zero in eclipse). Charge is bounded to 0–100%.
- A reading at minute 11 describes the interval [10, 11]; the first affected fault
  reading is minute 31. The eclipse therefore affects readings 11 through 25.

`GET /telemetry?scenario=normal&threshold=0.25`

`GET /telemetry?scenario=battery_fault&threshold=0.25`

The threshold is percentage points per minute, must be finite and between 0 and 5,
and is **strictly exceeded** to count an anomalous interval. Invalid scenarios or
thresholds return HTTP 422. The response contains both battery traces, illumination,
per-reading excess drain and alerts, first alert time, injection time, and delay.
Next.js proxies the same-origin browser request to port 8000; no CORS setup is needed.

## Detector and a real example

`nominal_change()` computes expected charge change:

```
(solar watts - nominal load watts) × minutes / 60 / capacity Wh × 100
```

That is +0.5 percentage points/minute in sunlight and −1 in eclipse.
`Detector.observe(previous, actual, sunlight, minutes)` projects one interval from
**previous measured charge**, compares it with the new measurement, and divides
the difference by interval minutes. This avoids repeatedly counting an old charge
deficit as a new fault. A non-exceeding interval resets the consecutive counter.
The detector receives no scenario, injection time, or injected power draw.

`run_scenario()` injects the load into the plant, passes readings into the detector,
and only after detection calculates delay using the injection start time.
The plotted expected trajectory is independently integrated from initial charge.

At the default 0.25 threshold in Battery Fault:

| Minute | Expected trajectory | Actual | Excess drain | Result |
|---|---|---|---|---|
| 30 | 62.5% | 62.5% | 0 pp/min | No anomaly |
| 31 | 63.0% | 62.0% | 1 pp/min | First anomalous interval |
| 32 | 63.5% | 61.5% | 1 pp/min | Second interval: first alert |

For minute 32 the detector predicts 62.0 + 0.5 = 62.5%, compares with 61.5%, and
gets 1 pp/min excess. The chart marks minute 32, and the evaluation reports
32 − 30 = **2 minutes** delay. Normal eclipse loses 1 pp/min, exactly as expected,
so it never increments the anomaly counter.

Lower thresholds are more sensitive to measurement noise and model error; higher
thresholds reduce those false alarms but may delay or miss weaker/gradual faults.
In this deterministic, noiseless step-fault example, thresholds below 1 pp/min
all alert at minute 32; thresholds at or above 1 miss it entirely. No false-alarm
rate or noise robustness is claimed. Two consecutive intervals reject isolated
spikes but require at least two samples to alert.

## Frontend behavior

The scenario and threshold selectors trigger `loadScenario()`. `parseTelemetry()`
validates the response before updating actual/expected SVG lines, eclipse shading,
and the first-alert marker. Selection changes cancel old requests and retries;
a guard also ignores late results. Failed requests time out and retry. Chart labels
remain readable through horizontal scrolling on small screens. This is simulated
energy balance, not a validated battery chemistry or real spacecraft model.

## Checks

```sh
.venv/bin/python -m pytest backend/tests -q
cd frontend
npm run typecheck
npm run build
```

Five backend tests cover normal eclipse, fault detection, counter reset, threshold
and interval handling, and API validation. Two read-only reviewers independently
checked detection and the selector/API/chart path. The existing Starlette test
adapter emits a non-failing httpx deprecation warning.
