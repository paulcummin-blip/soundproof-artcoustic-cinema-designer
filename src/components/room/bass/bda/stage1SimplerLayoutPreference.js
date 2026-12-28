// stage1SimplerLayoutPreference.js
// ---------------------------------------------------------------------------
// ADI practical preference for the simpler layout when acoustic performance is
// materially equivalent (methodology M-004 and M-005, lessons ADI-L003, ADI-L005
// and ADI-L008).
//
// Additional subwoofer LOCATIONS must earn their place through a meaningful
// acoustic improvement, not a marginal numerical difference and not extra output
// capability. Only acoustic evidence is read; output level, product capability,
// price and quantity as such are never inputs.
//
// Three different things are measured and never confused:
//   * Primary seat RESPONSE QUALITY  how closely the worst Primary seat's own
//     response follows the target (its deviation from the target).
//   * Primary seat CONSISTENCY       how far the worst Primary seat differs from
//     the RSP (P20). A Primary seat that coincides with the RSP is 0 dB from it
//     whatever its response looks like, so this alone cannot say whether the
//     bass there is good.
//   * Secondary seat consistency     how far the worst Secondary seat differs
//     from the RSP.
//
// How it works (pure, read-only, on UNROUNDED evidence):
//   1. Only arrangements in the best presentation state are compared
//      (recommended > primary > optimise). A simpler arrangement is never
//      preferred over one that reaches a better state, so the preference can
//      never trade away Primary seating performance or RP22 qualification.
//   2. Walking from the fewest locations upward, a more complex arrangement
//      replaces the current preference only when it improves the worst Primary
//      seat's response quality, the worst Primary seat's consistency or the worst
//      Secondary seat's consistency by at least MEANINGFUL_IMPROVEMENT_DB.
//      Comparison is always with the current preference, so several marginal
//      steps cannot add up unnoticed.
//   3. The RSP is not a placement objective: an improvement that shows only in the
//      RSP's own P19 figure, with no Primary seat sharing it, never earns a
//      location. A Primary seat that IS at the RSP carries that improvement
//      through its own response quality.
//   4. An improvement never justifies a material deterioration of a Primary
//      measure it does not improve (PRIMARY_DETERIORATION_LIMIT_DB). Primary
//      seating protection is unchanged.
//   5. There is no fixed quantity penalty: four or more locations are preferred
//      whenever they earn their place.
//
// A measure the saved evidence does not carry (a discovery saved before the
// response-quality evidence existed) is simply not compared; it is never
// estimated.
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
import { comparePracticalEvidence, practicalDigest, practicalStandings, standing, weighConflict } from "./stage1PracticalJudgement";

// adi-simpler-layout-6 reads practical placement judgement adi-practical-2 beside the
// measures below, as a non-compensatory hierarchy (stage1PracticalJudgement): the
// shared foundation and upper bass, the low-frequency seat-to-seat consistency and
// the seat-dependent problems of every occupied seat. A practical concern holds a
// measured improvement back only when it is defensibly more significant than every
// benefit it competes with (seat priority, region, magnitude and bandwidth); where
// benefits and concerns conflict without a defensible preference, the measured
// improvement stands and the concern is stated. An arrangement without practical
// evidence is compared exactly as in version 3.
export const SIMPLER_LAYOUT_PREFERENCE_VERSION = "adi-simpler-layout-6";
export const MEANINGFUL_IMPROVEMENT_DB = 2;
export const PRIMARY_DETERIORATION_LIMIT_DB = 1;

// Metrics that may earn an additional location, in the order they are credited.
// The RSP's own P19 figure is deliberately absent.
const EARNING_METRICS = [
  { id: "primaryResponse", short: "primary seat response against the target" },
  { id: "primary", short: "primary seating consistency" },
  { id: "secondary", short: "secondary seating consistency" },
];
const PRIMARY_METRICS = ["primaryResponse", "primary"];
// The practical sides that may hold a measured improvement back (see judge).
const HOLDS_BACK = new Set(["foundation", "upperBass", "primarySeatFoundation", "primarySeatUpperBass", "consistency"]);

const STATE_ORDER = { recommended: 0, primary: 1, optimise: 2 };
const finite = (v) => Number.isFinite(v);

