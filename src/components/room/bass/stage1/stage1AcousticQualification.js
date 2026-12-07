// stage1AcousticQualification.js
// ---------------------------------------------------------------------------
// ADI-03: acoustic qualification of Stage 1 placement recommendations.
//
// A Stage 1 arrangement is no longer recommended merely because it ranks first
// within its subwoofer quantity. Each shortlisted practical arrangement is
// qualified against the SAME canonical assessment methods the product pipeline
// uses, applied to the model-independent refined response:
//
//   * Band         20–120 Hz (the canonical house-curve P19/P20 domain), taken
//                  from the full 15–200 Hz refined response, not the 20–80 Hz
//                  preview.
//   * Target       the canonical house curve shape, vertically anchored to the
//                  RSP response by the canonical response-anchored authority.
//   * Shared EQ    one idealised correction derived from the RSP and applied
//                  identically to the RSP and every seat, limited to the
//                  existing correction envelope (MAX_BOOST_DB / MAX_CUT_DB).
//                  Boost headroom is product-specific and is NOT modelled
//                  here, so this is provisional and is NOT the product EQ.
//                  P20 is invariant to any common correction; P19 is not.
//   * P19          canonical evaluateP19AbsoluteTargetDeviation (RSP only),
//                  graded by the canonical RP22 level rules, unchanged.
//   * P20          canonical computeOfficialP20Assessment (each seat against
//                  the RSP), graded by the canonical RP22 level rules, unchanged.
//
// RP22 vs recommendation quality
//   P19 below Level 1 is an RP22 result and is applied as graded.
//   P20 has no numeric FAIL: Level 1 means "no criterion met", not "consistent".
//   The seat-consistency limit below is therefore an ARTCOUSTIC PROVISIONAL
//   RECOMMENDATION CRITERION. It is labelled as such everywhere it is shown and
//   is never presented as RP22 compliance. No RP22 threshold is changed.
//
// Stage 1 is model-independent. Nothing here claims product P14 capability,
// P18 extension or final installed performance; those are confirmed by the
// existing engineering pipeline once an actual subwoofer is selected.
//
// Missing, short or inconsistent evidence yields "unable", never a pass.
// ---------------------------------------------------------------------------

import { applyBassSmoothing } from "@/components/room/bass/bassGraphSmoothing";
import { artcousticHouseCurveOffsetAt } from "@/components/utils/artcousticHouseCurve";
import { deriveResponseAnchoredTarget } from "@/components/utils/houseCurveTargetAuthority";
import { evaluateP19AbsoluteTargetDeviation } from "@/components/utils/p19AbsoluteTargetDeviation";
import { computeOfficialP20Assessment } from "@/components/utils/bassAuthoritativeAssessment";
import { resolveSeatPriority, PRIMARY } from "@/components/utils/seatPriorityAuthority";
import { MAX_BOOST_DB, MAX_CUT_DB } from "@/components/utils/realisticPostCalibrationPrediction";

export const QUALIFICATION_CRITERIA_VERSION = "adi03-provisional-1";
export const QUALIFICATION_BAND_START_HZ = 20;
export const QUALIFICATION_BAND_END_HZ = 120;
// ARTCOUSTIC provisional seat-consistency limit (dB, after the shared
// correction). Not an RP22 threshold.
export const PROVISIONAL_P20_LIMIT_DB = 6;
// ARTCOUSTIC provisional "meaningful additional benefit" of a larger quantity:
// the worst assessed deviation must improve by at least this many dB.
export const PROVISIONAL_MEANINGFUL_BENEFIT_DB = 2;

export const QUALIFICATION_STATUS = Object.freeze({
  QUALIFIES: "qualifies",
  DOES_NOT_QUALIFY: "does_not_qualify",
  UNABLE: "unable",
});

export const RECOMMENDATION_STATUS = Object.freeze({
  RECOMMENDED: "recommended",
  NOT_RECOMMENDED: "not_recommended",
  UNABLE: "unable",
});

