// stage1AssessmentSummary.js
// ---------------------------------------------------------------------------
// The short, dealer-facing conclusion beneath the Stage 1 comparison: what ADI
// recommends and why, in plain language. Built only from the evidence the
// comparison table already shows (and the tiers and simpler-layout preference the
// verdict already recorded). It adds no calculation, names no winner among
// qualifying arrangements by cost or quantity, and says nothing about price.
//
// It states the conclusion once. Figures, the 2 dB decision threshold and the
// measure-by-measure comparison live in the comparison table and the Detailed
// acoustic analysis (stage1PreferenceExplanation.preferenceDetailLines), and the
// per-seating-group state belongs to the seating assessment, so none of it is
// repeated here.
// ---------------------------------------------------------------------------

import { buildComparisonModel } from "./stage1ComparisonModel";
import { bestAcousticLayoutKeys } from './stage1LayoutCardCopy';
import { practicalNoteClauses, preferenceLines, subs, subsList } from "./stage1PreferenceExplanation";

const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const list = (items) => (items.length <= 1
  ? (items[0] || "")
  : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
const numeral = (q) => `${q} ${q === 1 ? "subwoofer" : "subwoofers"}`;
const plural = (quantities) => quantities.length > 1 || quantities[0] !== 1;

// The criteria an arrangement does not meet, by name only ("primary seating
// consistency"). Any failure, including a marginal one, is named: it is never
// presented as met.
function limitation(column, metrics) {
  const names = column.rows.filter((r) => r.status === "fail")
    .map((r) => metrics.find((m) => m.id === r.id)?.short || r.label);
  return list([...new Set(names)]);
}

function leadLines(top, group, pref) {
  const quantities = group.map((c) => c.quantity);
  const preferred = pref?.preferredQuantity ?? (group.length === 1 ? quantities[0] : null);
  if (top === "qualifies") {
    return preferred !== null
      ? [`ADI recommends ${numeral(preferred)}.`]
      : [`${cap(subsList(quantities))} ${plural(quantities) ? "show" : "shows"} good performance.`];
  }
  if (preferred !== null) {
    return [`ADI recommends ${numeral(preferred)}, which ${preferred === 1 ? "performs" : "perform"} well at the RSP and primary seating. Secondary seating could be improved.`];
  }
  return [`${cap(subsList(quantities))} ${plural(quantities) ? "perform" : "performs"} well at the RSP and primary seating; secondary seating could be improved.`];
}

function bestAvailableLines(optimise, metrics) {
  const lines = ["No arrangement yet gives good performance across the listening area."];
  const best = optimise.find((c) => c.rec?.tier === "best_available");
  if (!best) return { lines, best: null };
  const why = limitation(best, metrics);
  lines.push(`The best available acoustic result is ${numeral(best.quantity)}${why ? `, limited by ${why}` : ""}.`);
  const equivalent = best.rec?.acousticRank?.equivalentQuantities;
  if (equivalent?.length) lines.push(`It is acoustically equivalent at the precision shown to ${subsList(equivalent)}.`);
  return { lines, best };
}

/** @returns {string[]} concise sentences; empty when there is nothing to assess */
export function buildAssessmentSummary(options, seatingPositions = []) {
  const model = buildComparisonModel(options, seatingPositions);
  const cols = model.columns;
  if (!cols.length) return [];
  const by = (state) => cols.filter((c) => c.state === state);
  const qualifying = by("qualifies");
  const primaryOnly = by("primary");
  const optimise = by("optimise");
  const unable = by("unable");
  const basePreference = cols.map((c) => c.rec?.simplerLayout).find(Boolean) || null;
  const hasCurrentEvidence = (options || []).filter(Boolean).every(o => o.preliminaryAcoustics);
  const leadingKeys = hasCurrentEvidence ? bestAcousticLayoutKeys(options) : [];
  const leader = leadingKeys.length === 1 ? cols.find(c => c.key === leadingKeys[0]) : null;
  const pref = leadingKeys.length
    ? { earned: [], notEarned: [], ...(basePreference?.preferredQuantity === leader?.quantity ? basePreference : {}),
      preferredQuantity: leader && ['qualifies', 'primary'].includes(leader.state) ? leader.quantity : null }
    : basePreference;

  const top = qualifying.length ? "qualifies" : primaryOnly.length ? "primary" : optimise.length ? "optimise" : null;
  if (!top) return ["Acoustic evidence is not yet available for these arrangements."];

  const lines = [];
  if (top === "optimise") {
    const best = bestAvailableLines(optimise, model.metrics);
    lines.push(...best.lines);
    // The preference is explained here only when it agrees with the best
    // available result; otherwise it stays in the detailed analysis.
    if (best.best && pref?.preferredQuantity === best.best.quantity) lines.push(...preferenceLines(pref));
  } else {
    if (leader && leader.state !== top) {
      lines.push(`The highest-ranked seat performance is ${numeral(leader.quantity)}, limited by ${limitation(leader, model.metrics) || 'its provisional assessment'}.`);
    } else lines.push(...leadLines(top, by(top), pref), ...preferenceLines(pref));
  }

  if (top === "qualifies" && primaryOnly.length) {
    const quantities = primaryOnly.map((c) => c.quantity);
    lines.push(`${cap(subsList(quantities))} ${plural(quantities) ? "perform" : "performs"} well at the RSP and primary seating; secondary seating could be improved.`);
  }
  if (top !== "optimise") {
    const notes = cols.map((c) => c.rec?.practicalNotes).find(Boolean) || [];
    for (const c of optimise) {
      const why = limitation(c, model.metrics);
      // A meaningful practical finding about this arrangement is stated with its limitation.
      const { gives, but } = practicalNoteClauses(notes.find((n) => n.quantity === c.quantity));
      if (gives) {
        lines.push(`${cap(subs(c.quantity))} ${c.quantity === 1 ? "gives" : "give"} ${gives}${but ? `, but ${but}` : ""}${why ? `; ${why} could be improved` : ""}.`);
        continue;
      }
      lines.push(top === "qualifies"
        ? `${cap(subs(c.quantity))} could be improved${why ? ` in ${why}` : ""}.`
        : `${cap(subs(c.quantity))} could be improved at the RSP or primary seating${why ? `: ${why}` : ""}.`);
    }
  }
  if (unable.length) {
    const quantities = unable.map((c) => c.quantity);
    lines.push(`${cap(subsList(quantities))} ${plural(quantities) ? "have" : "has"} not yet been assessed.`);
  }
  return lines;
}

/** Presentation only: identify the same preferred quantity already used by leadLines.
 * Do not label a best-available but unqualified arrangement as recommended.
 */
export function preferredComparisonQuantity(model) {
  const columns = model?.columns || [];
  const group = columns.filter(c => c.state === "qualifies");
  const eligible = group.length ? group : columns.filter(c => c.state === "primary");
  const pref = columns.map(c => c.rec?.simplerLayout).find(Boolean);
  return eligible.some(c => c.quantity === pref?.preferredQuantity) ? pref.preferredQuantity
    : eligible.length === 1 ? eligible[0].quantity : null;
}

/** A short design explanation where the table itself demonstrates a clear trade-off.
 * This is copy only: the recommended quantity is never inferred from the figures.
 */
export function seatingTradeOffAdvice(model) {
  const preferred = preferredComparisonQuantity(model);
  const pref = model.columns.map(c => c.rec?.simplerLayout).find(Boolean);
  const rejected = pref?.notEarned?.filter(n => n.reason === "primary_deterioration") || [];
  if (preferred == null || rejected.length !== 1 || pref?.earned?.length) return null;
  const other = rejected[0].quantity;
  const a = model.columns.find(c => c.quantity === preferred);
  const b = model.columns.find(c => c.quantity === other && c.ready);
  if (!a || !b) return null;
  const value = (metric, col) => model.metrics.find(m => m.id === metric)?.cells.find(c => c.columnKey === col.key)?.wholeDb;
  const better = metric => Number.isFinite(value(metric, a)) && Number.isFinite(value(metric, b)) && value(metric, a) < value(metric, b);
  if (!better("primary") || !better("secondary")) return null;
  const rspA = value("rsp", a), rspB = value("rsp", b);
  const rspImproves = Number.isFinite(rspA) && Number.isFinite(rspB) && rspB < rspA;
  return `This layout gives more consistent bass across both the main and secondary seats. ${cap(subs(other))} would ${rspImproves ? "improve the response at the reference position, but the bass would vary more from seat to seat" : "make the bass less consistent across the seating"}.`;
}

/**
 * The concluding advice as one or two concise sentences. The full set of lines
 * stays available from buildAssessmentSummary; the per-arrangement detail is in
 * the comparison table and the Detailed acoustic analysis, so it is not repeated.
 * When the advanced-optimisation advisory is shown it carries the second
 * sentence, so only the best-available conclusion precedes it.
 * @param {string[]} lines  from buildAssessmentSummary
 * @param {boolean} advisoryShown
 * @returns {string[]}
 */
export function conciseAssessmentLines(lines, advisoryShown = false) {
  const all = Array.isArray(lines) ? lines.filter(Boolean) : [];
  if (advisoryShown) {
    const best = all.find((line) => line.startsWith("The best available acoustic result"));
    return [best || all[0]].filter(Boolean);
  }
  return naturalise(all).slice(0, 2);
}

// Dealer-facing phrasing only. The full lines (buildAssessmentSummary) are unchanged;
// this joins sentences that belong together and drops the per-criterion tail a practical
// observation carries, because the comparison table already names the criteria.
const PRACTICAL_LINE = /^(?:One|Two|Three|Four|\d+) subwoofers? (?:gives?|give) /;
const BEST_LEAD = "No arrangement yet gives good performance across the listening area.";

function naturalise(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i];
    if (line === BEST_LEAD && lines[i + 1]?.startsWith("The best available acoustic result is")) {
      line = `No arrangement yet performs well across the whole listening area; ${lines[i + 1].charAt(0).toLowerCase()}${lines[i + 1].slice(1)}`;
      i += 1;
    } else if (/^ADI recommends .+ primary seating\. Secondary seating could be improved\.$/.test(line)) {
      line = line.replace(". Secondary seating could be improved.", "; secondary seating could be improved.");
    } else if (PRACTICAL_LINE.test(line)) {
      line = line.replace(/; [^;]+ could be improved\.$/, ".");
    }
    out.push(line);
  }
  return out;
}