from fastapi import FastAPI, Query, Response

from backend.simulator import DEFAULT_THRESHOLD, Scenario, Telemetry, run_scenario

app = FastAPI(title="Satellite battery telemetry")


@app.get("/telemetry", response_model=Telemetry)
async def telemetry(response: Response, scenario: Scenario = "normal",
                    threshold: float = Query(DEFAULT_THRESHOLD, ge=0, le=5, allow_inf_nan=False)):
    response.headers["Cache-Control"] = "no-store"
    return run_scenario(scenario, threshold)