const finite = (v) => v !== null && v !== "" && Number.isFinite(Number(v));
const whole = (v) => Math.round(Number(v));

function cleanCurve(curve) {
  return (Array.isArray(curve) ? curve : [])
    .filter((p) => finite(p?.frequency) && finite(p?.spl))
    .map((p) => ({ frequency: Number(p.frequency), spl: Number(p.spl) }))
    .sort((a, b) => a.frequency - b.frequency);
}

function interpolate(curve, frequency) {
  if (!curve.length) return null;
  if (frequency <= curve[0].frequency) return curve[0].spl;
  if (frequency >= curve[curve.length - 1].frequency) return curve[curve.length - 1].spl;
  let lo = 0;
  let hi = curve.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (curve[mid].frequency < frequency) lo = mid;
    else hi = mid;
  }
  const span = curve[hi].frequency - curve[lo].frequency;
  if (span === 0) return curve[lo].spl;
  return curve[lo].spl + (curve[hi].spl - curve[lo].spl) * ((frequency - curve[lo].frequency) / span);
}

function covers(curve, startHz, endHz) {
  if (curve.length < 3) return false;
  // One grid step of tolerance at each edge.
  const step = (curve[curve.length - 1].frequency - curve[0].frequency) / (curve.length - 1);
  return curve[0].frequency <= startHz + step && curve[curve.length - 1].frequency >= endHz - step;
}

function unable(key, reason) {
  return {
    version: QUALIFICATION_CRITERIA_VERSION,
    provisional: true,
    key: key ?? null,
    status: QUALIFICATION_STATUS.UNABLE,
    band: { startHz: QUALIFICATION_BAND_START_HZ, endHz: QUALIFICATION_BAND_END_HZ },
    unableReason: reason,
    failures: [],
    worstDeviationDb: null,
  };
}

function groupSummary(results) {
  if (!results.length) return null;
  const worst = results.reduce((w, r) => (r.variationDbRaw > w.variationDbRaw ? r : w), results[0]);
  return {
    count: results.length,
    worstDb: worst.variationDbRaw,
    worstHz: worst.worstFrequencyHz,
    worstSeatId: worst.seatId,
    worstLevel: worst.level,
  };
}

/**
 * Qualify one refined, model-independent response.
 *
 * @param {object} p
 * @param {Array}  p.rspCurve   full-band RSP response [{frequency, spl}]
 * @param {Array}  p.seatCurves [{seatKey, originalSeatId, responseData}]
 * @param {Array}  p.seatingPositions original seats (carry priority)
 * @param {string} p.key        finalist evidence key the result belongs to
 * @returns {object} qualification record (compact, JSON-safe)
 */
