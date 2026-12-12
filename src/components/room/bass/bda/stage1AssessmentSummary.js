// stage1AssessmentSummary.js
// ---------------------------------------------------------------------------
// One concise, room-specific engineering summary beneath the Stage 1
// comparison. Built only from the evidence the comparison table already shows
// (and the ranking the verdict already recorded). It adds no calculation, names
// no winner among qualifying arrangements, and says nothing about cost or
// commercial value: differences are stated as acoustic facts at the whole-dB
// precision displayed. Where a simpler layout is preferred, or an additional
// location is justified, the sentence names the acoustic measure and the
// improvement behind it (stage1SimplerLayoutPreference).
// ---------------------------------------------------------------------------

import { buildComparisonModel } from "./stage1ComparisonModel";

const arrangement = (q) => `${q}-sub`;

function list(items) {
  if (items.length <= 1) return items[0] || "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function theArrangements(quantities) {
  return `the ${list(quantities.map(arrangement))} arrangement${quantities.length > 1 ? "s" : ""}`;
}

const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// The criteria an arrangement does not meet, by name only ("primary seating
// consistency"). The figures, limits and frequencies are in the comparison table
// and the Detailed acoustic analysis, so the conclusion does not repeat them.
// Any failure, including a marginal one, is named: it is never presented as met.
function limitation(column, metrics) {
  const names = column.rows.filter((r) => r.status === "fail")
    .map((r) => metrics.find((m) => m.id === r.id)?.short || r.label);
  return list([...new Set(names)]);
}

// How the qualifying arrangements differ, metric by metric, at displayed
// precision. Differences of 2 dB or more are named; otherwise they are small.
function differenceSentences(model, states = ["qualifies"], metricIds = null, scope = "") {
  const out = [];
  let anyDifference = false;
  for (const metric of model.metrics) {
    if (metricIds && !metricIds.includes(metric.id)) continue;
    const pairs = metric.cells
      .map((cell, i) => ({ q: model.columns[i].quantity, db: cell.wholeDb, state: model.columns[i].state }))
      .filter((p) => p.db !== null && states.includes(p.state));
    if (pairs.length < 2) continue;
    const lo = Math.min(...pairs.map((p) => p.db));
    const hi = Math.max(...pairs.map((p) => p.db));
    if (hi - lo >= 1) anyDifference = true;
    if (hi - lo < 2) continue;
    const tight = pairs.filter((p) => p.db === lo).map((p) => p.q);
    const wide = pairs.filter((p) => p.db === hi).map((p) => p.q);
    out.push(`${sentence(metric.short)} is tightest with ${theArrangements(tight)} (±${lo} dB) and widest with ${theArrangements(wide)} (±${hi} dB).`);
  }
  if (out.length) return out;
  return [anyDifference
    ? `The differences between them${scope} are small, within 1 dB at the precision shown.`
    : `They are acoustically equivalent${scope} at the precision shown.`];
}

// Why a simpler layout is preferred (or why an additional location is justified),
// in acoustic terms only: the measure that improves and by how much. The
// preference itself is resolved once, with the tiers (stage1SimplerLayoutPreference).
function simplerLayoutLines(cols) {
  const pref = cols.map((c) => c.rec?.simplerLayout).find(Boolean);
  if (!pref) return [];
  const db = (x) => x.toFixed(1);
  const lines = pref.earned.map((e) => `The ${arrangement(e.to)} arrangement improves ${e.metric} by ${db(e.improvementDb)} dB over the ${arrangement(e.from)} arrangement, a meaningful improvement.`);
  if (pref.notEarned.length) {
    const quantities = pref.notEarned.map((n) => n.quantity);
    const largest = Math.max(...pref.notEarned.map((n) => n.improvementDb));
    lines.push(`${sentence(theArrangements(quantities))} ${quantities.length > 1 ? "improve" : "improves"} no measure by ${pref.thresholdDb} dB or more over the ${arrangement(pref.preferredQuantity)} arrangement (largest improvement ${db(largest)} dB), so the simpler ${arrangement(pref.preferredQuantity)} layout is preferred.`);
  }
  return lines;
}

/** @returns {string[]} concise sentences; empty when there is nothing to assess */
export function buildAssessmentSummary(options, seatingPositions = []) {
  const model = buildComparisonModel(options, seatingPositions);
  const lines = buildBaseSummary(model);
  return lines.length ? [...lines, ...simplerLayoutLines(model.columns)] : lines;
}

function buildBaseSummary(model) {
  const cols = model.columns;
  if (!cols.length) return [];
  const qualifying = cols.filter((c) => c.state === "qualifies");
  const primaryOnly = cols.filter((c) => c.state === "primary");
  const optimise = cols.filter((c) => c.state === "optimise");
  const unable = cols.filter((c) => c.state === "unable");
  const lines = [];

  if (qualifying.length === cols.length) {
    lines.push(cols.length === 1
      ? `The ${arrangement(cols[0].quantity)} arrangement qualifies.`
      : `All ${cols.length} arrangements qualify.`);
    if (cols.length > 1) lines.push(...differenceSentences(model));
    return lines;
  }

  if (qualifying.length) {
    lines.push(`${sentence(theArrangements(qualifying.map((c) => c.quantity)))} ${qualifying.length > 1 ? "qualify" : "qualifies"} across the whole listening area.`);
    for (const c of primaryOnly) {
      lines.push(`The ${arrangement(c.quantity)} arrangement meets the RSP and Primary criteria; Secondary seating requires further optimisation.`);
    }
    for (const c of optimise) {
      const why = limitation(c, model.metrics);
      lines.push(`The ${arrangement(c.quantity)} arrangement does not yet qualify${why ? `: ${why}` : ""}.`);
    }
  } else if (primaryOnly.length) {
    // One conclusion: the RSP and Primary criteria are met, Secondary seating is
    // the remaining limit. The figures are in the table, not repeated here.
    const names = theArrangements(primaryOnly.map((c) => c.quantity));
    lines.push(`${sentence(names)} meet${primaryOnly.length > 1 ? "" : "s"} the RSP and Primary criteria; Secondary seating is the remaining limit.`);
    if (primaryOnly.length > 1) lines.push(...differenceSentences(model, ["primary"], ["rsp", "primary"], " at the RSP and Primary seats"));
    for (const c of optimise) {
      const why = limitation(c, model.metrics);
      lines.push(`The ${arrangement(c.quantity)} arrangement does not yet meet the RSP or Primary criteria${why ? `: ${why}` : ""}.`);
    }
  } else if (optimise.length) {
    lines.push("No arrangement meets the acoustic criteria.");
    const best = optimise.find((c) => c.rec?.tier === "best_available");
    if (best) {
      const why = limitation(best, model.metrics);
      lines.push(`The best available acoustic result is the ${arrangement(best.quantity)} arrangement${why ? `, limited by ${why}` : ""}.`);
      const equivalent = best.rec?.acousticRank?.equivalentQuantities;
      if (equivalent?.length) {
        lines.push(`It is acoustically equivalent at the precision shown to ${theArrangements(equivalent)}.`);
      }
    }
  } else {
    lines.push("Acoustic evidence is not yet available for these arrangements.");
  }

  if (unable.length && (qualifying.length || primaryOnly.length || optimise.length)) {
    lines.push(`Evidence for ${theArrangements(unable.map((c) => c.quantity))} is incomplete, so ${unable.length > 1 ? "they cannot" : "it cannot"} be assessed.`);
  }
  return lines;
}