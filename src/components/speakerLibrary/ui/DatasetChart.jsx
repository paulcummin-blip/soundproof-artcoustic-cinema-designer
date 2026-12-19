import React, { useMemo, useState } from "react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";

const PALETTE = ["#213428", "#B23A3A", "#2F5D8C", "#8C6A2F", "#6B3F8C", "#2F8C7A", "#8C2F6B", "#555555", "#C47A1A", "#1A7FC4", "#7AC41A", "#C41A7A", "#444444"];
const TICKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const hz = (f) => (f >= 1000 ? `${f / 1000}k` : `${f}`);

function Frame({ children, height = 320 }) {
  return <div style={{ width: "100%", height }}>{<ResponsiveContainer>{children}</ResponsiveContainer>}</div>;
}

function FrequencyAxis({ points }) {
  const freqs = points.map((p) => p.frequency).filter(Number.isFinite);
  const lo = Math.min(...freqs);
  const hi = Math.max(...freqs);
  return <XAxis type="number" dataKey="frequency" scale="log" domain={[lo, hi]} ticks={TICKS.filter((t) => t >= lo && t <= hi)} tickFormatter={hz} tick={{ fontSize: 11 }} />;
}

function LinesChart({ series, yKey, yLabel }) {
  const all = series.flatMap((s) => s.points);
  return (
    <Frame>
      <LineChart margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E5E2DB" />
        <FrequencyAxis points={all} />
        <YAxis tick={{ fontSize: 11 }} label={{ value: yLabel, angle: -90, position: "insideLeft", fontSize: 11 }} domain={["auto", "auto"]} />
        <Tooltip formatter={(v) => (typeof v === "number" ? v.toFixed(2) : v)} labelFormatter={(f) => `${Number(f).toFixed(1)} Hz`} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {series.map((s, i) => (
          <Line key={s.name} name={s.name} data={s.points} dataKey={yKey} stroke={PALETTE[i % PALETTE.length]} dot={false} strokeWidth={1.5} isAnimationActive={false} connectNulls={false} />
        ))}
      </LineChart>
    </Frame>
  );
}

const defaultAngles = (angles, preferred) => {
  const chosen = preferred.filter((a) => angles.includes(a));
  return chosen.length ? chosen : angles.slice(0, 5);
};

function PolarChart({ plane, planeData }) {
  const angles = useMemo(() => Object.keys(planeData).map(Number).sort((a, b) => a - b), [planeData]);
  const [selected, setSelected] = useState(() => defaultAngles(angles, [0, 30, -30, 60, -60, 90, -90]));
  const toggle = (a) => setSelected((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a].sort((x, y) => x - y)));
  const series = selected.map((a) => ({ name: `${a}°`, points: planeData[a] }));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {angles.map((a) => (
          <button key={a} type="button" onClick={() => toggle(a)}
            className={`rounded border px-2 py-0.5 text-xs ${selected.includes(a) ? "border-[#213428] bg-[#213428] text-white" : "border-[#DCDBD6] bg-white text-[#3E4349]"}`}>
            {a}°
          </button>
        ))}
      </div>
      {series.length ? <LinesChart series={series} yKey="spl" yLabel={`${plane} SPL (dB)`} /> : <p className="text-xs text-neutral-500">Select at least one measured angle.</p>}
    </div>
  );
}

function BeamwidthChart({ horizontal, vertical }) {
  const toPoints = (rows) => (rows || []).map((r) => ({ frequency: r.frequency_hz, width: r.beamwidth_deg }));
  const series = [{ name: "Horizontal −6 dB beamwidth", points: toPoints(horizontal) }, { name: "Vertical −6 dB beamwidth", points: toPoints(vertical) }].filter((s) => s.points.length);
  return (
    <div className="space-y-1">
      <LinesChart series={series} yKey="width" yLabel="Beamwidth (°)" />
      <p className="text-xs text-neutral-500">Gaps mean the level does not fall by 6 dB within the measured angles. No value is extrapolated.</p>
    </div>
  );
}

export default function DatasetChart({ chart }) {
  if (!chart) return null;
  if (chart.kind === "response") return <LinesChart series={chart.series} yKey="spl" yLabel={chart.yLabel || "SPL (dB)"} />;
  if (chart.kind === "polar") return <PolarChart plane={chart.plane} planeData={chart.planeData} />;
  if (chart.kind === "beamwidth") return <BeamwidthChart horizontal={chart.horizontal} vertical={chart.vertical} />;
  return null;
}