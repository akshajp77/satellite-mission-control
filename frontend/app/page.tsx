"use client";

import { useEffect, useState } from "react";

type Reading = {
  sequence: number; timestamp: string; charge_pct: number; voltage_v: number;
  current_a: number; temperature_c: number; mode: string;
};

function parseReadings(value: unknown): Reading[] {
  const rows = (value as { readings?: unknown })?.readings;
  if (!Array.isArray(rows) || !rows.every(r => r &&
    [r.sequence, r.charge_pct, r.voltage_v, r.current_a, r.temperature_c].every(Number.isFinite) &&
    r.charge_pct >= 0 && r.charge_pct <= 100 && typeof r.timestamp === "string" &&
    Number.isFinite(Date.parse(r.timestamp)) && typeof r.mode === "string")) {
    throw new Error("Invalid telemetry response");
  }
  return rows;
}

export default function Home() {
  const [readings, setReadings] = useState<Reading[]>([]);
  const [status, setStatus] = useState("Connecting");
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController;
    async function poll() {
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch("/telemetry", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const rows = parseReadings(await response.json());
        if (!stopped) {
          setReadings(rows);
          setStatus(rows.length ? (Date.now() - Date.parse(rows.at(-1)!.timestamp) > 5000 ? "Stale data" : "Live") : "Waiting for readings");
        }
      } catch {
        if (!stopped) setStatus("Connection lost · retrying");
      } finally {
        clearTimeout(timeout);
        if (!stopped) timer = setTimeout(poll, 1000);
      }
    }
    void poll();
    return () => { stopped = true; clearTimeout(timer); controller?.abort(); };
  }, []);

  const latest = readings.at(-1);
  const start = readings.length ? Date.parse(readings[0].timestamp) : 0;
  const span = Math.max(1000, latest ? Date.parse(latest.timestamp) - start : 1000);
  const points = readings.map(r => `${56 + (Date.parse(r.timestamp) - start) / span * 884},${260 - r.charge_pct * 2.2}`).join(" ");
  const time = (timestamp: string) => new Date(timestamp).toLocaleTimeString();

  return <main>
    <header><a href="/" className="brand">SMC <span>/ Mission control</span></a><span className="badge">SIMULATION</span></header>
    <section className="intro"><p className="eyebrow">POWER SUBSYSTEM</p><h1>Battery telemetry</h1><p>A live view of the satellite’s energy reserve.</p></section>
    <div className="connection"><span className={status === "Live" ? "dot live" : "dot"} /><span role="status">{status}</span><span className="muted">1 s sampling · 120-reading window</span></div>
    <section className="metrics" aria-label="Latest battery reading">
      {[ ["State of charge", latest?.charge_pct.toFixed(2), "%"], ["Voltage", latest?.voltage_v.toFixed(3), "V"], ["Current", latest?.current_a.toFixed(1), "A"], ["Temperature", latest?.temperature_c.toFixed(2), "°C"] ].map(([label, value, unit]) => <article key={label}><p>{label}</p><strong>{value ?? "—"} <small>{unit}</small></strong></article>)}
    </section>
    <section className="panel"><div className="chart-heading"><div><h2>Charge history</h2><p>State of charge (%)</p></div><span className="mode">{latest?.mode ?? "Awaiting signal"}</span></div>
      {latest ? <figure><div className="chart-scroll" tabIndex={0} role="region" aria-label="Charge history chart, scroll horizontally on small screens"><svg viewBox="0 0 980 310" role="img" aria-labelledby="chart-title chart-desc"><title id="chart-title">Battery state of charge over time</title><desc id="chart-desc">{readings.length} readings. Latest charge {latest.charge_pct} percent at {time(latest.timestamp)}.</desc>
        {[0,25,50,75,100].map(tick => <g key={tick}><line x1="56" y1={260-tick*2.2} x2="940" y2={260-tick*2.2} className="grid" /><text x="40" y={265-tick*2.2} textAnchor="end">{tick}</text></g>)}
        <polyline points={points} fill="none" stroke="#60e7b0" strokeWidth="3" strokeLinejoin="round" />
        <circle cx={56 + (Date.parse(latest.timestamp)-start)/span*884} cy={260-latest.charge_pct*2.2} r="5" fill="#60e7b0" />
        <text x="56" y="294">{time(readings[0].timestamp)}</text><text x="940" y="294" textAnchor="end">{time(latest.timestamp)}</text>
      </svg></div><figcaption>Reading #{latest.sequence} · {time(latest.timestamp)} local time · {readings.length} samples</figcaption></figure> : <div className="empty">Waiting for the first battery reading…</div>}
    </section>
    <footer><span>SIMULATED DATA · No spacecraft connected</span><p>Accelerated 120-second cycle. Positive current indicates charging. History resets when the backend restarts.</p></footer>
  </main>;
}
