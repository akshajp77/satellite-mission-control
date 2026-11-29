import asyncio
from collections import deque
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone
from time import monotonic

from fastapi import FastAPI, Request, Response
from pydantic import BaseModel

from backend.simulator import Reading, sample


class Telemetry(BaseModel):
    source: str = "simulator"
    sample_interval_seconds: int = 1
    readings: list[Reading]


@asynccontextmanager
async def lifespan(app: FastAPI):
    readings: deque[Reading] = deque(maxlen=120)
    app.state.readings = readings
    started = monotonic()
    readings.append(sample(0, datetime.now(timezone.utc), 0))

    async def produce():
        sequence = 1
        while True:
            await asyncio.sleep(1)
            readings.append(sample(sequence, datetime.now(timezone.utc), monotonic() - started))
            sequence += 1

    task = asyncio.create_task(produce())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


app = FastAPI(title="Satellite battery telemetry", lifespan=lifespan)


@app.get("/telemetry", response_model=Telemetry)
async def telemetry(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return Telemetry(readings=list(request.app.state.readings))
