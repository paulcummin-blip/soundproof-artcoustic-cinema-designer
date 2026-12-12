// Cheap response-quality evidence for crossover shortlisting.
//
// The response is judged at the RSP AND at every Primary listening position, using
// the per-seat responses the screening has already calculated. The worse of the
// two decides, so an RSP improvement cannot conceal poor Primary-seat performance.
//
// The joint crossover search screens thousands of candidates on the seat-to-seat
// P20 figure. A crossover whose main benefit is a smoother RSP response (a
// reduced peak, a filled cancellation, a cleaner crossover region) can leave P20
// unchanged and would then be ranked out before canonical confirmation sees it.
// This module adds a second screening track on RSP response quality, so such a
// candidate is retained.
//
// It is promotion evidence only. It is not P19, grades nothing, is never shown,
// and every retained candidate is still confirmed by the full canonical pipeline
// (parametric EQ pool and EQ safety limits, P19/P20, headroom and Primary-seat
// safety limits).
import { applyBassSmoothing } from "@/components/room/bass/bassGraphSmoothing";
import { artcousticHouseCurveOffsetAt } from "@/components/utils/artcousticHouseCurve";

// Same material threshold the confirmation gate applies to P19 and P20.
export const QUALITY_MATERIAL_DB = 0.25;
// Same per-seat protections the confirmation gate applies (Primary tight).
const PRIMARY_REGRESSION_DB = 0.5;
const SECONDARY_REGRESSION_DB = 2;
// Weight of Primary-seat consistency when ranking by quality, and finalist cap.
const PRIMARY_TIEBREAK = 0.1;
const PRIMARY_MEAN_WEIGHT = 0.1;
export const QUALITY_FINALIST_LIMIT = 3;
// Crossover region examined for integration, as a fraction of the installed crossover.
const REGION_LOW = 0.6;
const REGION_HIGH = 1.7;
// Extra ranking weight for cancellation depth and crossover-region deviation. A
// cancellation cannot be filled by EQ without boosting into it, so acoustic
// summation (delay, phase, polarity, crossover) is preferred to relying on EQ.
const DIP_WEIGHT = 0.25;
const REGION_WEIGHT = 0.25;

const finite = v => v !== null && v !== "" && Number.isFinite(Number(v));

/**
 * RSP response profile in dB from the 1/3-octave smoothed RSP response against
 * the house-curve SHAPE, overall level removed (calibration sets level).
 *   peakDb    largest rise above the median residual
 *   dipDb     deepest cancellation below the median residual
 *   qualityDb the larger of the two (the worst-case look of the response)
 *   regionDb  worst deviation, either direction, inside the crossover region
 * Lower is better for all. Mirrors the form of P19 on the pre-EQ response.
 */
export function rspResponseProfile(curve, startHz, endHz, crossoverHz) {
  const points = applyBassSmoothing(
    (Array.isArray(curve) ? curve : [])
      .filter(p => finite(p?.frequency) && finite(p?.spl))
      .map(p => ({ frequency: Number(p.frequency), spl: Number(p.spl) }))
      .sort((a, b) => a.frequency - b.frequency),
    "third"
  ).filter(p => p.frequency >= startHz && p.frequency <= endHz && finite(p.spl));
  const residuals = [];
  for (const p of points) {
    const shape = artcousticHouseCurveOffsetAt(p.frequency);
    if (Number.isFinite(shape)) residuals.push({ f: p.frequency, r: p.spl - shape });
  }
  if (!residuals.length) return { peakDb: Infinity, dipDb: Infinity, qualityDb: Infinity, regionDb: Infinity };
  const sorted = residuals.map(x => x.r).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const lo = finite(crossoverHz) ? REGION_LOW * Number(crossoverHz) : Infinity;
  const hi = finite(crossoverHz) ? REGION_HIGH * Number(crossoverHz) : -Infinity;
  let peakDb = 0;
  let dipDb = 0;
  let regionDb = 0;
  for (const { f, r } of residuals) {
    const d = r - median;
    peakDb = Math.max(peakDb, d);
    dipDb = Math.max(dipDb, -d);
    if (f >= lo && f <= hi) regionDb = Math.max(regionDb, Math.abs(d));
  }
  return { peakDb, dipDb, qualityDb: Math.max(peakDb, dipDb), regionDb };
}

