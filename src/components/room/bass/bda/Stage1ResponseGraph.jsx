// Stage1ResponseGraph.jsx
// ---------------------------------------------------------------------------
// Mini predicted relative room-response graph for a Stage 1 recommendation
// card. Displays the RSP curve (solid), the average Primary-seat curve
// (dashed), the Primary seat-to-seat spread (sage, in front) and the Secondary
// seat-to-seat spread (taupe, behind), over the finalist's QUALIFIED 20–120 Hz
// response with a consistent dB axis across all three cards. The frequency
// axis is logarithmic and spans only the response data supplied: nothing is
// extrapolated. A dashed marker identifies the frequency responsible for a
// failed qualification criterion.
//
// Curves are labelled as "Predicted relative room response" — not measured
// SPL or final product-specific performance. No curves are independently
// flattened, exaggerated or artificially smoothed.
//
// @param {object} preview — ({ rspCurve, primaryAverage, primaryBand,
//   secondaryBand, markers })
// @param {number} yMin — common dB axis minimum across all three cards
// @param {number} yMax — common dB axis maximum across all three cards
// ---------------------------------------------------------------------------

import React, { useState } from "react";
import { STAGE1_SPREAD_STYLE, spreadSwatchStyle } from "./stage1GraphStyle";

const GRAPH_HEIGHT = 72;
const GRAPH_PADDING = { top: 4, right: 4, bottom: 14, left: 4 };
const TICKS_HZ = [20, 40, 80, 120];

function makeScales(fMin, fMax, width, height) {
  const innerW = width - GRAPH_PADDING.left - GRAPH_PADDING.right;
  const innerH = height - GRAPH_PADDING.top - GRAPH_PADDING.bottom;
  const span = Math.log(fMax / fMin);
  return {
    x: (f) => GRAPH_PADDING.left + (Math.log(f / fMin) / span) * innerW,
    y: (db, yMin, yMax) => GRAPH_PADDING.top + (1 - (db - yMin) / (yMax - yMin)) * innerH,
  };
}

function usable(curve, fMin, fMax) {
  return (curve || []).filter((p) => Number.isFinite(p.spl) && p.frequency >= fMin && p.frequency <= fMax);
}

