import { CANCELLATION_BANDS, cancellationInBand, detectBroadCancellations, PRIMARY_NULL_DEEP_DB } from '../bda/stage1PrimaryNullMarkers';

export const GUIDE_SEVERE_SCORE = 9;

// Same cancellation evidence as Layout. Only the existing Guide ink severity
// is derived here. Detect before selecting a view so boundary events survive.
export function assessCancellation(curve, _reference, includeEvidence = false) {
  if (curve?.some(p => !Number.isFinite(p.spl))) throw Error('Incomplete cancellation response');
  const events = detectBroadCancellations(curve);
  const find = band => events.reduce((best, event) => cancellationInBand(event, band)
    && (!best || event.depthDb > best.depthDb) ? event : best, null);
  const focus = find(CANCELLATION_BANDS.focus), standard = find(CANCELLATION_BANDS.standard);
  const score = event => event ? Math.min(30, GUIDE_SEVERE_SCORE + event.depthDb - PRIMARY_NULL_DEEP_DB) : 0;
  const evidence = { ...(standard ? { standard } : {}), ...(focus ? { focus } : {}) };
  return { standard: score(standard), focus: score(focus), ...(includeEvidence ? { evidence } : {}) };
}