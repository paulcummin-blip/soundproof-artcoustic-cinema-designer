// Cheap response-quality evidence for crossover shortlisting.
//
// The joint crossover search screens thousands of candidates on the seat-to-seat
// P20 figure. A crossover whose main benefit is a smoother RSP response (for
// example a reduced peak around 100 Hz) can leave P20 unchanged and would then
// be ranked out before canonical confirmation sees it. This module adds a second
// screening track on RSP response quality, so such a candidate is retained.
//
// It is promotion evidence only. It is not P19, grades nothing, is never shown,
// and every retained candidate is still confirmed by the full canonical pipeline
// (parametric EQ pool, P19/P20, headroom and Primary-seat safety limits).
import { applyBassSmoothing } from "@/components/room/bass/bassGraphSmoothing";
import { artcousticHouseCurveOffsetAt } from "@/components/utils/artcousticHouseCurve";

// Same material threshold the confirmation gate applies to P19 and P20.
export const QUALITY_MATERIAL_DB = 0.25;
// Same per-seat protections the confirmation gate applies (Primary tight).
const PRIMARY_REGRESSION_DB = 0.5;
const SECONDARY_REGRESSION_DB = 2;
// Weight of Primary-seat consistency when ranking by quality, and finalist cap.
const PRIMARY_TIEBREAK = 0.1;
export const QUALITY_FINALIST_LIMIT = 3;

const finite = v => v !== null && v !== "" && Number.isFinite(Number(v));

/**
 * RSP response quality in dB: the largest deviation of the 1/3-octave smoothed
 * RSP response from the house-curve SHAPE across the assessment band, with the
 * overall level removed (calibration sets level). Lower is better. This mirrors
 * the form of P19 on the pre-EQ response.
 */
export function rspResponseQualityDb(curve, startHz, endHz) {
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
    if (Number.isFinite(shape)) residuals.push(p.spl - shape);
  }
  if (!residuals.length) return Infinity;
  const sorted = residuals.slice().sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  return residuals.reduce((m, r) => Math.max(m, Math.abs(r - median)), 0);
}

const isPrimary = (priorityMap, seatId) => priorityMap.get(String(seatId)) !== "secondary";

/** Worst seat-to-RSP deviation across Primary seats only (Infinity when none are assessable). */
export function primaryWorstP20(perSeatResults, priorityMap) {
  const values = (perSeatResults || [])
    .filter(s => isPrimary(priorityMap, s.seatId) && Number.isFinite(s.variationDbRaw))
    .map(s => s.variationDbRaw);
  return values.length ? Math.max(...values) : Infinity;
}

/** Ranking value for the quality track: lower is better. Primary seats break ties. */
export function qualityRank({ quality, primaryWorst, effort = 0 }) {
  const primary = Number.isFinite(primaryWorst) ? primaryWorst : 0;
  return quality + PRIMARY_TIEBREAK * primary + effort;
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

/**
 * Records that improve RSP response quality materially without breaking any
 * seat protection, best first. Each record carries quality, qualityRank,
 * perSeat ([{seatId, variationDbRaw}]) from screening.
 */
export function selectQualityShortlist(records, baselineRecord, priorityMap, limit = QUALITY_FINALIST_LIMIT) {
  if (!baselineRecord || !Number.isFinite(baselineRecord.quality)) return [];
  return (records || [])
    .filter(r => r !== baselineRecord
      && Number.isFinite(r.quality)
      && baselineRecord.quality - r.quality >= QUALITY_MATERIAL_DB
      && seatProtectionsHold(baselineRecord.perSeat, r.perSeat, priorityMap))
    .sort((a, b) => a.qualityRank - b.qualityRank)
    .slice(0, limit);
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