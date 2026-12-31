// stage1ComparisonModel.js
// ---------------------------------------------------------------------------
// Presentation model for the shared Stage 1 acoustic comparison table.
//
// DISPLAY ONLY. Reads the qualification evidence each option already carries
// (via buildEvidenceRows / the verdict's own evidence) and arranges it for
// side-by-side reading. It calculates nothing, changes no criterion, threshold,
// ranking or RP22 grade, and never ranks or names an overall winner.
//
// Highlighting: within ONE metric, the strongest (lowest) whole-dB result is
// flagged; results equal at the displayed precision are all flagged. Quantity,
// cost and any commercial factor are never inputs.
// ---------------------------------------------------------------------------

import { buildEvidenceRows, formatDeviationDb, roundDb } from "./stage1QualificationDisplay";
import { presentationStateOf } from "./stage1PresentationState";
import { toneForFigure } from "./stage1ToneStyle";

// Response quality (how closely a seat follows the target) and consistency (how
// alike the seats are) are separate measures. A Primary seat at the RSP is 0 dB
// from it whatever its response looks like, so the quality row sits beside the
// consistency row rather than being implied by it. Response quality is evidence
// the preference reads, not a qualification criterion: it has no pass/fail limit.
export const COMPARISON_METRICS = [
  { id: "rsp", label: "Reference position response", sub: "Deviation from target", short: "reference position response" },
  { id: "primaryResponse", label: "Primary seat response", sub: "Maximum deviation from target", short: "primary seat response against the target", evidenceOnly: true },
  { id: "primary", label: "Primary seating consistency", sub: "Maximum deviation from reference position", short: "primary seating consistency" },
  { id: "secondary", label: "Secondary seating consistency", sub: "Maximum deviation from reference position", short: "secondary seating consistency" },
];

/** The unrounded deviation behind one metric, from the option's own evidence. */
function rawValue(recommendation, id) {
  const ev = recommendation?.evidence;
  if (!ev) return null;
  if (id === "rsp") return ev.p19?.deviationDb;
  if (id === "primaryResponse") return ev.responseQuality?.primary?.worstDb;
  return ev.p20?.[id]?.worstDb;
}

// The row for an evidence-only measure: a figure with no criterion to pass or fail.
function evidenceOnlyRow(recommendation, ready, id) {
  const value = ready ? rawValue(recommendation, id) : null;
  return Number.isFinite(value)
    ? { status: "info", valueText: formatDeviationDb(value), detail: "" }
    : { status: "unrecorded", valueText: "", detail: "" };
}

/** Whole-dB (nearest) value shown for a metric; null when unavailable. */
export function metricWholeDb(recommendation, id) {
  return roundDb(rawValue(recommendation, id));
}

// qualifies = every criterion met; primary = RSP and Primary met, Secondary still
// to optimise; optimise = RSP or Primary not met; unable = insufficient evidence.
function stateOf(option) {
  const state = presentationStateOf(option);
  return state === "recommended" ? "qualifies" : state;
}

// A short note beside an affected figure. A failed figure carries no note: its
// colour states the result. Rounding and RP22 grading are kept distinct: the RP22
// P19 figure is graded on whole dB rounded DOWN, so a value that displays above
// the shown limit can still meet Level 1.
function noteFor(row, recommendation) {
  if (row.status === "fail") return "";
  if (row.id === "rsp" && row.status === "pass" && row.detail) {
    const graded = Math.floor(Number(recommendation?.evidence?.p19?.deviationDb));
    return `Meets RP22 Level 1 (graded ±${graded} dB)`;
  }
  return "";
}

/**
 * @param {object[]} options  the ordered Stage 1 options (null slots allowed)
 * @param {object[]} seatingPositions
 */
export function buildComparisonModel(options, seatingPositions = []) {
  const columns = (options || []).filter(Boolean).map((option) => {
    const ready = option.ready === true;
    const recommendation = ready ? option.recommendation : null;
    const rows = buildEvidenceRows(recommendation);
    return {
      key: option.evidenceKey || `q${option.quantity}`,
      quantity: option.quantity,
      ready,
      rec: option.recommendation || null,
      state: stateOf(option),
      rows,
    };
  });

  const withEvidence = columns.filter((c) => c.rec?.evidence);
  const hasSecondary = withEvidence.length
    ? withEvidence.some((c) => c.rows.find((r) => r.id === "secondary")?.status !== "none")
    : (seatingPositions || []).some((s) => s?.priority === "secondary");

  const shown = (m) => (m.id === "secondary" ? hasSecondary
    : m.evidenceOnly ? columns.some((c) => c.ready && metricWholeDb(c.rec, m.id) !== null) : true);
  const metrics = COMPARISON_METRICS.filter(shown).map((metric) => {
    const values = columns.map((c) => (c.ready ? metricWholeDb(c.rec, metric.id) : null));
    const comparable = values.filter((v) => v !== null);
    const best = comparable.length >= 2 ? Math.min(...comparable) : null;
    return {
      ...metric,
      // RSP and Primary carry the strongest emphasis; Secondary is supporting.
      emphasis: metric.id === "secondary" ? "supporting" : "primary",
      cells: columns.map((c, i) => {
        const row = metric.evidenceOnly ? evidenceOnlyRow(c.rec, c.ready, metric.id) : c.rows.find((r) => r.id === metric.id);
        return {
          columnKey: c.key,
          status: row.status,
          valueText: row.valueText,
          wholeDb: values[i],
          strongest: best !== null && values[i] === best,
          // Absolute performance (not relative rank): drives the figure colour.
          tone: c.ready ? toneForFigure(row.status, metric.id, rawValue(c.rec, metric.id)) : null,
          note: noteFor(row, c.ready ? c.rec : null),
          title: row.detail || "",
        };
      }),
    };
  });

  return { columns, metrics, hasSecondary };
}