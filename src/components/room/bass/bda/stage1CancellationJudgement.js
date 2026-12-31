import { primaryCancellationEvents, CANCELLATION_BANDS, cancellationInBand } from './stage1PrimaryNullMarkers';
import { bestAvailableScore, compareBestAvailable, QUALIFICATION_STATUS } from '../stage1/stage1AcousticQualification';
import { MEANINGFUL_IMPROVEMENT_DB as material, PRIMARY_DETERIORATION_LIMIT_DB as primaryLimit } from './stage1SimplerLayoutPreference';

// Lightweight graph helper for a supplied response. Live placement advice uses
// the full-axis events measured on the original transfer instead.
export function primaryCancellationEvidence(curves) {
  const hz = curves?.frequencies;
  const primary = curves?.seats?.filter(s => s.priority === 'primary');
  if (!hz?.length || !primary?.length || primary.some(s => s.spl?.length !== hz.length || !s.spl.every(Number.isFinite))) return null;
  const average = hz.map((frequency, i) => ({ frequency, spl: primary.reduce((sum, s) => sum + s.spl[i], 0) / primary.length }));
  const seats = primary.map(s => ({ seatId: s.seatId, curve: hz.map((frequency, i) => ({ frequency, spl: s.spl[i] })) }));
  return primaryCancellationEvents(average, seats);
}

const qualification = item => item?.qualification || item?.recommendation?.evidence || item?.evidence;
const worst = (events, band) => Math.max(0, ...events
  .filter(e => e.scope !== 'group' && cancellationInBand(e, band)).map(e => e.depthDb));
const profile = events => [worst(events, CANCELLATION_BANDS.focus), worst(events, CANCELLATION_BANDS.upper)];
const difference = (before, after, limit) => Number.isFinite(before) && Number.isFinite(after) && after - before >= limit;
const read = item => item?.preliminaryAcoustics?.primary ?? item?.primaryCancellations ?? null;

export function protectsPlacementSeats(baseline, candidate) {
  const a = qualification(baseline), b = qualification(candidate);
  if (!a || !b || ![a, b].every(e => Number.isFinite(e.p20?.primary?.worstDb) && Number.isFinite(e.responseQuality?.primary?.worstDb))) return false;
  if (difference(a.p20.primary.worstDb, b.p20.primary.worstDb, primaryLimit) ||
      difference(a.responseQuality.primary.worstDb, b.responseQuality.primary.worstDb, primaryLimit) ||
      difference(a.p20.secondary?.worstDb, b.p20.secondary?.worstDb, material)) return false;
  // Preserve the existing equal-count output margin, now measured at occupied
  // seats rather than the RSP. The saved electronics and output gates are unchanged.
  const output = item => item.preliminaryAcoustics?.usefulOutputDb ?? item.screening?.efficiencyIndicator;
  return (baseline.quantity ?? baseline.sources?.length) !== (candidate.quantity ?? candidate.sources?.length) ||
    !difference(output(candidate), output(baseline), material);
}

export function comparableCancellations(a, b) {
  const av = read(a), bv = read(b);
  return !av || !bv || profile(av).every((depth, i) => Math.abs(depth - profile(bv)[i]) < material);
}

// Expose the exact seat-first evidence to both ranking and presentation.
export function seatLedMeasures(item) {
  const e = qualification(item);
  return [e?.responseQuality?.primary?.worstDb, e?.p20?.primary?.worstDb,
    e?.responseQuality?.secondary?.worstDb, e?.p20?.secondary?.worstDb,
    Number.isFinite(item?.preliminaryAcoustics?.usefulOutputDb) ? -item.preliminaryAcoustics.usefulOutputDb : null,
    e?.p19?.deviationDb];
}

export function compareSeatLed(a, b) {
  const bv = seatLedMeasures(b);
  for (const [i, value] of seatLedMeasures(a).entries()) {
    if (Number.isFinite(value) && Number.isFinite(bv[i]) && value !== bv[i]) return value - bv[i];
  }
  return 0;
}

