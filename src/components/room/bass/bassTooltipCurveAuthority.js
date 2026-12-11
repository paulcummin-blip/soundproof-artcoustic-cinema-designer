// bassTooltipCurveAuthority.js
//
// Pure curve-authority resolver for the Bass Response graph tooltip.
//
// Determines which plotted response curve is being INSPECTED, reads its SPL from
// the pre-interpolated chartData row, and independently reads the House Target
// SPL from the same row.
//
// INSPECTED CURVE
//   When the cursor's graph position (cursorSpl) is known, the inspected curve
//   is the plotted response curve whose value at the cursor frequency is NEAREST
//   the cursor. This is what makes several simultaneous seat curves (all-seats
//   preview, several selected seats, per-seat Final EQ) resolve to the one the
//   designer is actually pointing at, and it guarantees the SPL shown is the
//   value of a plotted curve — never a bare cursor coordinate.
//   When the cursor position is unknown, the highest-priority VISIBLE response
//   curve is used:
//     real-seat-overlay > post-eq > rsp > raw > room-response-preview >
//     room-response > maximum-spl > product-maximum
//
// The House Target is NEVER the inspected response — it is always a comparison
// reference. A target delta is only reported for response curves, not for the
// capability (maximum) ceilings.
//
// Interpolation method: the chartData row is already pre-interpolated by
// mergeBassGraphSeries (bassGraphSeriesAlignment.js) using LOG-SPACE LINEAR
// interpolation:
//   ratio = log(f / f_low) / log(f_high / f_low)
//   value = v_low + (v_high - v_low) * ratio
// The tooltip reads the pre-interpolated value at the chartData frequency
// point — no additional interpolation is needed. The value matches the plotted
// curve exactly because both consume the same chartData row.
//
// Smoothing parity: the chartData is built from the visible series, which are
// built with the current smoothingMode. The tooltip reads from the same row, so
// it automatically reflects the displayed smoothing.

const RESPONSE_KIND_PRIORITY = [
  // real-seat-overlay takes priority over post-eq: when a specific seat is
  // selected (e.g. R1S2), the tooltip must interrogate that seat's response,
  // not the RSP EQ curve.
  { kind: "real-seat-overlay", label: "SEAT RESPONSE" },
  { kind: "post-eq", label: "FINAL EQ RESPONSE" },
  { kind: "rsp", label: "RSP RESPONSE" },
  { kind: "raw", label: "RAW RESPONSE" },
  { kind: "room-response-preview", label: "ROOM RESPONSE PREVIEW" },
  { kind: "room-response", label: "ROOM RESPONSE" },
  { kind: "maximum-spl", label: "SUBWOOFER MAXIMUM" },
  { kind: "product-maximum", label: "PRODUCT + ROOM MAXIMUM" },
];

// Plotted response curves that are only ever inspected by proximity (parameter
// focus overlays). They never take part in the priority fallback.
const FOCUS_RESPONSE_KINDS = [
  { kind: "reference-eq", label: "REFERENCE EQ RESPONSE" },
  { kind: "focus-operating-response", label: "OPERATING RESPONSE" },
  { kind: "focus-selected-seat", label: "SELECTED SEAT RESPONSE" },
  { kind: "focus-worst-seat", label: "WORST SEAT RESPONSE" },
  { kind: "focus-best-seat", label: "BEST SEAT RESPONSE" },
];

// Capability ceilings: inspectable, but never compared with the target.
const CEILING_KINDS = new Set(["maximum-spl", "product-maximum"]);
const TARGET_KINDS = new Set(["house-curve", "normalized-target"]);

const DEFAULT_LABEL = new Map([...RESPONSE_KIND_PRIORITY, ...FOCUS_RESPONSE_KINDS].map((e) => [e.kind, e.label]));
const PRIORITY_INDEX = new Map(RESPONSE_KIND_PRIORITY.map((e, i) => [e.kind, i]));

const isFin = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));

