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

import { ADI_EVIDENCE_METHOD_VERSION } from "./stage1EvidenceMethod";

export const QUALIFICATION_CRITERIA_VERSION = "adi03-provisional-1";
export const QUALIFICATION_BAND_START_HZ = 20;
export const QUALIFICATION_BAND_END_HZ = 120;
// ARTCOUSTIC provisional seat-consistency limit (dB, after the shared
// correction). Not an RP22 threshold.
export const PROVISIONAL_P20_LIMIT_DB = 6;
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
    methodVersion: ADI_EVIDENCE_METHOD_VERSION,
    provisional: true,
    key: key ?? null,
    status: QUALIFICATION_STATUS.UNABLE,
    band: { startHz: QUALIFICATION_BAND_START_HZ, endHz: QUALIFICATION_BAND_END_HZ },
    unableReason: reason,
    failures: [],
    worstDeviationDb: null,
  };
}

// EP-18: report all numerical co-limiters. This only identifies tied
// evidence. It does not infer acoustic equivalence from a shared maximum
// or change any sample, worst value, grade or threshold comparison.
function limitingSeats(rows, field, worstDb) {
  const worstSeatIds = rows.filter(row => Math.abs(row[field] - worstDb) <= 1e-9)
    .map(row => row.seatId).sort();
  return { worstSeatIds, worstSeatId: worstSeatIds.length === 1 ? worstSeatIds[0] : null };
}

function groupSummary(results) {
  if (!results.length) return null;
  const worst = results.reduce((w, r) => (r.variationDbRaw > w.variationDbRaw ? r : w), results[0]);
  return {
    count: results.length,
    worstDb: worst.variationDbRaw,
    worstHz: worst.worstFrequencyHz,
    ...limitingSeats(results, "variationDbRaw", worst.variationDbRaw),
    worstLevel: worst.level,
  };
}

// ---------------------------------------------------------------------------
// Seat RESPONSE QUALITY (methodology M-005): how closely each occupied seat's
// own response, after the same shared correction, follows the target. This is
// deliberately distinct from P20, which measures how far a seat differs from the
// RSP: a Primary seat that coincides with the RSP is 0 dB from it whatever the
// response there looks like, so P20 alone can never say whether that seat's bass
// is good. The same canonical P19 evaluator is applied to the seat's own curve,
// so a seat at the RSP reads exactly its P19 value. Read-only evidence: it is
// never read by qualification, and no criterion or threshold uses it.
// ---------------------------------------------------------------------------

function qualityGroup(rows) {
  if (!rows.length) return null;
  const worst = rows.reduce((w, r) => (r.deviationDb > w.deviationDb ? r : w), rows[0]);
  return { count: rows.length, worstDb: worst.deviationDb, worstHz: worst.hz, ...limitingSeats(rows, "deviationDb", worst.deviationDb) };
}

/** Per-seat deviation from the target plus the Primary/Secondary worst seat; null when any seat cannot be evaluated. */
function seatResponseQuality(seatInputs, priorityOf, correct, targetCurve, startHz, endHz) {
  const seats = [];
  for (const s of seatInputs) {
    const r = evaluateP19AbsoluteTargetDeviation({
      rspPostEqCurve: correct(s.curve),
      canonicalTargetCurve: targetCurve,
      assessmentStartHz: startHz,
      assessmentEndHz: endHz,
    });
    if (!r || !finite(r.maxAbsDeviationDb)) return null;
    seats.push({
      seatId: s.seatId,
      priority: priorityOf(s.seatId) === PRIMARY ? "primary" : "secondary",
      deviationDb: r.maxAbsDeviationDb,
      hz: r.worstFrequencyHz,
    });
  }
  return {
    basis: "seat-vs-target",
    primary: qualityGroup(seats.filter((s) => s.priority === "primary")),
    secondary: qualityGroup(seats.filter((s) => s.priority === "secondary")),
    seats,
  };
}