export function qualifyStage1Response({ rspCurve, seatCurves, seatingPositions, key = null }) {
  const startHz = QUALIFICATION_BAND_START_HZ;
  const endHz = QUALIFICATION_BAND_END_HZ;
  const rsp = cleanCurve(rspCurve);
  if (!rsp.length) return unable(key, "No reference seating position response is available.");
  if (!covers(rsp, startHz, endHz)) {
    return unable(key, `The retained response does not cover the ${startHz}–${endHz} Hz assessment band.`);
  }

  const seats = (Array.isArray(seatingPositions) ? seatingPositions : [])
    .filter((s) => finite(s?.x) && finite(s?.y));
  const priorityById = new Map();
  seats.forEach((seat, i) => priorityById.set(String(seat.id || `__seat_${i}__`), resolveSeatPriority(seat)));

  const seatInputs = (Array.isArray(seatCurves) ? seatCurves : []).map((sc) => ({
    seatId: String(sc.originalSeatId || sc.seatKey || ""),
    curve: cleanCurve(sc.responseData),
  }));
  if (seatInputs.length !== seats.length) {
    return unable(key, "Response evidence is missing for one or more listening positions.");
  }
  if (seatInputs.some((s) => !s.seatId || !covers(s.curve, startHz, endHz))) {
    return unable(key, `A listening-position response does not cover the ${startHz}–${endHz} Hz assessment band.`);
  }

  // Target anchor: canonical response-anchored vertical level from the RSP.
  const anchorDb = deriveResponseAnchoredTarget({ rawCurve: rsp, startHz, endHz: 200 });
  if (!finite(anchorDb)) return unable(key, "A target anchor could not be derived from the response.");
  const targetAt = (f) => Number(anchorDb) + artcousticHouseCurveOffsetAt(f);
  const targetCurve = rsp.map((p) => ({ frequency: p.frequency, spl: targetAt(p.frequency) }));

  // One idealised, cut-only shared correction derived from the RSP.
  const smoothedRsp = applyBassSmoothing(rsp, "third")
    .map((p) => ({ frequency: Number(p.frequency), spl: Number(p.spl) }))
    .filter((p) => finite(p.frequency) && finite(p.spl));
  if (!smoothedRsp.length) return unable(key, "The response could not be smoothed for assessment.");
  const correctionDb = (f) => {
    const smoothed = interpolate(smoothedRsp, f);
    return Math.max(-MAX_CUT_DB, Math.min(MAX_BOOST_DB, targetAt(f) - smoothed));
  };
  const correct = (curve) => curve.map((p) => ({ frequency: p.frequency, spl: p.spl + correctionDb(p.frequency) }));

  const rspPostEq = correct(rsp);
  const p19 = evaluateP19AbsoluteTargetDeviation({
    rspPostEqCurve: rspPostEq,
    canonicalTargetCurve: targetCurve,
    assessmentStartHz: startHz,
    assessmentEndHz: endHz,
  });
  if (!p19 || !finite(p19.maxAbsDeviationDb)) return unable(key, "P19 could not be assessed from the retained response.");

  let p20 = { perSeatResults: [] };
  if (seatInputs.length) {
    p20 = computeOfficialP20Assessment({
      rspPostEqCurve: rspPostEq,
      perSeatPostEqCurves: seatInputs.map((s) => ({ seatId: s.seatId, responseData: correct(s.curve) })),
      assessmentStartHz: startHz,
      assessmentEndHz: endHz,
    });
    if (!p20?.available || p20.perSeatResults.length !== seatInputs.length) {
      return unable(key, "P20 could not be assessed for every listening position.");
    }
  }

  const primary = [];
  const secondary = [];
  for (const result of p20.perSeatResults) {
    const priority = priorityById.get(String(result.seatId)) || PRIMARY;
    (priority === PRIMARY ? primary : secondary).push(result);
  }
  const primarySummary = groupSummary(primary);
  const secondarySummary = groupSummary(secondary);

  const failures = [];
  const p19Level = Number(p19.level);
  if (!Number.isFinite(p19Level) || p19Level < 1) {
    failures.push({
      parameter: "P19", group: "rsp", basis: "rp22",
      valueDb: p19.maxAbsDeviationDb, hz: p19.worstFrequencyHz,
      text: `Significant bass-response inconsistency across the listening area: the RSP misses the house curve by ±${whole(p19.maxAbsDeviationDb)} dB at ${whole(p19.worstFrequencyHz)} Hz, below RP22 P19 Level 1.`,
    });
  }
  [["primary", primarySummary, "Unacceptable bass response at a Primary listening position"],
   ["secondary", secondarySummary, "Excessive bass variation across Secondary seating"]].forEach(([group, summary, lead]) => {
    if (summary && summary.worstDb > PROVISIONAL_P20_LIMIT_DB) {
      failures.push({
        parameter: "P20", group, basis: "artcoustic-provisional",
        valueDb: summary.worstDb, hz: summary.worstHz, seatId: summary.worstSeatId,
        text: `${lead}: a ${group} seat differs from the RSP by ±${whole(summary.worstDb)} dB at ${whole(summary.worstHz)} Hz, beyond the Artcoustic provisional limit of ${PROVISIONAL_P20_LIMIT_DB} dB (not an RP22 criterion).`,
      });
    }
  });

  const worstDeviationDb = Math.max(
    p19.maxAbsDeviationDb,
    primarySummary?.worstDb ?? 0,
    secondarySummary?.worstDb ?? 0,
  );

  // Presentation evidence only (never read by qualification or ranking): the
  // refined 20–120 Hz response of THIS finalist, sampled on its own grid with
  // no extrapolation, so the card graph shows the band that decided the verdict.
  const round2 = (v) => Math.round(v * 100) / 100;
  const bandGrid = rsp.filter((p) => p.frequency >= startHz - 1e-6 && p.frequency <= endHz + 1e-6);
  const curves = {
    frequencies: bandGrid.map((p) => round2(p.frequency)),
    rsp: bandGrid.map((p) => round2(p.spl)),
    seats: seatInputs.map((s) => ({
      seatId: s.seatId,
      priority: (priorityById.get(s.seatId) || PRIMARY) === PRIMARY ? "primary" : "secondary",
      spl: bandGrid.map((p) => round2(interpolate(s.curve, p.frequency))),
    })),
  };

  return {
    version: QUALIFICATION_CRITERIA_VERSION,
    provisional: true,
    key: key ?? null,
    status: failures.length ? QUALIFICATION_STATUS.DOES_NOT_QUALIFY : QUALIFICATION_STATUS.QUALIFIES,
    band: { startHz, endHz },
    anchorDb: Number(anchorDb),
    p19: { deviationDb: p19.maxAbsDeviationDb, hz: p19.worstFrequencyHz, level: p19Level },
    p20: { primary: primarySummary, secondary: secondarySummary },
    p20Limit: { provisionalDb: PROVISIONAL_P20_LIMIT_DB },
    curves,
    failures,
    unableReason: null,
    worstDeviationDb,
  };
}