// A series that belongs to one named seat (not the RSP) is named after the seat,
// so several seat curves are never all reported as "FINAL EQ RESPONSE".
function labelFor(series) {
  const kind = series.kind;
  const fallback = DEFAULT_LABEL.get(kind) || "RESPONSE";
  const own = series.label ? String(series.label) : null;
  if (!own) return fallback;
  if (kind === "real-seat-overlay") return `${own} RESPONSE`;
  if (kind === "post-eq") return series.id === "rsp-eq" ? fallback : own;
  if (kind === "raw") return series.id === "rsp-raw" ? fallback : own;
  if (kind === "room-response-preview") return own;
  if (FOCUS_RESPONSE_KINDS.some((e) => e.kind === kind)) return own;
  return fallback;
}

function nearestInspectedSeries(seriesList, row, cursorSpl) {
  let best = null;
  for (const series of seriesList) {
    if (!series || !DEFAULT_LABEL.has(series.kind)) continue;
    const v = row[`spl_${series.id}`];
    if (!isFin(v)) continue;
    const distance = Math.abs(Number(v) - cursorSpl);
    const priority = PRIORITY_INDEX.has(series.kind) ? PRIORITY_INDEX.get(series.kind) : RESPONSE_KIND_PRIORITY.length;
    if (!best || distance < best.distance - 1e-9
      || (Math.abs(distance - best.distance) <= 1e-9 && priority < best.priority)) {
      best = { series, distance, priority };
    }
  }
  return best?.series || null;
}

function prioritySeries(seriesList) {
  for (const { kind } of RESPONSE_KIND_PRIORITY) {
    const found = seriesList.find((s) => s?.kind === kind);
    if (found) return found;
  }
  return null;
}

/**
 * Resolve the tooltip curve authority at the cursor frequency.
 *
 * @param {Object}  row            - The chartData row at the cursor frequency (payload[0].payload)
 * @param {Array}   series         - Visible series metadata array (multiSeries)
 * @param {string|null} fallbackDataKey - payload[0].dataKey (non-multi mode fallback)
 * @param {number|null} cursorSpl  - SPL at the cursor's vertical position, used only to
 *                                   choose WHICH plotted curve is inspected
 * @returns {{ frequency, activeCurveId, activeCurveKind, activeCurveLabel, activeCurveColor,
 *             responseSpl, targetSpl, delta, aboveTarget } | null}
 */
export function resolveTooltipCurveAuthority({ row, series = [], fallbackDataKey = null, cursorSpl = null }) {
  if (!row) return null;

  const frequency = isFin(row.frequency) ? Number(row.frequency) : null;
  const seriesList = Array.isArray(series) ? series : [];

  // ── Inspected response curve ──
  const active = (isFin(cursorSpl) ? nearestInspectedSeries(seriesList, row, Number(cursorSpl)) : null)
    || prioritySeries(seriesList);

  // Response SPL from the inspected curve's column in the chartData row
  let responseSpl = null;
  if (active) {
    const v = row[`spl_${active.id}`];
    if (isFin(v)) responseSpl = Number(v);
  }
  // Fallback for non-multi mode (series=[]): use the payload's own dataKey
  // (splGood / splBad / spl — these are actual response values, never the target)
  if (responseSpl === null && fallbackDataKey) {
    const v = row[fallbackDataKey];
    if (isFin(v)) responseSpl = Number(v);
  }

  // ── House Target SPL (independent of response — comparison only) ──
  const targetSeries = seriesList.find((s) => TARGET_KINDS.has(s?.kind)) || null;
  let targetSpl = null;
  if (targetSeries) {
    const v = row[`spl_${targetSeries.id}`];
    if (isFin(v)) targetSpl = Number(v);
  }

  // ── Delta (response - target, computed independently; not for ceilings) ──
  let delta = null;
  let aboveTarget = null;
  if (responseSpl !== null && targetSpl !== null && !CEILING_KINDS.has(active?.kind)) {
    delta = responseSpl - targetSpl;
    aboveTarget = delta >= 0;
  }

  return {
    frequency,
    activeCurveId: active ? active.id : null,
    activeCurveKind: active ? active.kind : null,
    activeCurveLabel: active ? labelFor(active) : null,
    activeCurveColor: active?.color || null,
    responseSpl,
    targetSpl,
    delta,
    aboveTarget,
  };
}