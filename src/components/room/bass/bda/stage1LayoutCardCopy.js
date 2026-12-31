import { presentationStateOf } from './stage1PresentationState';
import { buildEvidenceRows } from './stage1QualificationDisplay';

const BENEFIT = {
  primaryResponse: 'Closer match to the target bass response at the primary seats',
  primary: 'More consistent bass across the primary seats',
  secondary: 'More consistent bass across the secondary seats',
  foundation: 'Stronger low bass across the seating area',
  upperBass: 'A smaller shared dip in the upper bass',
  consistency: 'More consistent bass from seat to seat below 80 Hz',
};
const LABEL = { rsp: 'reference position response', primary: 'primary seating consistency', secondary: 'secondary seating consistency' };


export function layoutPlacementLabel(label) {
  return (label || '').replace(/^RP22 [A-Z] · /, '').replace('Front/rear', 'Front and rear').replace(/ · fallback$/, '');
}

// Interpret existing assessment evidence for copy only. Never promote a layout
// or present a tied preference as proof of superior acoustic performance.
export function buildLayoutCardCopy(option, options, preferredKey, assessmentReady) {
  if (!assessmentReady || !option?.ready || !option.recommendation?.evidence) return {};
  const state = presentationStateOf(option);
  if (state === 'unable') return {};
  const others = options.filter((o) => o && o.evidenceKey !== option.evidenceKey);
  const allCompared = others.length > 0 && others.every((o) => o.ready && o.recommendation?.evidence && presentationStateOf(o) !== 'unable');
  const preference = option.recommendation.simplerLayout;
  const peers = others.filter((o) => presentationStateOf(o) === state);
  const distinct = allCompared && peers.every((o) => o.isCurrent
    ? !!option.comparison?.earned && option.comparison.better
    : !option.isCurrent && preference?.earned?.some((gain) => gain.from === o.quantity && gain.to === option.quantity));
  const best = option.evidenceKey === preferredKey && distinct;
  const bestAvailable = state === 'optimise' && allCompared && !option.isCurrent && option.recommendation.tier === 'best_available' &&
    !option.recommendation.acousticRank?.equivalentQuantities?.length &&
    others.every((o) => !o.isCurrent && presentationStateOf(o) === 'optimise');
  const badge = best ? 'Best acoustic performance' : bestAvailable ? 'Best available performance' : '';
  const earned = option.comparison ? (option.comparison.better ? option.comparison.earned : null)
    : !option.isCurrent && option.recommendation.simplerLayout?.earned?.find((gain) => gain.to === option.quantity);
  const benefit = BENEFIT[earned?.metricId];
  const reference = others.find((o) => o.isCurrent);
  const comparator = option.comparison ? (reference?.planned ? 'the starting layout' : 'the current layout') : `the ${earned?.from}-subwoofer layout`;
  const concern = earned?.concern?.hz ? `; review the dip near ${Math.round(earned.concern.hz)} Hz during calibration` : '';
  const limits = buildEvidenceRows(option.recommendation).filter((row) => row.status === 'fail' && LABEL[row.id]).map((row) => LABEL[row.id]);
  const limitation = limits.length ? `Design limits are exceeded for ${limits.join(', ')}.` : '';
  if (option.isCurrent && !option.planned && allCompared && others.every((o) => o.comparison?.after != null && !o.comparison.better)) {
    return { badge, description: 'No evaluated alternative offers a clear overall improvement.' };
  }
  if (bestAvailable || (best && limitation)) return { badge, description: limitation };
  return { badge, description: benefit ? `${benefit} than with ${comparator}${concern}.` : '' };
}