// Target, anchor and the one shared cut-only correction, derived from the RSP
// exactly once and used by qualification and by the response-quality evidence.
function buildSharedCorrection(rsp, startHz) {
  const anchorDb = deriveResponseAnchoredTarget({ rawCurve: rsp, startHz, endHz: 200 });
  if (!finite(anchorDb)) return { error: "A target anchor could not be derived from the response." };
  const targetAt = (f) => Number(anchorDb) + artcousticHouseCurveOffsetAt(f);
  const targetCurve = rsp.map((p) => ({ frequency: p.frequency, spl: targetAt(p.frequency) }));
  const smoothedRsp = applyBassSmoothing(rsp, "third")
    .map((p) => ({ frequency: Number(p.frequency), spl: Number(p.spl) }))
    .filter((p) => finite(p.frequency) && finite(p.spl));
  if (!smoothedRsp.length) return { error: "The response could not be smoothed for assessment." };
  const correctionDb = (f) => {
    const smoothed = interpolate(smoothedRsp, f);
    return Math.max(-MAX_CUT_DB, Math.min(MAX_BOOST_DB, targetAt(f) - smoothed));
  };
  const correct = (curve) => curve.map((p) => ({ frequency: p.frequency, spl: p.spl + correctionDb(p.frequency) }));
  return { anchorDb: Number(anchorDb), targetCurve, correct };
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

  // Target anchor (canonical response-anchored vertical level from the RSP) and
  // one idealised, cut-only shared correction derived from the RSP.
  const shared = buildSharedCorrection(rsp, startHz);
  if (shared.error) return unable(key, shared.error);
  const { anchorDb, targetCurve, correct } = shared;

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
  // Each seat's own full-precision P20 deviation from the RSP, the values the
  // group summaries above are the worst of. Read-only evidence for the
  // per-seat presentation; qualification never reads it.
  const seatResults = p20.perSeatResults.map((result) => ({
    seatId: String(result.seatId),
    priority: (priorityById.get(String(result.seatId)) || PRIMARY) === PRIMARY ? "primary" : "secondary",
    deviationDb: result.variationDbRaw,
    hz: result.worstFrequencyHz,
  }));
  // Each seat's own response against the target (M-005). Evidence only.
  const responseQuality = seatResponseQuality(
    seatInputs, (id) => priorityById.get(id) || PRIMARY, correct, targetCurve, startHz, endHz,
  );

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
      // The qualification test above uses the unrounded value. When whole-dB
      // rounding would show the value at or inside the limit, say it is just
      // above rather than "±6 dB beyond 6 dB".
      const shown = whole(summary.worstDb);
      const beyond = shown <= PROVISIONAL_P20_LIMIT_DB ? "just above" : "beyond";
      failures.push({
        parameter: "P20", group, basis: "artcoustic-provisional",
        valueDb: summary.worstDb, hz: summary.worstHz, seatId: summary.worstSeatId, seatIds: summary.worstSeatIds,
        text: `${lead}: a ${group} seat differs from the RSP by ±${shown} dB at ${whole(summary.worstHz)} Hz, ${beyond} the Artcoustic provisional limit of ${PROVISIONAL_P20_LIMIT_DB} dB (not an RP22 criterion).`,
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
    methodVersion: ADI_EVIDENCE_METHOD_VERSION,
    provisional: true,
    key: key ?? null,
    status: failures.length ? QUALIFICATION_STATUS.DOES_NOT_QUALIFY : QUALIFICATION_STATUS.QUALIFIES,
    band: { startHz, endHz },
    anchorDb: Number(anchorDb),
    p19: { deviationDb: p19.maxAbsDeviationDb, hz: p19.worstFrequencyHz, level: p19Level },
    p20: { primary: primarySummary, secondary: secondarySummary },
    p20Limit: { provisionalDb: PROVISIONAL_P20_LIMIT_DB },
    seatResults,
    responseQuality,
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
// Acoustic ordering. The ONE ordering used to rank assessed arrangements, both
// among the candidates of a quantity and across quantities. It applies to
// fully assessed arrangements, uses the real magnitude of the existing
// deviations (never a count of failed parameters) and compares the UNROUNDED
// values, in the priority order:
//   1. RSP and Primary seating response quality (worse of P19 and Primary P20)
//   2. Primary seating consistency
//   3. Secondary seating response quality and consistency
// There is no tolerance band and no preference for any subwoofer quantity:
// quantity is not an acoustic property and never ranks an arrangement. Within
// one quantity an exact tie falls to the existing front/rear screening rank.
// Whether two arrangements are indistinguishable at the precision shown is
// decided by the display layer from the whole-dB values the dealer sees; it
// never changes this order. No qualification threshold is altered.
// ---------------------------------------------------------------------------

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

/** Negative when `a` is the better arrangement; zero only for an exact tie. */
export function compareBestAvailable(a, b) {
  for (const key of ["main", "primary", "secondary"]) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1;
  }
  return 0;
}