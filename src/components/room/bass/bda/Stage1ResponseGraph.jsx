// Stage1ResponseGraph.jsx
// ---------------------------------------------------------------------------
// Mini predicted relative room-response graph for a Stage 1 recommendation
// card. It plots the OCCUPIED seating: the average response of the Primary
// seats (dominant line) and of the Secondary seats (lighter line), each with its
// own seat-to-seat spread band, over the finalist's qualified response with one
// dB axis shared by every card. The frequency axis is logarithmic and spans only
// the response data supplied: nothing is extrapolated, flattened or smoothed.
//
// The RSP is not plotted on a card. It stays available as an optional reference
// layer (and each individual seat likewise) in the enlarged preview only, both
// off by default. A dashed marker identifies the frequency responsible for a
// significant Primary-seating null (Artcoustic diagnostic, not an RP22 criterion);
// qualification-failure markers are shown in Engineering Mode only.
//
// Curves are labelled "Predicted relative room response": not measured SPL or
// final product-specific performance.
//
// @param {object} preview — { rspCurve, primaryAverage, primaryBand,
//   secondaryAverage, secondaryBand, seats, primaryCount, secondaryCount, markers }
// @param {number} yMin / yMax — common dB axis across all cards
// ---------------------------------------------------------------------------

import React, { useId, useState } from "react";
import { STAGE1_CURVE_STYLE, STAGE1_SPREAD_STYLE, STAGE1_LEGEND_ENTRIES, STAGE1_OPTIONAL_LEGEND_ENTRIES } from "./stage1GraphStyle";
import { GRAPH_PADDING, makeScales, usable, pointsPath, bandPath, hasSpread, relativeLevelTicks } from "./stage1GraphGeometry";
import Stage1LegendSwatch from "./Stage1LegendSwatch";
import { useEngineeringMode } from "@/components/state/useEngineeringMode";
import { formatNullMarkerLabel } from "./stage1PrimaryNullMarkers";

const GRAPH_HEIGHT = 72;
const TICKS_HZ = [20, 40, 80, 120];
// Optional layers start hidden; they only exist in the enlarged preview.
const INITIAL_HIDDEN = { seats: true, rsp: true };

function Unavailable({ repair, height }) {
  return (
    <div className="rounded border border-[#E7E4DF] bg-[#F8F7F4]" style={{ height }}>
      <div className="flex flex-col items-center justify-center gap-1 h-full text-[9px] text-[#8A7B6A]">
        <span role="status">{repair?.active ? "Recovering this response…" : repair?.error || "Not yet assessed"}</span>
        {repair && !repair.active && <button type="button" className="underline" onClick={repair.retry}>Retry response</button>}
      </div>
    </div>
  );
}

function Band({ d, kind }) {
  if (!d) return null;
  const s = STAGE1_SPREAD_STYLE[kind];
  return <path d={d} fill={s.color} fillOpacity={s.fillOpacity} stroke={s.color} strokeOpacity={s.strokeOpacity} strokeWidth={s.strokeWidth} />;
}

function Line({ d, kind }) {
  if (!d) return null;
  const s = STAGE1_CURVE_STYLE[kind];
  return <path d={d} fill="none" stroke={s.color} strokeWidth={s.strokeWidth} strokeLinejoin="round" />;
}

// One quiet legend line. Only curves that are drawn are labelled. A drawn
// optional layer is a button that removes it again; one that is not drawn is
// offered as a small "Show ..." action, never as a crossed-out label.
function Legend({ entries, optional, hidden, interactive, onToggle }) {
  const shown = [...entries, ...(interactive ? optional.filter((e) => !hidden[e.key]) : [])];
  const offered = interactive ? optional.filter((e) => hidden[e.key]) : [];
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[7.5px] text-[#8A7B6A]" data-stage1-graph-legend-toggles={interactive ? "true" : undefined}>
      {shown.map((entry) => (
        entry.optional ? (
          <button key={entry.key} type="button" aria-pressed="true" onClick={() => onToggle(entry.key)}
            className="flex items-center gap-1 py-0.5 cursor-pointer select-none" style={{ touchAction: "manipulation" }}>
            <Stage1LegendSwatch swatch={entry.swatch} kind={entry.kind} />{entry.label}
          </button>
        ) : (
          <span key={entry.key} className="flex items-center gap-1 py-0.5">
            <Stage1LegendSwatch swatch={entry.swatch} kind={entry.kind} />{entry.label}
          </span>
        )
      ))}
      {offered.map((entry) => (
        <button key={entry.key} type="button" aria-pressed="false" onClick={() => onToggle(entry.key)}
          className="py-0.5 underline-offset-2 hover:underline cursor-pointer select-none opacity-70" style={{ touchAction: "manipulation" }}>
          {entry.key === "seats" ? "Show each seat" : "Show RSP"}
        </button>
      ))}
    </div>
  );
}