/**
 * Walk the rank-ordered practical candidates and pick the first that
 * qualifies. A failing top-ranked candidate never ends the search.
 *
 * @param {Array} rankedPractical candidates, best screening rank first
 * @param {(candidate:object)=>string|null} keyOf expected evidence key
 * @returns {{target:object|null, status:string, counts:object}}
 */
export function selectQualifiedCandidate(rankedPractical, keyOf) {
  const list = Array.isArray(rankedPractical) ? rankedPractical : [];
  const counts = { evaluated: list.length, qualified: 0, notQualified: 0, unable: 0 };
  let target = null;
  for (const candidate of list) {
    const q = candidate?.qualification;
    const valid = q && q.version === QUALIFICATION_CRITERIA_VERSION && q.key && q.key === keyOf(candidate);
    const status = valid ? q.status : QUALIFICATION_STATUS.UNABLE;
    if (status === QUALIFICATION_STATUS.QUALIFIES) {
      counts.qualified += 1;
      if (!target) target = candidate;
    } else if (status === QUALIFICATION_STATUS.DOES_NOT_QUALIFY) counts.notQualified += 1;
    else counts.unable += 1;
  }
  let status;
  if (target) status = RECOMMENDATION_STATUS.RECOMMENDED;
  else if (!list.length || counts.unable > 0) status = RECOMMENDATION_STATUS.UNABLE;
  else status = RECOMMENDATION_STATUS.NOT_RECOMMENDED;
  // ADI-02: when nothing qualifies but every candidate was validly assessed,
  // identify the least-deviating one. This is a ranking of real evidence; it
  // never changes a verdict or threshold.
  let bestAvailable = null;
  if (!target && status === RECOMMENDATION_STATUS.NOT_RECOMMENDED) {
    let bestScore = null;
    for (const candidate of list) {
      const score = bestAvailableScore(candidate.qualification);
      if (score && (!bestScore || compareBestAvailable(score, bestScore) < 0)) {
        bestAvailable = candidate;
        bestScore = score;
      }
    }
  }
  return { target, bestAvailable, status, counts };
}