function pointsPath(points, sx, sy, yMin, yMax) {
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.frequency).toFixed(1)},${sy(p.spl, yMin, yMax).toFixed(1)}`).join(" ");
}

function bandPath(band, sx, sy, yMin, yMax, fMin, fMax) {
  const lo = usable(band?.min, fMin, fMax);
  const hi = usable(band?.max, fMin, fMax);
  if (lo.length < 2 || hi.length < 2) return "";
  const back = lo.slice().reverse().map((p) => `L${sx(p.frequency).toFixed(1)},${sy(p.spl, yMin, yMax).toFixed(1)}`).join(" ");
  return `${pointsPath(hi, sx, sy, yMin, yMax)} ${back} Z`;
}

// Cards pass a taller `height` and hide the per-card legend (`showLegend={false}`);
// the legend is shown once in the shared detailed analysis.
// `interactiveLegend` (enlarged preview only) turns each legend entry into a
// show/hide toggle. Hiding only omits the drawing: scales and data are unchanged.
export default function Stage1ResponseGraph({ preview, yMin, yMax, repair, width = 240, height = GRAPH_HEIGHT, showLegend = true, interactiveLegend = false }) {
  const [hidden, setHidden] = useState({});
  const toggle = (key) => setHidden((h) => ({ ...h, [key]: !h[key] }));
  if (!preview || !Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    return (
      <div className="rounded border border-[#E7E4DF] bg-[#F8F7F4]" style={{ height }}>
        <div className="flex flex-col items-center justify-center gap-1 h-full text-[9px] text-[#8A7B6A]">
          <span role="status">{repair?.active ? "Recovering this response…" : repair?.error || "Unable to assess"}</span>
          {repair && !repair.active && <button type="button" className="underline" onClick={repair.retry}>Retry response</button>}
        </div>
      </div>
    );
  }

  // Axis spans exactly the supplied evidence (no extrapolation).
  const freqs = (preview.rspCurve || []).map((p) => p.frequency).filter(Number.isFinite);
  const fMin = Math.min(...freqs);
  const fMax = Math.max(...freqs);
  const { x: sx, y: sy } = makeScales(fMin, fMax, width, height);

  const rsp = usable(preview.rspCurve, fMin, fMax);
  const avg = usable(preview.primaryAverage, fMin, fMax);
  const rspPath = rsp.length >= 2 ? pointsPath(rsp, sx, sy, yMin, yMax) : "";
  const avgPath = avg.length >= 2 ? pointsPath(avg, sx, sy, yMin, yMax) : "";
  const primaryPath = bandPath(preview.primaryBand, sx, sy, yMin, yMax, fMin, fMax);
  const secondaryPath = bandPath(preview.secondaryBand, sx, sy, yMin, yMax, fMin, fMax);
  const markers = (preview.markers || []).filter((m) => m.hz >= fMin && m.hz <= fMax);

  const legendEntries = [
    { key: "rsp", label: "RSP", available: !!rspPath,
      swatch: <span className="inline-block w-3 h-[1.5px] bg-[#213428]" /> },
    { key: "avg", label: "Primary avg", available: !!avgPath,
      swatch: <span className="inline-block w-3 h-[1.5px] border-t border-dashed border-[#625143]" /> },
    { key: "primary", label: "Primary spread", available: !!primaryPath,
      swatch: <span className="inline-block w-3 h-[6px]" style={spreadSwatchStyle("primary")} /> },
    { key: "secondary", label: "Secondary spread", available: !!secondaryPath,
      swatch: <span className="inline-block w-3 h-[6px]" style={spreadSwatchStyle("secondary")} /> },
  ].filter((entry) => entry.available);

  const dbLabelMid = Math.round((yMin + yMax) / 2);
  const dbTopY = sy(yMax, yMin, yMax);
  const dbMidY = sy(dbLabelMid, yMin, yMax);
  const dbBottomY = sy(yMin, yMin, yMax);

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full rounded border border-[#E7E4DF] bg-[#F8F7F4]" style={{ height }}>
        {/* Secondary seat-to-seat spread (drawn first, behind Primary) */}
        {secondaryPath && !hidden.secondary && <path d={secondaryPath} fill={STAGE1_SPREAD_STYLE.secondary.color} fillOpacity={STAGE1_SPREAD_STYLE.secondary.fillOpacity}
          stroke={STAGE1_SPREAD_STYLE.secondary.color} strokeOpacity={STAGE1_SPREAD_STYLE.secondary.strokeOpacity} strokeWidth={STAGE1_SPREAD_STYLE.secondary.strokeWidth} />}
        {/* Primary seat-to-seat spread */}
        {primaryPath && !hidden.primary && <path d={primaryPath} fill={STAGE1_SPREAD_STYLE.primary.color} fillOpacity={STAGE1_SPREAD_STYLE.primary.fillOpacity}
          stroke={STAGE1_SPREAD_STYLE.primary.color} strokeOpacity={STAGE1_SPREAD_STYLE.primary.strokeOpacity} strokeWidth={STAGE1_SPREAD_STYLE.primary.strokeWidth} />}
        {/* RSP curve (solid) */}
        {rspPath && !hidden.rsp && <path d={rspPath} fill="none" stroke="#213428" strokeWidth={1.5} />}
        {/* Primary average (dashed) */}
        {avgPath && !hidden.avg && <path d={avgPath} fill="none" stroke="#625143" strokeWidth={1} strokeDasharray="3,2" />}
        {/* Frequency responsible for a failed criterion */}
        {markers.map((m, i) => (
          <g key={`${m.parameter}-${m.group}-${i}`} data-failure-marker={`${m.parameter}-${m.group}`}>
            <line x1={sx(m.hz)} x2={sx(m.hz)} y1={GRAPH_PADDING.top} y2={height - GRAPH_PADDING.bottom}
              stroke="#8A2A1B" strokeWidth={0.8} strokeDasharray="2,2" />
            <text x={Math.min(sx(m.hz) + 2, width - 26)} y={GRAPH_PADDING.top + 7 + i * 7} fontSize="6.5" fill="#8A2A1B">
              {`${Math.round(m.hz)} Hz`}
            </text>
          </g>
        ))}
        {/* Discreet dB axis labels (left edge) */}
        <text x={2} y={Math.max(dbTopY + 5, 7)} fontSize="6.5" fill="#A89B89" textAnchor="start">{`${yMax}`}</text>
        <text x={2} y={dbMidY + 2} fontSize="6.5" fill="#A89B89" textAnchor="start">{`${dbLabelMid}`}</text>
        <text x={2} y={Math.min(dbBottomY - 1, height - 12)} fontSize="6.5" fill="#A89B89" textAnchor="start">{`${yMin}`}</text>
        {/* X-axis labels */}
        {TICKS_HZ.filter((hz) => hz >= fMin - 1e-6 && hz <= fMax + 1e-6).map((hz, i, all) => (
          <text key={hz} x={sx(hz)} y={height - 3} fontSize="7" fill="#8A7B6A"
            textAnchor={i === 0 ? "start" : i === all.length - 1 ? "end" : "middle"}>{`${hz} Hz`}</text>
        ))}
      </svg>
      {showLegend && (
        <>
          <div className="flex flex-wrap items-center gap-x-3 mt-0.5 text-[8px] text-[#8A7B6A]" data-stage1-graph-legend-toggles={interactiveLegend ? "true" : undefined}>
            {legendEntries.map((entry) => interactiveLegend ? (
              <button key={entry.key} type="button" aria-pressed={!hidden[entry.key]}
                onClick={() => toggle(entry.key)}
                className={`flex items-center gap-1 py-1 cursor-pointer select-none ${hidden[entry.key] ? "opacity-40 line-through" : ""}`}
                style={{ touchAction: "manipulation" }}>
                {entry.swatch}
                {entry.label}
              </button>
            ) : (
              <span key={entry.key} className="flex items-center gap-1">
                {entry.swatch}
                {entry.label}
              </span>
            ))}
          </div>
          <div className="text-[8px] text-[#8A7B6A] mt-0.5">
            Predicted relative room response · not product-specific SPL
          </div>
        </>
      )}
    </div>
  );
}