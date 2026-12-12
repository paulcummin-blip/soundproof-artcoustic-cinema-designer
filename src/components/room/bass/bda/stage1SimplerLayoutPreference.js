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
//      replaces the current preference only when it improves the worst individual
//      Primary seat or the worst Secondary seat by at least
//      MEANINGFUL_IMPROVEMENT_DB. Comparison is always with the current
//      preference, so several marginal steps cannot add up unnoticed.
//   3. An RSP-only improvement never justifies an additional location: the RSP is
//      still part of the qualification state in step 1, but it cannot earn a place.
//   4. A Secondary improvement never justifies a material deterioration of the
//      worst individual Primary seat (PRIMARY_DETERIORATION_LIMIT_DB). Primary
//      seating protection is unchanged.
//   5. There is no fixed quantity penalty: four or more locations are preferred
//      whenever they earn their place.
//
// It changes no tier, rank, verdict, qualification result, threshold or RP22
// grade. It only adds a stated, evidence-based preference.
//
// MEANINGFUL_IMPROVEMENT_DB and PRIMARY_DETERIORATION_LIMIT_DB are PROVISIONAL
// Artcoustic engineering preferences, never RP22 requirements. 2 dB is the
// difference the Stage 1 assessment already treats as a real difference between
// arrangements and sits within normal prediction uncertainty at a single seat;
// 1 dB is the "practically equivalent at the precision shown" band.
// ---------------------------------------------------------------------------

import { presentationStateOf } from "./stage1PresentationState";

export const SIMPLER_LAYOUT_PREFERENCE_VERSION = "adi-simpler-layout-2";
export const MEANINGFUL_IMPROVEMENT_DB = 2;
export const PRIMARY_DETERIORATION_LIMIT_DB = 1;

// Metrics that may earn an additional location. The RSP is deliberately absent.
const EARNING_METRICS = [
  { id: "primary", short: "primary seating consistency" },
  { id: "secondary", short: "secondary seating consistency" },
];

const STATE_ORDER = { recommended: 0, primary: 1, optimise: 2 };
const finite = (v) => Number.isFinite(v);

function metricValues(evidence) {
  return {
    rsp: evidence?.p19?.deviationDb,
    primary: evidence?.p20?.primary?.worstDb,
    secondary: evidence?.p20?.secondary?.worstDb,
  };
}

/** Improvement of `to` over `from` for one metric (positive = `to` is better); null when not comparable. */
function change(from, to, id) {
  const a = metricValues(from.evidence)[id];
  const b = metricValues(to.evidence)[id];
  return finite(a) && finite(b) ? a - b : null;
}

/** Does `candidate` earn its place over the current `preferred`? */
function judge(preferred, candidate) {
  const eligible = EARNING_METRICS
    .map((m) => ({ metricId: m.id, short: m.short, db: change(preferred, candidate, m.id) }))
    .filter((m) => m.db !== null);
  const best = eligible.reduce((top, m) => (!top || m.db > top.db ? m : top), null);
  const rspDb = change(preferred, candidate, "rsp");
  const primaryChangeDb = change(preferred, candidate, "primary");
  const meaningful = eligible.filter((m) => m.db >= MEANINGFUL_IMPROVEMENT_DB);
  const viaPrimary = meaningful.find((m) => m.metricId === "primary");
  const viaSecondary = meaningful.find((m) => m.metricId === "secondary");
  const primaryHarmed = primaryChangeDb !== null && primaryChangeDb <= -PRIMARY_DETERIORATION_LIMIT_DB;
  const win = viaPrimary || (viaSecondary && !primaryHarmed ? viaSecondary : null);
  if (win) {
    return { earned: { from: preferred.quantity, to: candidate.quantity, metricId: win.metricId, metric: win.short, improvementDb: win.db } };
  }
  let reason = "below_threshold";
  if (viaSecondary && primaryHarmed) reason = "primary_deterioration";
  else if (rspDb !== null && rspDb >= MEANINGFUL_IMPROVEMENT_DB) reason = "rsp_only";
  return {
    notEarned: {
      quantity: candidate.quantity,
      reason,
      metric: best?.short ?? null,
      improvementDb: best ? Math.max(0, best.db) : 0,
      rspImprovementDb: rspDb === null ? null : Math.max(0, rspDb),
      primaryChangeDb,
    },
  };
}

/**
 * @param {object[]} options  Stage 1 options after tiers were set
 *   ({ quantity, ready, recommendation: { status, evidence } }).
 * @returns {null | {
 *   version: string, thresholdDb: number, primaryDeteriorationLimitDb: number, preferredQuantity: number,
 *   earned: Array<{from:number,to:number,metricId:string,metric:string,improvementDb:number}>,
 *   notEarned: Array<{quantity:number,reason:string,metric:string|null,improvementDb:number,rspImprovementDb:number|null,primaryChangeDb:number|null}>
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
    const verdict = judge(preferred, candidate);
    if (verdict.earned) {
      earned.push(verdict.earned);
      preferred = candidate;
    } else {
      checked.push(verdict.notEarned);
    }
  }
  // Only arrangements more complex than the final preference need explaining.
  const notEarned = checked.filter((c) => c.quantity > preferred.quantity);
  if (!earned.length && !notEarned.length) return null;
  return {
    version: SIMPLER_LAYOUT_PREFERENCE_VERSION,
    thresholdDb: MEANINGFUL_IMPROVEMENT_DB,
    primaryDeteriorationLimitDb: PRIMARY_DETERIORATION_LIMIT_DB,
    preferredQuantity: preferred.quantity,
    earned,
    notEarned,
  };
}