/**
 * The same profile for every Primary seat's own combined response. The curves are
 * the per-seat responses the screening has already calculated; nothing is
 * simulated again. Seats without a usable curve are omitted.
 */
export function primarySeatProfiles(combinedBySeat, seatIds, priorityMap, startHz, endHz, crossoverHz) {
  const out = [];
  for (const seatId of seatIds || []) {
    if (seatId === "rsp" || !isPrimary(priorityMap, seatId)) continue;
    const profile = rspResponseProfile(combinedBySeat?.[seatId], startHz, endHz, crossoverHz);
    if (Number.isFinite(profile.qualityDb)) out.push({ seatId: String(seatId), ...profile });
  }
  return out;
}

/**
 * Response evidence for one candidate: the RSP and every Primary seat, judged
 * together. Each measure is the WORSE of the RSP and the worst Primary seat, so a
 * smoother RSP cannot hide a Primary seat that is still poor, and a Primary seat
 * improvement counts even when the RSP is already clean.
 */
export function responseEvidence(rspProfile, seatProfiles) {
  const seats = seatProfiles || [];
  const worst = key => Math.max(rspProfile[key], ...seats.map(s => s[key]));
  const primaryQuality = seats.length ? Math.max(...seats.map(s => s.qualityDb)) : null;
  return {
    quality: worst("qualityDb"), peak: worst("peakDb"), dip: worst("dipDb"), region: worst("regionDb"),
    rspQuality: rspProfile.qualityDb, primaryQuality,
    primaryMean: seats.length ? seats.reduce((v, s) => v + s.qualityDb, 0) / seats.length : null,
    perSeatResponse: seats.map(s => ({ seatId: s.seatId, quality: s.qualityDb, dip: s.dipDb, region: s.regionDb })),
  };
}

/**
 * No Primary seat's own response may deteriorate (worst-case, cancellation or
 * crossover region) by more than the Primary protection. Without baseline
 * Primary evidence there is nothing to protect; a Primary seat the baseline had
 * but the candidate lacks fails.
 */
export function primaryResponseProtectionHolds(baselineSeats, candidateSeats) {
  if (!Array.isArray(baselineSeats) || !baselineSeats.length) return true;
  const next = new Map((candidateSeats || []).map(s => [String(s.seatId), s]));
  for (const before of baselineSeats) {
    const after = next.get(String(before.seatId));
    if (!after) return false;
    for (const key of ["quality", "dip", "region"]) {
      if (!Number.isFinite(after[key])) return false;
      if (after[key] > before[key] + PRIMARY_REGRESSION_DB) return false;
    }
  }
  return true;
}

/** Worst-case deviation (peak or cancellation) of the smoothed RSP response. */
export function rspResponseQualityDb(curve, startHz, endHz) {
  return rspResponseProfile(curve, startHz, endHz).qualityDb;
}

const isPrimary = (priorityMap, seatId) => priorityMap.get(String(seatId)) !== "secondary";

/** Worst seat-to-RSP deviation across Primary seats only (Infinity when none are assessable). */
export function primaryWorstP20(perSeatResults, priorityMap) {
  const values = (perSeatResults || [])
    .filter(s => isPrimary(priorityMap, s.seatId) && Number.isFinite(s.variationDbRaw))
    .map(s => s.variationDbRaw);
  return values.length ? Math.max(...values) : Infinity;
}

/**
 * Ranking value for the quality track: lower is better. Cancellation depth and
 * crossover-region deviation count extra, so constructive summation is preferred
 * to relying on EQ. Primary seats break ties.
 */
export function qualityRank({ quality, dip = 0, region = 0, primaryWorst, primaryMean, effort = 0 }) {
  const primary = Number.isFinite(primaryWorst) ? primaryWorst : 0;
  const d = Number.isFinite(dip) ? dip : 0;
  const r = Number.isFinite(region) ? region : 0;
  // Mean Primary-seat response quality lets a gain at a Primary seat that is not
  // the single worst one still order candidates.
  const m = Number.isFinite(primaryMean) ? primaryMean : 0;
  return quality + DIP_WEIGHT * d + REGION_WEIGHT * r + PRIMARY_MEAN_WEIGHT * m + PRIMARY_TIEBREAK * primary + effort;
}

