"use client";

import { useEffect, useState } from "react";

type Scenario = "normal" | "battery_fault";
type Reading = {
  minute: number; charge_pct: number; expected_charge_pct: number;
  sunlight: boolean; excess_drain_pct_per_minute: number; anomalous: boolean; alert: boolean;
};
type Telemetry = {
  scenario: Scenario; readings: Reading[]; duration_minutes: number;
  eclipse_start_minute: number; eclipse_end_minute: number;
  threshold_pct_per_minute: number; first_alert_minute: number | null;
  detection_delay_minutes: number | null; fault_start_minute: number | null;
};

function parseTelemetry(value: unknown, scenario: Scenario): Telemetry {
  const data = value as Telemetry;
  if (!data || data.scenario !== scenario || !Number.isFinite(data.duration_minutes) || data.duration_minutes <= 0 ||
      ![data.eclipse_start_minute, data.eclipse_end_minute, data.threshold_pct_per_minute].every(Number.isFinite) ||
      ![data.first_alert_minute, data.detection_delay_minutes, data.fault_start_minute].every(v => v === null || Number.isFinite(v)) ||
      !Array.isArray(data.readings) || !data.readings.length || !data.readings.every((r, i) => r &&
        [r.minute, r.charge_pct, r.expected_charge_pct, r.excess_drain_pct_per_minute].every(Number.isFinite) &&
        r.minute >= 0 && r.minute <= data.duration_minutes && (i === 0 || r.minute > data.readings[i-1].minute) &&
        [r.charge_pct, r.expected_charge_pct].every(v => v >= 0 && v <= 100) &&
        [r.sunlight, r.anomalous, r.alert].every(v => typeof v === "boolean"))) {
    throw new Error("Invalid telemetry response");
  }
  return data;
}

