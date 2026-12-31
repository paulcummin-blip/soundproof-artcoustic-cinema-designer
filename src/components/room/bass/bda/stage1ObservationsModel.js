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

import { detectBroadCancellations, PRIMARY_NULL_DEEP_DB as BROAD_DEPTH_DB } from "./stage1PrimaryNullMarkers";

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
  { id: "rspdep", label: "At the RSP", sub: "Deepest significant cancellation, 20–120 Hz" },
  { id: "pridep", label: "Primary seating", sub: "Deepest significant cancellation, 20–120 Hz" },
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

function depressionCell(events) {
  if (!events) return { kind: "text", text: "Not in saved evidence" };
  const deepest = events.reduce((best, e) => !best || e.depthDb > best.depthDb ? e : best, null);
  if (!deepest) return { kind: "text", text: "None significant", muted: true };
  return { kind: "value", valueText: `${Math.round(deepest.depthDb)} dB`,
    hz: `at ${Math.round(deepest.centreHz)} Hz · ${Math.round(deepest.widthHz)} Hz wide`,
    wholeDb: deepest.depthDb, limit: BROAD_DEPTH_DB, verdict: "improve", label: "Review during calibration" };
}

function rspCancellations(option) {
  const c = option?.qualificationCurves;
  if (!c?.frequencies?.length || c.rsp?.length !== c.frequencies.length) return null;
  return detectBroadCancellations(c.frequencies.map((frequency, i) => ({ frequency, spl: c.rsp[i] })));
}

export function buildObservationsModel(suitability, options) {
  const columns = suitability.columns.map((c) => ({ key: c.key, quantity: c.quantity }));
  const rows = [];
  for (const row of VALUE_ROWS) {
    const measure = suitability.measures.find((m) => m.id === row.id);
    if (!measure) continue;
    rows.push({ ...row, cells: measure.cells.map((cell) => valueCell(cell, measure)) });
  }
  for (const row of DEPRESSION_ROWS) {
    const events = columns.map(c => {
      const option = (Array.isArray(options) ? options : []).find(o => (o.evidenceKey || `q${o.quantity}`) === c.key);
      return row.id === "rspdep" ? rspCancellations(option) : option?.primaryCancellations;
    });
    if (events.every(e => e == null)) continue;
    rows.push({ ...row, group: "cancellations", cells: events.map(depressionCell) });
  }
  const max = Math.max(suitability.max, BROAD_DEPTH_DB * 1.5, ...rows.flatMap((r) => r.cells.map((c) => c.wholeDb || 0)));
  return { columns, rows, max };
}