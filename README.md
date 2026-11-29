# Satellite Mission Control

A local first slice: a Python battery simulator → FastAPI telemetry → a live Next.js chart.

## Run

Requires Python 3.10+ and Node.js 20.9+ (verified with Python 3.14 and Node 24).
From this directory, install the locked Python dependencies and start one backend worker:

```sh
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.lock.txt
.venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

In a second terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open http://127.0.0.1:3000. The API is at http://127.0.0.1:8000/telemetry
and interactive API documentation is at http://127.0.0.1:8000/docs.
Stop each server with Ctrl+C.

## One reading, end to end

1. `backend/simulator.py` generates reading #0 with 70% charge, 15.360 V,
   +1.8 A, and 22.56°C. It includes an aware UTC timestamp and `charging` mode.
2. FastAPI's lifespan starts one background task in `backend/main.py`. It seeds
   that initial reading immediately and appends a new sample roughly every second
   to a deque holding at most 120 readings. GET requests do not advance the simulator.
3. `GET /telemetry` serializes a snapshot as
   `{ "source": "simulator", "sample_interval_seconds": 1, "readings": [...] }`
   and sets `Cache-Control: no-store`.
4. `frontend/app/page.tsx` fetches `/telemetry` when mounted and polls one second
   after each completed request. `next.config.ts` proxies the request to FastAPI
   on port 8000, keeping browser requests on the same origin without CORS setup.
5. The page validates the payload and updates the metric cards and SVG polyline.
   Time maps to the horizontal axis; charge maps to a fixed 0–100% vertical axis.
   For #0, the point is at x=56, y=106 (`260 - 70 × 2.2`).

## Decisions and limits

- Deterministic waveforms make the slice easy to explain and test. The accelerated
  120-second cycle ranges from 55% to 85% charge; it is illustrative, not a physically
  accurate or energy-conserving battery model. Positive current means charging.
- Monotonic elapsed time drives the model; UTC wall-clock timestamps label readings.
- In-memory history keeps setup small. Restarting clears it. Use **one Uvicorn worker**:
  multiple workers would each own an independent simulator. No database or hardware integration yet.
- A small SVG avoids a chart-library dependency. On narrow screens the chart scrolls
  horizontally so axis labels stay readable; its accessible description reports the latest value.
- Polls never overlap. Requests time out after five seconds, retry automatically,
  retain the last chart on failure, and are canceled on unmount. Old samples are marked stale.
- Dependencies are captured in `frontend/package-lock.json` and `backend/requirements.lock.txt`.

## Verify

```sh
.venv/bin/python -m pytest backend/tests -q
cd frontend
npm run typecheck
npm run build
```

Verified: two backend tests, production compilation, live browser updates through
the proxy, mobile layout without page overflow, and recovery from a simulated HTTP 503.
Two independent subagents reviewed backend and frontend; their timing-test and
mobile-label findings were fixed. The current Starlette test client emits a non-failing
deprecation warning for its httpx adapter.

Framework references: [Next.js installation](https://nextjs.org/docs/app/getting-started/installation)
and [FastAPI lifespan](https://fastapi.tiangolo.com/advanced/events/).
