// stage1DetailedAnalysisModel.js
// ---------------------------------------------------------------------------
// Presentation model for the redesigned Stage 1 "Detailed acoustic analysis".
//
// DISPLAY ONLY. It arranges the evidence each option already carries (the same
// rows as the comparison table, the 20-80 Hz screening context and the recorded
// simpler-layout preference) for side-by-side reading. It calculates nothing,
// changes no criterion, threshold, ranking or RP22 grade, and never names a
// winner by quantity or cost. Bars show recorded dB values only: they are not a
// score and not a pass/fail judgement (the tone follows the existing result).
// ---------------------------------------------------------------------------

import { PROVISIONAL_P20_LIMIT_DB } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { roundDbValue } from "@/components/utils/splDisplayFormatter";
import { buildComparisonModel } from "./stage1ComparisonModel";
import { layoutPlacementLabel } from "./stage1LayoutCardCopy";
import { p19LimitWholeDb, roundDb } from "./stage1QualificationDisplay";
import {
  PRESENTATION_LABEL,
  presentationDetailOfRecommendation,
} from "./stage1PresentationState";

const finite = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
const atHz = (hz) => (finite(hz) ? `at ${Math.round(Number(hz))} Hz` : "");

// Response against the target (no consistency implied) is kept visibly apart
// from consistency with the RSP.
export const SUITABILITY_GROUPS = [
  { id: "target", label: "Response against the target" },
  { id: "consistency", label: "Consistency with the RSP" },
];

const MEASURE_LABEL = {
  rsp: { label: "Reference position (RSP)", sub: "Deviation from target" },
  primaryResponse: { label: "Primary seat response", sub: "Maximum deviation from target" },
  primary: { label: "Primary seating consistency", sub: "Maximum deviation from reference position" },
  secondary: { label: "Secondary seating consistency", sub: "Maximum deviation from reference position" },
};

function limitFor(id, columns) {
  if (id === "rsp") return p19LimitWholeDb();
  if (id === "primaryResponse") return null;
  const ev = columns.map((c) => c.rec?.evidence).find(Boolean);
  return finite(ev?.limit) ? Number(ev.limit) : PROVISIONAL_P20_LIMIT_DB;
}

function hzFor(column, id) {
  if (id === "primaryResponse") return atHz(column.rec?.evidence?.responseQuality?.primary?.worstHz);
  return column.rows.find((r) => r.id === id)?.hzText || "";
}

/** Element 1 and 3: suitability by arrangement, response quality kept distinct. */
export function buildSuitabilityModel(options, seatingPositions = [], roomDims) {
  const cmp = buildComparisonModel(options, seatingPositions);
  const columns = cmp.columns.map((c) => ({
    key: c.key,
    quantity: c.quantity,
    placement: layoutPlacementLabel(options.find(o => o?.evidenceKey === c.key)?.familyLabel, options.find(o => o?.evidenceKey === c.key), roomDims),
    starting: options.find(o => o?.evidenceKey === c.key)?.isCurrent,
    state: c.state,
    // The comparison model names the all-met state "qualifies"; the dealer label is keyed "recommended".
    label: c.state === "optimise" ? "Placement target not met" : PRESENTATION_LABEL[c.state === "qualifies" ? "recommended" : c.state],
    detail: c.state === "primary"
      ? "Secondary seating outside the provisional limit"
      : presentationDetailOfRecommendation(c.rec),
    rec: c.rec,
    rows: c.rows,
  }));
  const measures = cmp.metrics.map((m) => ({
    id: m.id,
    ...MEASURE_LABEL[m.id],
    group: m.id === "rsp" || m.id === "primaryResponse" ? "target" : "consistency",
    emphasis: m.emphasis,
    limit: limitFor(m.id, columns),
    cells: m.cells.map((cell, i) => ({ ...cell, hz: hzFor(columns[i], m.id) })),
  }));
  const max = Math.max(
    12,
    ...measures.flatMap((m) => [m.limit ? m.limit * 2 : 0, ...m.cells.map((c) => c.wholeDb || 0)]),
  );
  return { columns, measures, max };
}

