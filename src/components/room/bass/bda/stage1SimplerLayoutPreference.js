// stage1SimplerLayoutPreference.js
// ---------------------------------------------------------------------------
// ADI practical preference for the simpler layout when acoustic performance is
// materially equivalent (methodology M-004, lesson ADI-L003 / ADI-L005).
//
// Additional subwoofer LOCATIONS must earn their place through a meaningful
// acoustic improvement, not a marginal numerical difference and not extra output
// capability. Only acoustic evidence is read; output level, product capability,
// price and quantity as such are never inputs.
//
// How it works (pure, read-only, on UNROUNDED evidence):
//   1. Only arrangements in the best presentation state are compared
//      (recommended > primary > optimise). A simpler arrangement is never
//      preferred over one that reaches a better state, so the preference can
//      never trade away Primary seating performance or RP22 qualification.
//   2. Walking from the fewest locations upward, a more complex arrangement
//      replaces the current preference only when it improves RSP deviation, the
//      worst individual Primary seat, or the worst Secondary seat by at least
//      MEANINGFUL_IMPROVEMENT_DB. Comparison is always with the current
//      preference, so several marginal steps cannot add up unnoticed.
//   3. There is no fixed quantity penalty: four or more locations are preferred
//      whenever they earn their place.
//
// It changes no tier, rank, verdict, qualification result, threshold or RP22
// grade. It only adds a stated, evidence-based preference.
//
// MEANINGFUL_IMPROVEMENT_DB is a PROVISIONAL Artcoustic engineering preference,
// never an RP22 requirement. 2 dB is the same difference the Stage 1 assessment
// summary already names as a real difference between arrangements, and sits
// within normal prediction uncertainty at a single seat.
// ---------------------------------------------------------------------------

import { presentationStateOf } from "./stage1PresentationState";
import { COMPARISON_METRICS } from "./stage1ComparisonModel";

export const SIMPLER_LAYOUT_PREFERENCE_VERSION = "adi-simpler-layout-1";
export const MEANINGFUL_IMPROVEMENT_DB = 2;

const STATE_ORDER = { recommended: 0, primary: 1, optimise: 2 };
const finite = (v) => Number.isFinite(v);

function metricValues(evidence) {
  return {
    rsp: evidence?.p19?.deviationDb,
    primary: evidence?.p20?.primary?.worstDb,
    secondary: evidence?.p20?.secondary?.worstDb,
  };
}

/** Improvement of `to` over `from` per metric (positive = `to` is better). */
function improvements(from, to) {
  const a = metricValues(from.evidence);
  const b = metricValues(to.evidence);
  return COMPARISON_METRICS
    .filter((m) => finite(a[m.id]) && finite(b[m.id]))
    .map((m) => ({ id: m.id, short: m.short, db: a[m.id] - b[m.id] }));
}

const largest = (list) => list.reduce((best, x) => (!best || x.db > best.db ? x : best), null);

/**
 * @param {object[]} options  Stage 1 options after tiers were set
 *   ({ quantity, ready, recommendation: { status, evidence } }).
 * @returns {null | {
 *   version: string, thresholdDb: number, preferredQuantity: number,
 *   earned: Array<{from:number,to:number,metric:string,improvementDb:number}>,
 *   notEarned: Array<{quantity:number, metric:string|null, improvementDb:number}>
 * }} null when fewer than two arrangements are comparable or none is more
 *    complex than the preference after the comparison and nothing was earned.
 */
export function resolveSimplerLayoutPreference(options) {
  const cards = (options || [])
    .filter((o) => o?.ready === true && o.recommendation?.evidence && Number.isFinite(o.quantity))
    .map((o) => ({ quantity: o.quantity, evidence: o.recommendation.evidence, state: presentationStateOf(o) }))
    .filter((c) => c.state in STATE_ORDER);
  if (cards.length < 2) return null;

  const topState = Math.min(...cards.map((c) => STATE_ORDER[c.state]));
  const group = cards.filter((c) => STATE_ORDER[c.state] === topState).sort((a, b) => a.quantity - b.quantity);
  if (group.length < 2) return null;

  let preferred = group[0];
  const earned = [];
  const checked = [];
  for (const candidate of group.slice(1)) {
    const best = largest(improvements(preferred, candidate));
    if (best && best.db >= MEANINGFUL_IMPROVEMENT_DB) {
      earned.push({ from: preferred.quantity, to: candidate.quantity, metric: best.short, improvementDb: best.db });
      preferred = candidate;
    } else {
      checked.push({ quantity: candidate.quantity, metric: best?.short ?? null, improvementDb: best ? Math.max(0, best.db) : 0 });
    }
  }
  // Only arrangements more complex than the final preference need explaining.
  const notEarned = checked.filter((c) => c.quantity > preferred.quantity);
  if (!earned.length && !notEarned.length) return null;
  return {
    version: SIMPLER_LAYOUT_PREFERENCE_VERSION,
    thresholdDb: MEANINGFUL_IMPROVEMENT_DB,
    preferredQuantity: preferred.quantity,
    earned,
    notEarned,
  };
}