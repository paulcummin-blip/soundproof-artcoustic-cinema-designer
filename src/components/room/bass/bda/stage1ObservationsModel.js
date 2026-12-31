// stage1ObservationsModel.js
// ---------------------------------------------------------------------------
// Presentation model for "Acoustic observations" in the Stage 1 detailed analysis.
//
// DISPLAY ONLY. Every figure is evidence the options already carry: the
// suitability measures (deviation from target / from the RSP, with the frequency
// that set them) and the 20-80 Hz screening depressions. It adds no criterion and
// no threshold: results are judged only against the limits already in use (RP22 P19
// Level 1, the Artcoustic provisional seat limit) and a depression is called out
// only when it reaches the existing Stage 1 broad-null depth. The recorded evidence
// carries no sign for the target deviations, so peaks are not distinguished from
// dips there; cancellations come from the depression evidence alone.
// ---------------------------------------------------------------------------

import { STAGE1_NULL_RULE } from "@/components/room/bass/stage1/stage1Constants";

const BROAD_DEPTH_DB = STAGE1_NULL_RULE.broadDepthDb;

export const OBSERVATION_GROUPS = [
  { id: "target", label: "Response against the target" },
  { id: "cancellations", label: "Cancellations" },
  { id: "seating", label: "Seating inconsistencies" },
];

const VALUE_ROWS = [
  { id: "rsp", group: "target", label: "Reference position (RSP)", sub: "Departure from target" },
  { id: "primaryResponse", group: "target", label: "Primary seats", sub: "Maximum deviation from target" },
  { id: "primary", group: "seating", label: "Primary seats", sub: "Maximum deviation from reference position" },
  { id: "secondary", group: "seating", label: "Secondary seats", sub: "Maximum deviation from reference position" },
];

const DEPRESSION_ROWS = [
  { id: "rspdep", label: "At the RSP", sub: "Deepest cancellation, 20–80 Hz" },
  { id: "pridep", label: "At a Primary seat", sub: "Deepest cancellation, 20–80 Hz" },
];

function valueCell(cell, measure) {
  if (!cell || ["unable", "none", "unrecorded"].includes(cell.status)) {
    const text = cell?.status === "none" ? "No seats in this group" : "Not yet assessed";
    return { kind: "text", text };
  }
  const verdict = cell.status === "fail" ? "improve" : cell.status === "pass" ? "good" : "neutral";
  return {
    kind: "value",
    valueText: cell.valueText,
    hz: cell.hz || "",
    wholeDb: cell.wholeDb || 0,
    limit: measure.limit,
    verdict,
    label: verdict === "improve" ? "Review placement-stage target" : "",
  };
}

function depressionCell(cell) {
  if (!cell) return { kind: "text", text: "Not in saved evidence" };
  if (cell.value >= BROAD_DEPTH_DB) {
    return {
      kind: "value", valueText: cell.text, hz: cell.hz, wholeDb: cell.value,
      limit: BROAD_DEPTH_DB, verdict: "improve", label: "Review during calibration",
    };
  }
  // Below the existing broad-cancellation depth: not presented as a concern, and
  // no frequency is shown on its own.
  return { kind: "text", text: `None significant (largest ${cell.text})`, muted: true };
}

/**
 * @param {{columns:object[], measures:object[], max:number}} suitability
 * @param {{measures:object[]}} screening
 */
export function buildObservationsModel(suitability, screening) {
  const columns = suitability.columns.map((c) => ({ key: c.key, quantity: c.quantity }));
  const rows = [];
  for (const row of VALUE_ROWS) {
    const measure = suitability.measures.find((m) => m.id === row.id);
    if (!measure) continue;
    rows.push({ ...row, cells: measure.cells.map((cell) => valueCell(cell, measure)) });
  }
  for (const row of DEPRESSION_ROWS) {
    const measure = screening.measures.find((m) => m.id === row.id);
    if (!measure) continue;
    rows.push({ ...row, group: "cancellations", cells: columns.map((_, i) => depressionCell(measure.cells[i])) });
  }
  const max = Math.max(suitability.max, BROAD_DEPTH_DB * 1.5, ...rows.flatMap((r) => r.cells.map((c) => c.wholeDb || 0)));
  return { columns, rows, max };
}