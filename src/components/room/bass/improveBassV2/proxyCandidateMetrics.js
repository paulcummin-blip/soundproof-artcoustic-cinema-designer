// proxyCandidateMetrics.js
// ---------------------------------------------------------------------------
// The challenger PROXY metrics, under names that state what each one measures.
//
// These are cheap recombined-response diagnostics. They decide only which
// challengers are worth CANONICAL confirmation — they are never P19 or P20:
//
//   proxyRspRange        worst-to-best SPL range of the RSP response
//                        → stands in for the RSP response-vs-target objective
//                          (canonical P19)
//   proxyWorstSeatRange  worst real seat's worst-to-best range
//                        → stands in for seat-to-seat consistency
//                          (canonical P20)
//   proxyAllSeatRange    mean real-seat range
//                        → broad all-seat indicator for the same objective
//   proxyBalancedRange   max(proxyRspRange, proxyWorstSeatRange)
//
// The previous names were inverted — `proxyP19` held the WORST-SEAT range and
// `proxyP20` held the RSP range — so promotion read the wrong metric for each
// objective. Nothing here is a P19/P20 grade, and nothing here changes scoring.
//
// Pure: no React, no side effects.
// ---------------------------------------------------------------------------

import { resumWithTuning } from "../stage2/stage2TuningSearch.js";
import { computeOfficialP20Assessment } from "@/components/utils/bassAuthoritativeAssessment";

export const PROXY_BAND_MIN_HZ = 20;
export const PROXY_BAND_MAX_HZ = 120;

export function emptyProxyCandidateMetrics() {
  return {
    proxyRspRange: Infinity,
    proxyWorstSeatRange: Infinity,
    proxyAllSeatRange: Infinity,
    proxyBalancedRange: Infinity,
  };
}

/**
 * Score one tuning against a candidate's zero-tuning per-source per-seat
 * complex transfers. Lower is better for every returned metric.
 */
export function computeProxyCandidateMetrics(rawTransfer, tuning, { includeSeatDeviations = false } = {}) {
  const empty = emptyProxyCandidateMetrics();
  if (!rawTransfer?.perSourcePerSeatComplexTransfers?.length) return empty;
  if (!Array.isArray(tuning) || !tuning.length) return empty;

  const seatIds = rawTransfer.seatIds || [];
  if (!seatIds.length) return empty;

  const seatResponses = resumWithTuning(
    rawTransfer.perSourcePerSeatComplexTransfers,
    tuning,
    seatIds,
  );

  const realSeatRanges = [];
  let rspRange = Infinity;

  for (const seatId of seatIds) {
    const response = seatResponses[seatId];
    if (!response?.freqsHz?.length) continue;

    const spls = [];
    for (let i = 0; i < response.freqsHz.length; i++) {
      const freq = response.freqsHz[i];
      if (freq >= PROXY_BAND_MIN_HZ && freq <= PROXY_BAND_MAX_HZ
        && Number.isFinite(response.splDb[i])) {
        spls.push(response.splDb[i]);
      }
    }
    if (!spls.length) continue;

    const range = Math.max(...spls) - Math.min(...spls);
    if (seatId === "rsp") rspRange = range;
    else realSeatRanges.push(range);
  }

  const worstSeatRange = realSeatRanges.length ? Math.max(...realSeatRanges) : Infinity;
  const allSeatRange = realSeatRanges.length
    ? realSeatRanges.reduce((sum, value) => sum + value, 0) / realSeatRanges.length
    : Infinity;
  // A design with no real seats yet still gets an RSP reading rather than none.
  const rsp = Number.isFinite(rspRange) ? rspRange : worstSeatRange;

  return {
    proxyRspRange: rsp,
    proxyWorstSeatRange: worstSeatRange,
    proxyAllSeatRange: allSeatRange,
    proxyBalancedRange: Math.max(rsp, worstSeatRange),
    ...(includeSeatDeviations ? {
      proxySeatDeviations: seatDeviationMetrics(rawTransfer, seatResponses, rsp),
    } : {}),
  };
}