/** True when no seat is worse than the baseline by more than its protection allows. */
export function seatProtectionsHold(baselinePerSeat, perSeat, priorityMap) {
  const before = new Map((baselinePerSeat || []).map(s => [String(s.seatId), s.variationDbRaw]));
  for (const seat of perSeat || []) {
    const base = before.get(String(seat.seatId));
    if (!Number.isFinite(base) || !Number.isFinite(seat.variationDbRaw)) return false;
    const allowed = isPrimary(priorityMap, seat.seatId) ? PRIMARY_REGRESSION_DB : SECONDARY_REGRESSION_DB;
    if (seat.variationDbRaw > base + allowed) return false;
  }
  return true;
}

const gain = (before, after) => (Number.isFinite(before) && Number.isFinite(after) ? before - after : NaN);
const improvesBy = g => Number.isFinite(g) && g >= QUALITY_MATERIAL_DB;
const worsensBy = g => Number.isFinite(g) && g < -QUALITY_MATERIAL_DB;

/** A cancellation or crossover-region improvement, not only a peak reduction. */
const cancellationLed = (base, r) => improvesBy(gain(base.dip, r.dip)) || improvesBy(gain(base.region, r.region));

/**
 * Records that improve the RSP response materially (a lower worst-case peak or
 * cancellation, a shallower cancellation, or a cleaner crossover region) without
 * deepening a cancellation or breaking any seat protection, best first. Each
 * record carries quality, optionally dip and region, qualityRank, and perSeat
 * ([{seatId, variationDbRaw}]) from screening. When a cancellation or
 * crossover-region improvement exists, at least one is kept, so peak candidates
 * cannot crowd it out.
 */
export function selectQualityShortlist(records, baselineRecord, priorityMap, limit = QUALITY_FINALIST_LIMIT) {
  if (!baselineRecord || !Number.isFinite(baselineRecord.quality)) return [];
  const eligible = (records || [])
    .filter(r => r !== baselineRecord
      && Number.isFinite(r.quality)
      && (improvesBy(gain(baselineRecord.quality, r.quality)) || cancellationLed(baselineRecord, r))
      && !worsensBy(gain(baselineRecord.quality, r.quality))
      && !worsensBy(gain(baselineRecord.dip, r.dip))
      && seatProtectionsHold(baselineRecord.perSeat, r.perSeat, priorityMap)
      && primaryResponseProtectionHolds(baselineRecord.perSeatResponse, r.perSeatResponse))
    .sort((a, b) => a.qualityRank - b.qualityRank);
  const picks = eligible.slice(0, limit);
  const extra = eligible.find(r => cancellationLed(baselineRecord, r));
  if (extra && limit > 0 && !picks.some(r => cancellationLed(baselineRecord, r))) {
    if (picks.length >= limit) picks[limit - 1] = extra;
    else picks.push(extra);
  }
  return picks;
}

/**
 * Finalists for canonical confirmation: the existing seat-consistency shortlist
 * (best eight plus the best of every slope pair) plus the best response-quality
 * candidates. Returns the set and how many were retained by quality alone.
 */
export function buildFinalistSet({ all, slopePairs, baselineRecord, priorityMap, topN = 8 }) {
  const ranked = (all || []).slice().sort((a, b) => a.score - b.score);
  const diverse = (slopePairs || []).flatMap(([hp, lp]) => ranked
    .filter(c => c.crossover.speakerHpSlopeDbPerOct === hp && c.crossover.subwooferLpSlopeDbPerOct === lp)
    .slice(0, 1));
  const consistency = [...new Map([...ranked.slice(0, topN), ...diverse].map(c => [c.key, c])).values()];
  const quality = selectQualityShortlist(all, baselineRecord, priorityMap);
  const seen = new Set(consistency.map(c => c.key));
  const qualityOnly = quality.filter(c => !seen.has(c.key));
  return { finalists: [...consistency, ...qualityOnly], qualityOnly, qualityShortlisted: quality.length };
}