// stage1AssessmentSummary.js
// ---------------------------------------------------------------------------
// One concise, room-specific engineering summary beneath the Stage 1
// comparison. Built only from the evidence the comparison table already shows
// (and the ranking the verdict already recorded). It adds no calculation, names
// no winner among qualifying arrangements, and says nothing about quantity,
// cost or value: differences are stated as acoustic facts at the whole-dB
// precision displayed.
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

// "primary seating consistency ±9 dB at 80 Hz exceeds ±6 dB" for each failed
// criterion; a marginal failure says so rather than looking like a pass.
function limitation(column, metrics) {
  const parts = column.rows.filter((r) => r.status === "fail").map((r) => {
    const name = metrics.find((m) => m.id === r.id)?.short || r.label;
    const at = r.hzText ? ` ${r.hzText}` : "";
    const limit = (r.limitText || "").replace(/^Limit /, "").replace(/ \(.*\)$/, "");
    return r.detail ? `${name} marginally exceeds ${limit}${at}` : `${name} ${r.valueText}${at} exceeds ${limit}`;
  });
  return parts.join("; ");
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

/** @returns {string[]} concise sentences; empty when there is nothing to assess */
export function buildAssessmentSummary(options, seatingPositions = []) {
  const model = buildComparisonModel(options, seatingPositions);
  const cols = model.columns;
  if (!cols.length) return [];
  const qualifying = cols.filter((c) => c.state === "qualifies");
  const primaryOnly = cols.filter((c) => c.state === "primary");
  const optimise = cols.filter((c) => c.state === "optimise");
  const unable = cols.filter((c) => c.state === "unable");
  const lines = [];

  if (qualifying.length === cols.length) {
    lines.push(cols.length === 1
      ? `The ${arrangement(cols[0].quantity)} arrangement qualifies and is suitable for this room.`
      : `All ${cols.length} arrangements qualify and are suitable for this room.`);
    if (cols.length > 1) lines.push(...differenceSentences(model));
    return lines;
  }

  if (qualifying.length) {
    lines.push(`${sentence(theArrangements(qualifying.map((c) => c.quantity)))} ${qualifying.length > 1 ? "qualify" : "qualifies"} across the whole listening area.`);
    for (const c of primaryOnly) {
      lines.push(`The ${arrangement(c.quantity)} arrangement meets the RSP and Primary criteria; Secondary seating requires further optimisation (${limitation(c, model.metrics)}).`);
    }
    for (const c of optimise) {
      const why = limitation(c, model.metrics);
      lines.push(`The ${arrangement(c.quantity)} arrangement does not yet qualify${why ? `: ${why}` : ""}.`);
    }
  } else if (primaryOnly.length) {
    // Lead with the strengths: the Reference Seating Position and Primary area.
    const names = theArrangements(primaryOnly.map((c) => c.quantity));
    const several = primaryOnly.length > 1;
    lines.push(`${sentence(names)} ${several ? "perform" : "performs"} well at the Reference Seating Position and across the Primary listening area, meeting the RSP and Primary criteria.`);
    if (several) lines.push(...differenceSentences(model, ["primary"], ["rsp", "primary"], " at the RSP and Primary seats"));
    // Then state the remaining limitation, accurately: full-area qualification is not yet met.
    const limits = primaryOnly.map((c) => (several ? `${limitation(c, model.metrics)} (${arrangement(c.quantity)})` : limitation(c, model.metrics)));
    lines.push(`Full-area qualification is not yet met: ${limits.join("; ")}.`);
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