import { primaryCancellationEvents } from './stage1PrimaryNullMarkers';
import { bestAvailableScore, compareBestAvailable, QUALIFICATION_STATUS } from '../stage1/stage1AcousticQualification';
import { MEANINGFUL_IMPROVEMENT_DB as material, PRIMARY_DETERIORATION_LIMIT_DB as primaryLimit } from './stage1SimplerLayoutPreference';

// Use the same 20–120 Hz refined curves as the graph, before display normalisation.
export function primaryCancellationEvidence(curves) {
  const hz = curves?.frequencies;
  const primary = curves?.seats?.filter(s => s.priority === 'primary');
  if (!hz?.length || !primary?.length || primary.some(s => s.spl?.length !== hz.length || !s.spl.every(Number.isFinite))) return null;
  const average = hz.map((frequency, i) => ({ frequency, spl: primary.reduce((sum, s) => sum + s.spl[i], 0) / primary.length }));
  const seats = primary.map(s => ({ seatId: s.seatId, curve: hz.map((frequency, i) => ({ frequency, spl: s.spl[i] })) }));
  return primaryCancellationEvents(average, seats);
}

const profile = events => [
  Math.max(0, ...events.filter(e => e.centreHz >= 30 && e.centreHz < 60).map(e => e.depthDb)),
  Math.max(0, ...events.filter(e => e.centreHz >= 60 && e.centreHz <= 120).map(e => e.depthDb)),
];
const difference = (before, after, limit) => Number.isFinite(before) && Number.isFinite(after) && after - before >= limit;

function protectsExistingPerformance(baseline, candidate) {
  const a = baseline.qualification || baseline.recommendation?.evidence;
  const b = candidate.qualification || candidate.recommendation?.evidence;
  if (!a || !b || ![a, b].every(e => Number.isFinite(e.p19?.deviationDb) && Number.isFinite(e.p20?.primary?.worstDb) && Number.isFinite(e.responseQuality?.primary?.worstDb))) return false;
  if (difference(a.p19.deviationDb, b.p19.deviationDb, primaryLimit) ||
      difference(a.p20.primary.worstDb, b.p20.primary.worstDb, primaryLimit) ||
      difference(a.responseQuality.primary.worstDb, b.responseQuality.primary.worstDb, primaryLimit) ||
      difference(a.p20.secondary?.worstDb, b.p20.secondary?.worstDb, material)) return false;
  // Normalised 20–80 Hz RSP transfer is comparable for equal source counts, not
  // a product output/headroom claim. The existing electronic output gates stand.
  return (baseline.quantity ?? baseline.sources?.length) !== (candidate.quantity ?? candidate.sources?.length) ||
    !difference(candidate.screening?.efficiencyIndicator, baseline.screening?.efficiencyIndicator, material);
}

const read = item => 'primaryCancellations' in item ? item.primaryCancellations
  : primaryCancellationEvidence(item.qualification?.curves ?? item.qualificationCurves);

export function comparableCancellations(a, b) {
  const av = read(a), bv = read(b);
  return !av || !bv || profile(av).every((depth, i) => Math.abs(depth - profile(bv)[i]) < material);
}

// Anchor every comparison to the previous winner, never a chain of small losses.
// Compare worst qualified depth in each band; a material loss in one band is not
// traded for a gain in another. Equivalent benefits keep the existing order.
export function preferPracticalCancellation(baseline, ordered) {
  if (!baseline) return baseline;
  const before = read(baseline);
  if (!before?.length) return baseline;
  const reference = profile(before);
  if (!reference.some(Boolean)) return baseline;
  let best = baseline;
  let gains = [false, false];
  for (const candidate of ordered) {
    if (candidate === baseline || !protectsExistingPerformance(baseline, candidate)) continue;
    const events = read(candidate);
    if (!events) continue;
    const after = profile(events);
    if (after.some((depth, i) => depth - reference[i] >= material)) continue;
    const improved = reference.map((depth, i) => depth - after[i] >= material);
    if (Number(improved[0]) > Number(gains[0]) || (improved[0] === gains[0] && improved[1] && !gains[1])) {
      best = candidate;
      gains = improved;
    }
  }
  return best;
}

export function selectPreliminaryPlacement(baseline, practical) {
  const status = baseline?.qualification?.status;
  if (![QUALIFICATION_STATUS.QUALIFIES, QUALIFICATION_STATUS.DOES_NOT_QUALIFY].includes(status)) return baseline;
  const scored = practical.filter(f => f.qualification?.status === status)
    .map(f => ({ f, score: bestAvailableScore(f.qualification) })).filter(x => x.score);
  if (status === QUALIFICATION_STATUS.DOES_NOT_QUALIFY) scored.sort((a, b) => compareBestAvailable(a.score, b.score));
  return preferPracticalCancellation(baseline, scored.map(x => x.f));
}