// Anchor gains to the current choice. Low-bass takes precedence; an upper-bass
// improvement cannot buy a material loss in the foundation. An individual seat
// carries its own evidence even when the group average does not show the dip.
export function preferPracticalCancellation(baseline, ordered) {
  const before = read(baseline);
  if (!before?.length) return baseline;
  const reference = profile(before);
  let best = baseline, gains = [false, false];
  for (const candidate of ordered) {
    if (candidate === baseline || !protectsPlacementSeats(baseline, candidate)) continue;
    const events = read(candidate);
    if (!events) continue;
    const after = profile(events);
    if (after[0] - reference[0] >= material) continue;
    const improved = reference.map((depth, i) => depth - after[i] >= material);
    if (Number(improved[0]) > Number(gains[0]) || (improved[0] === gains[0] && improved[1] && !gains[1])) {
      best = candidate;
      gains = improved;
    }
  }
  return best;
}

// Formal qualification is still shown, including P19. An otherwise seat-qualified
// arrangement is not demoted in preliminary placement solely for missing P19.
export function meetsSeatingCriteria(item) {
  const q = qualification(item);
  const status = q?.status ?? (item?.recommendation?.status === 'recommended' ? QUALIFICATION_STATUS.QUALIFIES : null);
  return status === QUALIFICATION_STATUS.QUALIFIES || (q?.failures?.length > 0 && q.failures.every(f => f.group === 'rsp' && f.parameter === 'P19'));
}

export function selectPreliminaryPlacement(baseline, practical) {
  const status = qualification(baseline)?.status;
  if (![QUALIFICATION_STATUS.QUALIFIES, QUALIFICATION_STATUS.DOES_NOT_QUALIFY].includes(status)) return baseline;
  const safe = practical.filter(f => [QUALIFICATION_STATUS.QUALIFIES, QUALIFICATION_STATUS.DOES_NOT_QUALIFY].includes(qualification(f)?.status)
    && (!meetsSeatingCriteria(baseline) || meetsSeatingCriteria(f)));
  const seatingQualified = safe.filter(meetsSeatingCriteria);
  if (seatingQualified.length && !meetsSeatingCriteria(baseline)) {
    return orderPreliminaryLayouts(seatingQualified)[0] ?? baseline;
  }
  return chooseSeatLedPlacement(baseline, safe);
}

export function chooseSeatLedPlacement(baseline, comparable) {
  if (!baseline) return baseline;
  const safe = [baseline, ...comparable.filter(f => f !== baseline && protectsPlacementSeats(baseline, f))];
  const measured = item => read(item) ? profile(read(item))[0] : null;
  const known = safe.map(measured).filter(Number.isFinite);
  const bestDepth = known.length ? Math.min(...known) : null;
  // Use the established material margin and require comparable evidence before
  // a detected cancellation can reverse an otherwise supported decision.
  const options = (bestDepth === null || measured(baseline) === null ? safe : safe.filter(item => {
    const depth = measured(item);
    return depth !== null && depth - bestDepth < material;
  })).sort(compareSeatLed);
  const first = options[0] ?? baseline;
  return preferPracticalCancellation(first, options);
}

// The protection baseline is the best existing seat consistency, not an
// RSP-led composite. Historical evidence without individual response quality
// keeps its established order until comparable seat evidence is available.
export function orderPreliminaryLayouts(items) {
  const remaining = items.map(item => ({ item, score: bestAvailableScore(qualification(item)) }))
    .filter(x => x.score).sort((a, b) => {
      const qualified = Number(meetsSeatingCriteria(b.item)) - Number(meetsSeatingCriteria(a.item));
      if (qualified) return qualified;
      if ([a, b].every(x => Number.isFinite(seatLedMeasures(x.item)[0]))) {
        return a.score.primary - b.score.primary || a.score.secondary - b.score.secondary || compareSeatLed(a.item, b.item);
      }
      return compareBestAvailable(a.score, b.score);
    });
  const result = [];
  while (remaining.length) {
    const baseline = remaining[0].item;
    const comparable = remaining.filter(x => meetsSeatingCriteria(x.item) === meetsSeatingCriteria(baseline));
    const winner = chooseSeatLedPlacement(baseline, comparable.map(x => x.item));
    result.push(winner);
    remaining.splice(remaining.findIndex(x => x.item === winner), 1);
  }
  return result;
}