// Cards pass a taller `height` and hide the per-card legend (`showLegend={false}`);
// the legend is shown once in the shared detailed analysis.
// `interactiveLegend` (enlarged preview only) turns each legend entry into a
// show/hide toggle and offers the optional layers. Hiding only omits the
// drawing: scales and data are unchanged.
export default function Stage1ResponseGraph({ preview, yMin, yMax, repair, width = 240, height: requestedHeight = GRAPH_HEIGHT, showLegend = true, interactiveLegend = false }) {
  const [hidden, setHidden] = useState(INITIAL_HIDDEN);
  const { engineeringMode } = useEngineeringMode();
  const clipId = `s1g-${useId().replace(/:/g, "")}`;
  const toggle = (key) => setHidden((h) => ({ ...h, [key]: !h[key] }));
  if (!preview || !Number.isFinite(yMin) || !Number.isFinite(yMax)) return <Unavailable repair={repair} height={requestedHeight} />;

  const dbTicks = relativeLevelTicks(yMin, yMax);
  // Keep every 6 dB tick readable even for unusually deep cancellations.
  const height = Math.max(requestedHeight, GRAPH_PADDING.top + GRAPH_PADDING.bottom + (dbTicks.length - 1) * 10 + 6);

  // Axis spans exactly the supplied evidence (no extrapolation).
  const freqs = (preview.rspCurve || []).map((p) => p.frequency).filter(Number.isFinite);
  const fMin = Math.min(...freqs);
  const fMax = Math.max(...freqs);
  const { x: sx, y: sy, innerW, innerH } = makeScales(fMin, fMax, width, height);
  const line = (curve) => {
    const pts = usable(curve, fMin, fMax);
    return pts.length >= 2 ? pointsPath(pts, sx, sy, yMin, yMax) : "";
  };
  const band = (b, count) => (hasSpread(count) ? bandPath(b, sx, sy, yMin, yMax, fMin, fMax) : "");

  const paths = {
    primary: line(preview.primaryAverage),
    primarySpread: band(preview.primaryBand, preview.primaryCount),
    secondary: line(preview.secondaryAverage),
    secondarySpread: band(preview.secondaryBand, preview.secondaryCount),
    rsp: line(preview.rspCurve),
  };
  const seatPaths = (preview.seats || []).map((s) => ({ ...s, d: line(s.curve) })).filter((s) => s.d);
  // With no seating response at all the RSP is the only evidence there is.
  const seatingPlotted = !!(paths.primary || paths.secondary);
  const rspDrawn = !seatingPlotted || (interactiveLegend && !hidden.rsp);
  const seatsDrawn = interactiveLegend && !hidden.seats;
  const markers = (preview.markers || []).filter((m) => m.hz >= fMin && m.hz <= fMax);
  const nullMarkers = (preview.nullMarkers || []).filter(m => (m.startHz ?? m.hz) <= fMax && (m.endHz ?? m.hz) >= fMin);
  const off = (key) => !interactiveLegend ? false : !!hidden[key];

  // The RSP is only a toggle when seating is plotted; otherwise it is the sole
  // evidence and is simply drawn.
  const available = { ...paths, rsp: seatingPlotted && !!paths.rsp, seats: seatPaths.length > 0 };
  const legendEntries = STAGE1_LEGEND_ENTRIES.filter((entry) => available[entry.key]);
  const optionalEntries = STAGE1_OPTIONAL_LEGEND_ENTRIES.filter((entry) => available[entry.key]);


  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Predicted relative room response for the Primary and Secondary seating"
        className="w-full rounded border border-[#E7E4DF] bg-[#F8F7F4]" style={{ height }}>
        <defs>
          <clipPath id={clipId}><rect x={GRAPH_PADDING.left - 1.5} y={GRAPH_PADDING.top - 1.5} width={innerW + 3} height={innerH + 3} /></clipPath>
        </defs>
        <text x={GRAPH_PADDING.left} y={9} fontSize="8" fill="#625143">Relative level (dB)</text>
        {dbTicks.map(db => {
          const y = sy(db, yMin, yMax);
          return (
            <g key={db} data-stage1-db-tick={db}>
              <line x1={GRAPH_PADDING.left} x2={width - GRAPH_PADDING.right} y1={y} y2={y}
                stroke={db === 0 ? "#625143" : "#E2DED7"} strokeWidth={db === 0 ? 1.2 : 0.6} />
              <text x={GRAPH_PADDING.left - 4} y={y + 2.5} fontSize="7" fill={db === 0 ? "#1B1A1A" : "#8A7B6A"}
                fontWeight={db === 0 ? 700 : 400} textAnchor="end">{db === 0 ? "0 dB" : db > 0 ? `+${db}` : db}</text>
            </g>
          );
        })}
        <g clipPath={`url(#${clipId})`}>
          {/* Spreads sit behind the lines; Secondary behind Primary. */}
          {!off("secondarySpread") && <Band d={paths.secondarySpread} kind="secondary" />}
          {!off("primarySpread") && <Band d={paths.primarySpread} kind="primary" />}
          {seatsDrawn && seatPaths.map((s) => (
            <path key={s.seatId} d={s.d} fill="none" data-stage1-seat-curve={s.seatId}
              stroke={STAGE1_CURVE_STYLE[s.priority].color} strokeWidth={STAGE1_CURVE_STYLE.seat.strokeWidth}
              strokeOpacity={STAGE1_CURVE_STYLE.seat.strokeOpacity} />
          ))}
          {!off("secondary") && <Line d={paths.secondary} kind="secondary" />}
          {!off("primary") && <Line d={paths.primary} kind="primary" />}
          {rspDrawn && paths.rsp && (
            <path d={paths.rsp} fill="none" data-stage1-rsp-curve="true" stroke={STAGE1_CURVE_STYLE.rsp.color}
              strokeWidth={STAGE1_CURVE_STYLE.rsp.strokeWidth} strokeDasharray={seatingPlotted ? STAGE1_CURVE_STYLE.rsp.strokeDasharray : undefined} />
          )}
        </g>
        {/* Significant Primary-seating nulls (Artcoustic diagnostic, not RP22) */}
        {nullMarkers.map((m, i) => {
          const label = formatNullMarkerLabel(m);
          const seatOnly = m.scope === 'seat';
          const markerX = sx(Math.max(fMin, Math.min(fMax, m.hz)));
          return (
            <g key={`null-${m.hz}-${i}`} data-null-marker={seatOnly ? 'seat' : 'group'} data-null-severe={m.severe ? 'true' : 'false'}>
              <line x1={markerX} x2={markerX} y1={GRAPH_PADDING.top} y2={height - GRAPH_PADDING.bottom}
                stroke="#8A2A1B" strokeOpacity={seatOnly ? 0.55 : 1} strokeWidth={m.severe ? 1.1 : 0.8}
                strokeDasharray={seatOnly ? "1,2.5" : "2,2"} />
              <text x={Math.min(markerX + 2, width - label.length * 3.4)} y={GRAPH_PADDING.top + 7 + i * 7}
                fontSize="6.5" fill="#8A2A1B" fillOpacity={seatOnly ? 0.8 : 1} fontWeight={m.severe ? 700 : 400}>
                {label}
              </text>
            </g>
          );
        })}
        {/* Engineering Mode only: the frequency responsible for a failed qualification criterion */}
        {engineeringMode && markers.map((m, i) => (
          <g key={`${m.parameter}-${m.group}-${i}`} data-failure-marker={`${m.parameter}-${m.group}`}>
            <line x1={sx(m.hz)} x2={sx(m.hz)} y1={GRAPH_PADDING.top} y2={height - GRAPH_PADDING.bottom}
              stroke="#5B6F8A" strokeWidth={0.8} strokeDasharray="4,2" />
            <text x={Math.min(sx(m.hz) + 2, width - 40)} y={height - GRAPH_PADDING.bottom - 3 - i * 7} fontSize="6.5" fill="#5B6F8A">
              {`${m.parameter} ${m.group} · ${Math.round(m.hz)} Hz`}
            </text>
          </g>
        ))}
        {/* X-axis labels */}
        {TICKS_HZ.filter((hz) => hz >= fMin - 1e-6 && hz <= fMax + 1e-6).map((hz, i, all) => (
          <text key={hz} x={sx(hz)} y={height - 3} fontSize="7" fill="#8A7B6A"
            textAnchor={i === 0 ? "start" : i === all.length - 1 ? "end" : "middle"}>{`${hz} Hz`}</text>
        ))}
      </svg>
      {showLegend && (
        <Legend entries={legendEntries} optional={optionalEntries} hidden={hidden}
          interactive={interactiveLegend} onToggle={toggle} />
      )}
    </div>
  );
}