export default function Home() {
  const [scenario, setScenario] = useState<Scenario>("normal");
  const [threshold, setThreshold] = useState("0.25");
  const [data, setData] = useState<Telemetry | null>(null);
  const [status, setStatus] = useState("Loading scenario");
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController;
    setData(null);
    setStatus("Loading scenario");
    async function loadScenario() {
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch(`/telemetry?scenario=${scenario}&threshold=${threshold}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = parseTelemetry(await response.json(), scenario);
        if (!stopped) { setData(result); setStatus("Scenario complete"); }
      } catch {
        if (!stopped) { setStatus("Connection lost · retrying"); timer = setTimeout(loadScenario, 1000); }
      } finally { clearTimeout(timeout); }
    }
    void loadScenario();
    return () => { stopped = true; clearTimeout(timer); controller?.abort(); };
  }, [scenario, threshold]);

  const readings = data?.readings ?? [];
  const latest = readings.at(-1);
  const x = (minute: number) => 56 + minute / (data?.duration_minutes ?? 45) * 884;
  const y = (charge: number) => 260 - charge * 2.2;
  const points = (key: "charge_pct" | "expected_charge_pct") => readings.map(r => `${x(r.minute)},${y(r[key])}`).join(" ");
  const alertReading = readings.find(r => r.minute === data?.first_alert_minute);

  return <main>
    <header><a href="/" className="brand">SMC <span>/ Mission control</span></a><span className="badge">SIMULATION</span></header>
    <section className="intro"><p className="eyebrow">POWER SUBSYSTEM</p><h1>Battery telemetry</h1><p>Compare nominal battery behavior with an unexpected power draw.</p></section>
    <div className="controls">
      <label>Scenario<select value={scenario} onChange={e => setScenario(e.target.value as Scenario)}><option value="normal">Normal</option><option value="battery_fault">Battery Fault</option></select></label>
      <label>Excess drain threshold<select value={threshold} onChange={e => setThreshold(e.target.value)}><option value="0.1">0.10 pp/min</option><option value="0.25">0.25 pp/min</option><option value="0.75">0.75 pp/min</option><option value="1">1.00 pp/min</option></select></label>
    </div>
    <div className="connection"><span className={data ? "dot live" : "dot"} /><span role="status">{status}</span><span className="muted">{data ? `${data.duration_minutes} simulated minutes` : "Scenario replay"} · 1-minute samples · complete run</span></div>
    <section className="metrics" aria-label="Scenario results">
      {[["Final actual charge", latest?.charge_pct.toFixed(2), "%"], ["Final expected charge", latest?.expected_charge_pct.toFixed(2), "%"], ["First alert", data ? data.first_alert_minute?.toString() ?? "None" : "—", "min"], ["Detection delay", data ? data.detection_delay_minutes?.toString() ?? "N/A" : "—", "min"]].map(([label, value, unit]) => <article key={label}><p>{label}</p><strong>{value ?? "—"} <small>{unit}</small></strong></article>)}
    </section>
    <section className="panel"><div className="chart-heading"><div><h2>Expected vs actual charge</h2><p><span className="actual-legend">Solid: actual</span> · <span className="expected-legend">Dashed: expected</span> · Shaded: eclipse</p></div></div>
      {latest && data ? <figure><div className="chart-scroll" tabIndex={0} role="region" aria-label="Charge history chart, scroll horizontally on small screens"><svg viewBox="0 0 980 330" role="img" aria-labelledby="chart-title chart-desc"><title id="chart-title">Expected and actual battery percentage</title><desc id="chart-desc">{scenario === "normal" ? "Normal" : "Battery Fault"}. Eclipse from minute {data.eclipse_start_minute} to {data.eclipse_end_minute}. Final actual {latest.charge_pct} percent, expected {latest.expected_charge_pct} percent. {alertReading ? `First alert at minute ${alertReading.minute}.` : "No alert."}</desc>
        <rect x={x(data.eclipse_start_minute)} y="40" width={x(data.eclipse_end_minute)-x(data.eclipse_start_minute)} height="220" fill="#263746" />
        <text x={x(data.eclipse_start_minute)+8} y="30">Normal eclipse · {data.eclipse_start_minute}–{data.eclipse_end_minute} min</text>
        {[0,25,50,75,100].map(tick => <g key={tick}><line x1="56" y1={y(tick)} x2="940" y2={y(tick)} className="grid" /><text x="40" y={y(tick)+5} textAnchor="end">{tick}</text></g>)}
        <polyline data-testid="actual-line" points={points("charge_pct")} fill="none" stroke="#60e7b0" strokeWidth="3" />
        <polyline data-testid="expected-line" points={points("expected_charge_pct")} fill="none" stroke="#a9baff" strokeWidth="3" strokeDasharray="7 5" />
        {alertReading && <g data-testid="first-alert"><line x1={x(alertReading.minute)} x2={x(alertReading.minute)} y1="40" y2="260" stroke="#ffb86c" strokeDasharray="4 4" /><circle cx={x(alertReading.minute)} cy={y(alertReading.charge_pct)} r="6" fill="#ffb86c" /><text x={x(alertReading.minute)+8} y="60">First alert · {alertReading.minute} min</text></g>}
        {[0,10,20,30,45].map(minute => <text key={minute} x={x(minute)} y="286" textAnchor="middle">{minute}</text>)}<text x="498" y="317" textAnchor="middle">Simulation minute · battery percentage (%)</text>
      </svg></div><figcaption>{readings.length} readings · Excess drain must exceed {data.threshold_pct_per_minute} percentage points/min for two consecutive intervals.</figcaption></figure> : <div className="empty">Loading scenario readings…</div>}
      {data && <p className="evaluation">{data.fault_start_minute === null ? "Normal: eclipse drain matches the expected power balance." : `Injected draw: +60 W from minute ${data.fault_start_minute}. ${data.first_alert_minute === null ? "No alert at this threshold." : `First alert at minute ${data.first_alert_minute}; delay ${data.detection_delay_minutes} minutes.`} Injection time is used only to evaluate delay, never by the detector.`}</p>}
    </section>
    <footer><span>SIMULATED DATA · No spacecraft connected</span><p>100 Wh battery · 60 W nominal load · 90 W solar in sunlight, 0 W in eclipse. Deterministic scenario replay, not live spacecraft data. Lower thresholds are more sensitive to noise; higher thresholds can delay or miss faults.</p></footer>
  </main>;
}