function metricValues(evidence) {
  return {
    rsp: evidence?.p19?.deviationDb,
    primaryResponse: evidence?.responseQuality?.primary?.worstDb,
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
export function judge(preferred, candidate) {
  const eligible = EARNING_METRICS
    .map((m) => ({ metricId: m.id, short: m.short, db: change(preferred, candidate, m.id) }))
    .filter((m) => m.db !== null);
  const best = eligible.reduce((top, m) => (!top || m.db > top.db ? m : top), null);
  const rspDb = change(preferred, candidate, "rsp");
  const primaryChanges = PRIMARY_METRICS
    .map((id) => ({ id, db: change(preferred, candidate, id) }))
    .filter((c) => c.db !== null);
  // The largest deterioration of any Primary measure (negative = worse).
  const primaryChangeDb = primaryChanges.length ? Math.min(...primaryChanges.map((c) => c.db)) : null;
  // A gain on one measure may not be bought with a material loss on another
  // Primary measure.
  const harms = (metricId) => primaryChanges.some((c) => c.id !== metricId && c.db <= -PRIMARY_DETERIORATION_LIMIT_DB);

  // Practical placement judgement: a different low-frequency foundation (or, below
  // it in the hierarchy, a shared upper-bass cancellation) is read beside the
  // measures above. It can neither be bought with a Primary deterioration nor buy
  // an improvement elsewhere (non-compensatory).
  const practical = comparePracticalEvidence(preferred.practical, candidate.practical, MEANINGFUL_IMPROVEMENT_DB);
  const primaryHarmed = primaryChangeDb !== null && primaryChangeDb <= -PRIMARY_DETERIORATION_LIMIT_DB;
  const standings = practicalStandings(practical);
  const meaningful = eligible.filter((m) => m.db >= MEANINGFUL_IMPROVEMENT_DB);
  // The benefits the candidate brings: its measured improvements and its practical strengths.
  const benefits = [
    ...meaningful.map((m) => ({ id: m.metricId, standing: standing(m.metricId === "secondary" ? "secondary" : "primary", "foundation", m.db) })),
    ...standings.filter((x) => x.kind === "benefit"),
  ];
  // Shared problems, the seat-to-seat consistency and the Primary seats' own problems can hold an
  // improvement back, but only when one is defensibly more significant than EVERY benefit it
  // competes with (weighConflict); otherwise the measured improvement stands and the concern is
  // stated. A Secondary seat's problem is stated as a concern and never dismissed, because
  // Secondary consistency is already an earning measure.
  const allConcerns = standings.filter((x) => x.kind === "concern");
  const holdingConcerns = allConcerns.filter((x) => HOLDS_BACK.has(x.side));
  const weighed = weighConflict(holdingConcerns, benefits);
  const weaker = weighed.veto ? { side: weighed.veto.side, deltaDb: -weighed.veto.deltaDb, hz: weighed.veto.hz } : null;
  const lead = allConcerns.find((x) => x.hz !== null);
  const concern = lead ? { region: lead.region, hz: lead.hz } : null;
  const conflicts = weighConflict(allConcerns, benefits).concerns
    .map((x) => ({ side: x.side, deltaDb: x.deltaDb, hz: x.hz, resolution: x.resolution }));

  const win = meaningful.find((m) => !harms(m.metricId));
  if (win && weaker) {
    return {
      notEarned: {
        quantity: candidate.quantity, reason: "practical_weaker", metricId: win.metricId, metric: win.short,
        improvementDb: win.db, rspImprovementDb: rspDb === null ? null : Math.max(0, rspDb), primaryChangeDb,
        practicalSide: weaker.side, practicalDeficiencyDb: Math.abs(weaker.deltaDb), practicalHz: weaker.hz,
      },
    };
  }
  if (win) {
    return {
      earned: {
        from: preferred.quantity, to: candidate.quantity, metricId: win.metricId, metric: win.short, improvementDb: win.db,
        concern, conflicts: conflicts.length ? conflicts : undefined,
      },
    };
  }
  const practicalGain = practical ? (
    practical.foundation.state === "stronger"
      ? { metricId: "foundation", metric: "the low-frequency foundation", ...practical.foundation, concern }
      : practical.foundation.state === "comparable" && practical.upperBass.state === "stronger"
        ? { metricId: "upperBass", metric: "the shared upper-bass response", ...practical.upperBass, concern }
        : practical.consistency.state === "stronger"
          ? { metricId: "consistency", metric: "the seat-to-seat consistency below 80 Hz", ...practical.consistency, concern }
          : null) : null;
  // A practical gain never stands against a practical weakness elsewhere in the hierarchy.
  // Any such weakness stops a practical-only gain: with nothing measured to set against it, the
  // existing recommendation stands.
  const practicalWin = practicalGain && !primaryHarmed && !holdingConcerns.length ? practicalGain : null;
  if (practicalWin) {
    return {
      earned: {
        from: preferred.quantity, to: candidate.quantity, metricId: practicalWin.metricId, metric: practicalWin.metric,
        improvementDb: practicalWin.deltaDb, hz: practicalWin.hz, concern: practicalWin.concern,
      },
    };
  }
  const practicalBlocked = practicalGain && primaryHarmed
    ? { metricId: practicalGain.metricId, short: practicalGain.metric, db: practicalGain.deltaDb } : null;
  const blocked = meaningful[0] || practicalBlocked;
  let reason = "below_threshold";
  if (blocked) reason = "primary_deterioration";
  else if (rspDb !== null && rspDb >= MEANINGFUL_IMPROVEMENT_DB) reason = "rsp_only";
  const shown = blocked || best;
  return {
    notEarned: {
      quantity: candidate.quantity,
      reason,
      metricId: shown?.metricId ?? null,
      metric: shown?.short ?? null,
      improvementDb: shown ? Math.max(0, shown.db) : 0,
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
    .map((o) => ({ quantity: o.quantity, evidence: o.recommendation.evidence, state: presentationStateOf(o), practical: o.practical || null }))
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
    // Engineering Mode evidence: what the practical judgement read for each compared arrangement.
    practical: group.some((c) => c.practical) ? group.map((c) => practicalDigest(c.quantity, c.practical)) : null,
  };
}