// ---------------------------------------------------------------------------
// ADI-02: best-available ranking. Applies only among arrangements that were
// fully assessed and did NOT qualify. Uses the real magnitude of the existing
// deviations (never a count of failed parameters), in the priority order:
//   1. RSP and Primary seating response quality (worst of P19 and Primary P20)
//   2. Primary seating consistency
//   3. Secondary seating response quality and consistency
// Deviations are compared in whole-dB bands so a sub-dB difference is treated
// as equivalent and the next priority (then the existing front/rear screening
// rank) decides. These are ARTCOUSTIC provisional ranking tolerances, not
// acceptance thresholds, and no qualification threshold is altered.
// ---------------------------------------------------------------------------
export const PROVISIONAL_SECONDARY_BENEFIT_DB = 3;

export function bestAvailableScore(evidence) {
  if (!evidence || !finite(evidence.p19?.deviationDb)) return null;
  const primaryGroup = evidence.p20?.primary;
  const secondaryGroup = evidence.p20?.secondary;
  if (primaryGroup && !finite(primaryGroup.worstDb)) return null;
  if (secondaryGroup && !finite(secondaryGroup.worstDb)) return null;
  const p19 = Number(evidence.p19.deviationDb);
  const primary = primaryGroup ? Number(primaryGroup.worstDb) : 0;
  const secondary = secondaryGroup ? Number(secondaryGroup.worstDb) : 0;
  return { main: Math.max(p19, primary), primary, secondary };
}

/** Negative when `a` is the better arrangement. */
export function compareBestAvailable(a, b) {
  for (const key of ["main", "primary", "secondary"]) {
    const diff = Math.floor(a[key]) - Math.floor(b[key]);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Best available quantity when none qualifies: the smallest quantity, unless a
 * larger one clearly improves RSP/Primary response, or holds Primary and
 * clearly improves Secondary. Never favours more subwoofers automatically.
 *
 * @param {Array<{quantity:number,score:object|null}>} entries
 * @returns {number|null}
 */
export function selectBestAvailableQuantity(entries) {
  const list = (Array.isArray(entries) ? entries : []).filter((e) => e?.score)
    .sort((a, b) => a.quantity - b.quantity);
  if (!list.length) return null;
  let preferred = list[0];
  for (const entry of list.slice(1)) {
    const mainGain = preferred.score.main - entry.score.main;
    const secondaryGain = preferred.score.secondary - entry.score.secondary;
    const primaryHeld = entry.score.primary <= preferred.score.primary + 1;
    if (mainGain >= PROVISIONAL_MEANINGFUL_BENEFIT_DB
      || (mainGain > -1 && primaryHeld && secondaryGain >= PROVISIONAL_SECONDARY_BENEFIT_DB)) {
      preferred = entry;
    }
  }
  return preferred.quantity;
}

/**
 * Preferred practical quantity among qualifying options: the smallest
 * qualifying quantity, unless a larger qualifying quantity improves the worst
 * assessed deviation by a meaningful margin. Never favours more subwoofers
 * automatically.
 *
 * @param {Array<{quantity:number,status:string,worstDeviationDb:number|null}>} entries
 * @returns {number|null}
 */
export function selectPreferredQuantity(entries) {
  const qualifying = (Array.isArray(entries) ? entries : [])
    .filter((e) => e?.status === RECOMMENDATION_STATUS.RECOMMENDED && finite(e.worstDeviationDb))
    .sort((a, b) => a.quantity - b.quantity);
  if (!qualifying.length) return null;
  let preferred = qualifying[0];
  for (const entry of qualifying.slice(1)) {
    if (preferred.worstDeviationDb - entry.worstDeviationDb >= PROVISIONAL_MEANINGFUL_BENEFIT_DB) preferred = entry;
  }
  return preferred.quantity;
}