// One screening measure: value (dB) per arrangement, lower is better.
function depth(depression) {
  if (!finite(depression?.depthDb)) return null;
  return { value: Math.abs(Number(depression.depthDb)), text: `${roundDbValue(depression.depthDb)} dB`, hz: atHz(depression.centreHz) };
}
function spread(value) {
  const whole = roundDb(value);
  return whole === null ? null : { value: Math.abs(Number(value)), text: `${whole} dB`, hz: "" };
}

const SCREENING = [
  { id: "rspdep", label: "Deepest RSP depression", get: (s) => depth(s.deepestRspDepression) },
  { id: "pridep", label: "Deepest Primary depression", get: (s) => depth(s.deepestPrimaryDepression) },
  { id: "smooth", label: "Primary smoothness", get: (s) => (s.primarySeatCount > 0 ? spread(s.primaryResponseSmoothness) : null) },
  { id: "pvar", label: "Primary seat-to-seat variation", get: (s) => (s.primarySeatCount > 0 ? spread(s.worstPrimarySpatialVariation) : null) },
  { id: "secvar", label: "Secondary seat-to-seat variation", get: (s) => spread(s.secondarySpatialConsistency) },
];

/** Element 2: the 20-80 Hz screening context compared across arrangements. */
export function buildScreeningModel(options) {
  const columns = (options || []).filter(Boolean).map((o) => ({
    key: o.evidenceKey || `q${o.quantity}`,
    quantity: o.quantity,
    screening: o.ready ? o.screening || null : null,
  }));
  const measures = SCREENING.map((m) => {
    const cells = columns.map((c) => (c.screening ? m.get(c.screening) : null));
    const values = cells.filter(Boolean).map((c) => c.value);
    const best = values.length >= 2 ? Math.min(...values.map((v) => Math.round(v))) : null;
    return {
      id: m.id,
      label: m.label,
      max: Math.max(6, ...values),
      cells: cells.map((cell) => (cell ? { ...cell, strongest: best !== null && Math.round(cell.value) === best } : null)),
    };
  }).filter((m) => m.cells.some(Boolean));

  const severe = columns.map((c) => {
    const s = c.screening;
    if (!s || !finite(s.primarySeatsWithSevereBroadNulls)) return null;
    return { count: Number(s.primarySeatsWithSevereBroadNulls), seats: finite(s.primarySeatCount) ? Number(s.primarySeatCount) : null };
  });
  return { columns, measures, severe: severe.some(Boolean) ? severe : null };
}

/** Element 4: the recorded meaningful-improvement comparison behind the preference. */
export function buildImprovementModel(options) {
  const pref = (options || []).map((o) => o?.recommendation?.simplerLayout).find(Boolean);
  if (!pref) return null;
  const earned = pref.earned.map((e) => ({
    key: `e${e.from}-${e.to}-${e.metricId}`,
    text: `${e.to} vs ${e.from} subwoofer${e.from === 1 ? "" : "s"}`,
    metric: e.metric,
    improvementDb: Number(e.improvementDb),
    outcome: "meaningful",
  }));
  const notEarned = pref.notEarned.map((n) => ({
    key: `n${n.quantity}-${n.reason}`,
    text: `${n.quantity} vs ${pref.preferredQuantity} subwoofer${pref.preferredQuantity === 1 ? "" : "s"}`,
    metric: n.reason === "rsp_only" ? "RSP only" : n.metric || "Primary and Secondary seating",
    improvementDb: Number(n.improvementDb),
    outcome: n.reason === "primary_deterioration" ? "traded" : n.reason === "rsp_only" ? "rsp_only" : "below",
  }));
  const items = [...earned, ...notEarned].filter((i) => Number.isFinite(i.improvementDb));
  if (!items.length) return null;
  return {
    thresholdDb: pref.thresholdDb,
    items,
    max: Math.max(pref.thresholdDb * 2, ...items.map((i) => i.improvementDb)),
  };
}