// Additional screening ONLY. Reuse the existing third-octave seat-to-RSP
// difference authority on pre-correction transfers over the proxy band.
// The resulting whole-dB values are not official P20 grades or assessments.
function seatDeviationMetrics(rawTransfer, responses, rspRange) {
  const curve = response => (response?.freqsHz || []).map((frequency, i) => ({
    frequency, spl: response.splDb?.[i],
  }));
  const priority = new Map(rawTransfer.seatPriorityMap || []);
  const realIds = (rawTransfer.seatIds || []).filter(id => id !== "rsp").map(String);
  if (!realIds.length || !realIds.every(id => priority.has(id))) return null;
  const rows = computeOfficialP20Assessment({
    rspPostEqCurve: curve(responses.rsp),
    perSeatPostEqCurves: realIds.map(seatId => ({
      seatId, responseData: curve(responses[seatId]),
    })),
    assessmentStartHz: PROXY_BAND_MIN_HZ,
    assessmentEndHz: PROXY_BAND_MAX_HZ,
  }).perSeatResults;
  if (rows.length !== realIds.length || rows.some(row => !Number.isFinite(row.variationDbRaw))) return null;
  const bySeat = rows.map(row => ({
    seatId: String(row.seatId),
    isPrimary: priority.get(String(row.seatId)) === "primary",
    wholeDb: Math.floor(Math.abs(row.variationDbRaw) + 1e-9),
  }));
  const primarySeats = bySeat.filter(row => row.isPrimary);
  const primary = primarySeats.length ? primarySeats : bySeat;
  return {
    bySeat,
    primaryWorstDb: Math.max(...primary.map(row => row.wholeDb)),
    primaryTotalDb: primary.reduce((sum, row) => sum + row.wholeDb, 0),
    allWorstDb: Math.max(...bySeat.map(row => row.wholeDb)),
    rspRangeDb: Math.floor(rspRange),
  };
}

/**
 * Read proxy metrics from a stored proxyResult. Old field names are read only
 * as a compatibility fallback for objects captured before this change.
 */
export function readProxyCandidateMetrics(proxyResult) {
  if (!proxyResult) return emptyProxyCandidateMetrics();
  // Legacy: proxyP20 held the RSP range, proxyP19 held the worst-seat range.
  const rsp = proxyResult.proxyRspRange ?? proxyResult.proxyP20 ?? Infinity;
  const worst = proxyResult.proxyWorstSeatRange ?? proxyResult.proxyP19 ?? Infinity;
  return {
    proxyRspRange: rsp,
    proxyWorstSeatRange: worst,
    proxyAllSeatRange: proxyResult.proxyAllSeatRange ?? (Number.isFinite(worst) ? worst : Infinity),
    proxyBalancedRange: proxyResult.proxyBalancedRange
      ?? proxyResult.proxyBalanced
      ?? Math.max(rsp, worst),
  };
}

/** Deterministic minimum: lowest metric, then candidate id. */
function pickMinimum(list, key) {
  return list.reduce((best, candidate) => {
    if (!best) return candidate;
    const a = candidate[key], b = best[key];
    if (a < b) return candidate;
    if (a === b && String(candidate.id) < String(best.id)) return candidate;
    return best;
  }, null);
}

/**
 * Promote challengers into canonical confirmation.
 *
 * Each objective gets the candidate its OWN proxy favours — the RSP-range
 * proxy promotes the likely best P19 candidate, the worst-seat proxy promotes
 * the likely best P20 candidate, and the balanced proxy promotes a compromise.
 * The inverted pairing (RSP metric feeding the P20 slot) is gone.
 *
 * @param {Array} candidates - challengers carrying proxyResult
 * @param {number} maxChallengers
 * @returns {Array} promoted challengers, each carrying the four proxy metrics
 */
export function promoteProxyChallengers(candidates, maxChallengers) {
  const challengers = (candidates || [])
    .filter((candidate) => !candidate.isCurrent && candidate.proxyResult)
    .map((candidate) => ({ ...candidate, ...readProxyCandidateMetrics(candidate.proxyResult) }));

  if (!challengers.length) return [];

  const promoted = [];
  const promotedIds = new Set();

  function tryAdd(candidate) {
    if (!candidate || promotedIds.has(candidate.id)) return false;
    if (promoted.length >= maxChallengers) return false;
    promoted.push(candidate);
    promotedIds.add(candidate.id);
    return true;
  }

  // 1. Likely best P19 — RSP response flatness.
  tryAdd(pickMinimum(challengers, "proxyRspRange"));
  // 2. Likely best P20 — worst-seat response flatness (seat consistency).
  tryAdd(pickMinimum(challengers, "proxyWorstSeatRange"));
  // 3. Balanced compromise.
  tryAdd(pickMinimum(challengers, "proxyBalancedRange"));

  // 4. Family diversity, then best balanced fill.
  const seenFamilies = new Set(promoted.map((entry) => entry.finalist?.familyId));
  const byFamilyDiversity = [...challengers]
    .filter((candidate) => !promotedIds.has(candidate.id))
    .sort((a, b) => a.proxyBalancedRange - b.proxyBalancedRange);
  for (const challenger of byFamilyDiversity) {
    if (promoted.length >= maxChallengers) break;
    const family = challenger.finalist?.familyId || "unknown";
    if (!seenFamilies.has(family)) {
      tryAdd(challenger);
      seenFamilies.add(family);
    }
  }

  if (promoted.length < maxChallengers) {
    const remaining = challengers
      .filter((candidate) => !promotedIds.has(candidate.id))
      .sort((a, b) => a.proxyBalancedRange - b.proxyBalancedRange);
    for (const challenger of remaining) {
      if (promoted.length >= maxChallengers) break;
      tryAdd(challenger);
    }
  }

  return promoted;
}

/**
 * Add a priority-seat and a secondary-seat-protecting challenger AFTER the
 * existing three slots. Current is only a fixed comparison, never searched.
 * Missing comparable seat evidence falls back to the existing promotion order.
 */
export function promoteSeatInformedChallengers(candidates, maxChallengers, currentSeatDeviations) {
  const legacyLimit = Math.min(3, maxChallengers);
  const promoted = promoteProxyChallengers(candidates, legacyLimit);
  if (promoted.length >= maxChallengers) return promoted;

  const ids = new Set(promoted.map(candidate => candidate.id));
  const remaining = () => (candidates || [])
    .filter(candidate => !candidate.isCurrent && candidate.proxyResult && !ids.has(candidate.id));
  const metrics = candidate => candidate.proxyResult.proxySeatDeviations;
  const rank = (a, b) => {
    const x = metrics(a), y = metrics(b);
    return x.primaryWorstDb - y.primaryWorstDb
      || x.primaryTotalDb - y.primaryTotalDb
      || x.allWorstDb - y.allWorstDb
      || x.rspRangeDb - y.rspRangeDb
      || String(a.id).localeCompare(String(b.id));
  };
  const add = (candidate, promotion) => {
    if (!candidate || ids.has(candidate.id) || promoted.length >= maxChallengers) return;
    promoted.push({
      ...candidate, ...readProxyCandidateMetrics(candidate.proxyResult),
      seatInformedPromotion: promotion,
    });
    ids.add(candidate.id);
  };

  const currentBySeat = new Map((currentSeatDeviations?.bySeat || []).map(row => [row.seatId, row]));
  const comparable = candidate => {
    const rows = metrics(candidate)?.bySeat;
    return rows?.length > 0 && rows.length === currentBySeat.size
      && rows.every(row => currentBySeat.get(row.seatId)?.isPrimary === row.isPrimary);
  };
  const seatCandidates = () => remaining().filter(comparable);
  add(seatCandidates().sort(rank)[0], "primary-consistency");
  const secondaryBurden = candidate => metrics(candidate).bySeat
    .filter(row => !row.isPrimary)
    .reduce((sum, row) => sum + Math.max(0, row.wholeDb - currentBySeat.get(row.seatId).wholeDb), 0);
  add(seatCandidates().sort((a, b) => secondaryBurden(a) - secondaryBurden(b) || rank(a, b))[0],
    "secondary-protection");

  // Preserve legacy diversity/fill if the extra diagnostics are unavailable.
  for (const candidate of promoteProxyChallengers(candidates, maxChallengers)) {
    if (promoted.length >= maxChallengers) break;
    if (!ids.has(candidate.id)) {
      promoted.push({ ...candidate, seatInformedPromotion: "legacy-fill" });
      ids.add(candidate.id);
    }
  }
  return promoted;
}