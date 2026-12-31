import { presentationStateOf } from './stage1PresentationState';
import { bestAvailableScore, compareBestAvailable } from '../stage1/stage1AcousticQualification';
import { roundDb } from './stage1QualificationDisplay';
import { PRIMARY_NULL_SEVERE_DB } from './stage1PrimaryNullMarkers';
import { comparableCancellations, preferPracticalCancellation } from './stage1CancellationJudgement';
import { stage1CabinetFootprint } from './stage1CabinetFootprint';
import { WALL_BUFFER_M } from '@/components/utils/subwooferInstanceMigration';

const BENEFIT = {
  primaryResponse: 'Improved bass response at Primary seats.',
  primary: 'Greater consistency at Primary seats.',
  secondary: 'Greater consistency at Secondary seats.',
  foundation: 'Stronger low bass across the seating area.',
  upperBass: 'Smoother upper-bass response.',
  consistency: 'Greater seating consistency below 80 Hz.',
};

// Use coordinates instead of opaque search-family names. Never label a custom
// position as a standard quarter/third when the source isn't actually there.
function wallDescription(coords, roomDims, isCurrent) {
  const width = roomDims.widthM;
  const sorted = coords.slice().sort((a,b)=>a.x-b.x);
  const xs = sorted.map(c => c.x / width);
  const near = (x, y) => Math.abs(x - y) <= 0.006;
  const corner = (index, side) => {
    if (near(xs[index], side)) return true;
    if (!isCurrent) return false;
    const f = stage1CabinetFootprint(sorted[index], roomDims);
    return Boolean(f && (f.wall === "front" || f.wall === "rear") &&
      Math.abs((side === 0 ? f.x : width - f.x - f.width) - WALL_BUFFER_M) <= 0.001);
  };
  if (xs.length === 1) {
    if (near(xs[0], .5)) return 'centre';
    if (corner(0, 0) || corner(0, 1)) return 'corner';
    if (near(xs[0], .25) || near(xs[0], .75)) return 'quarter position';
    if (near(xs[0], 1/3) || near(xs[0], 2/3)) return 'third position';
    return 'wall position';
  }
  if (xs.length === 2) {
    if (corner(0, 0) && corner(1, 1)) return 'corners';
    if (near(xs[0], .25) && near(xs[1], .75)) return 'quarter positions';
    if (near(xs[0], 1/3) && near(xs[1], 2/3)) return 'third positions';
    return 'wall pair';
  }
  return 'wall positions';
}

export function layoutPlacementLabel(label, option, roomDims) {
  const coords = option?.coordinates;
  const width = roomDims?.widthM;
  if (width > 0 && coords?.length && coords.every(c => Number.isFinite(c.x))) {
    // A manual installation away from either wall must not be called a wall pair.
    const boundary = coords.every(c => Math.min(Math.abs(c.y), Math.abs(roomDims.lengthM - c.y)) <= (option.isCurrent ? .5 : .001));
    if (!boundary) return option.isCurrent ? 'Custom positions' : (label?.includes('Side') ? label : 'Custom positions');
    const front = coords.filter(c => c.placement === 'front');
    const rear = coords.filter(c => c.placement === 'rear');
    if (front.length + rear.length === coords.length) {
      const f = front.length ? wallDescription(front, roomDims, option.isCurrent) : '';
      const r = rear.length ? wallDescription(rear, roomDims, option.isCurrent) : '';
      if (!f) return 'Rear ' + r;
      if (!r) return 'Front ' + f;
      if (f === r) return 'Front and rear ' + (f === 'centre' || f === 'corner' || f === 'wall pair' ? f + 's' : f);
      const short = v => v.replace('quarter positions', 'quarters').replace('third positions', 'thirds');
      return 'Front ' + short(f) + ', rear ' + short(r);
    }
  }
  return (label || '').replace(/^RP22 [A-Z] · /, '').replace('Front/rear', 'Front and rear')
    .replace(/ · fallback$/, '').replace(/Boundary custom/i, 'Custom positions');
}

const visibleScore = o => {
  const e = o.recommendation.evidence;
  return [roundDb(e.p19?.deviationDb), roundDb(e.p20?.primary?.worstDb),
    roundDb(e.p20?.secondary?.worstDb)].join('|');
};

// Existing Stage 1 acoustic ranking, evaluated by evidence identity rather than
// quantity (the starting design and an alternative can both use two subs).
// Qualifying evidence takes precedence. No cost/quantity preference is used.
// Equal displayed evidence shares a distinction. The ranking is explicitly
// selection-stage only; it does not certify finished cinema performance.
export function bestAcousticLayoutKeys(options) {
  const list = (options || []).filter(Boolean);
  if (list.length < 2 || list.some(o => !o.ready || presentationStateOf(o) === 'unable' ||
    !bestAvailableScore(o.recommendation?.evidence))) return [];
  const qualifies = list.filter(o => presentationStateOf(o) === 'recommended');
  const ranked = (qualifies.length ? qualifies : list).map(o => ({
    option:o, score:bestAvailableScore(o.recommendation.evidence),
  })).sort((a,b) => compareBestAvailable(a.score,b.score));
  const preferred = preferPracticalCancellation(ranked[0].option, ranked.map(x => x.option));
  const first = ranked.find(x => x.option === preferred);
  return ranked.filter(x => (compareBestAvailable(x.score, first.score) === 0 ||
    visibleScore(x.option) === visibleScore(first.option)) && comparableCancellations(x.option, preferred))
    .map(x => x.option.evidenceKey);
}

const earnedFor = option => option?.comparison
  ? (option.comparison.better ? option.comparison.earned : null)
  : !option?.isCurrent && option?.recommendation?.simplerLayout?.earned?.find(gain => gain.to === option.quantity);


export function buildLayoutCardCopy(option, options, preferredKey, assessmentReady, responsePreview = null) {
  if (!assessmentReady || !option?.ready || !option.recommendation?.evidence ||
      presentationStateOf(option) === 'unable') return {};
  const best = bestAcousticLayoutKeys(options);
  const contenders = options.filter(o => o && o.evidenceKey !== option.evidenceKey);
  const qualifies = presentationStateOf(option) === 'recommended';
  // A ranking is not a claim that a layout is calibration-ready. Existing
  // broad cancellation evidence can also qualify a recommendation's wording.
  const severePrimaryCancellation = responsePreview?.nullMarkers?.some(m => m.severe) || option.primaryCancellations?.some(f =>
    f.depthDb >= PRIMARY_NULL_SEVERE_DB);
  const badge = best.includes(option.evidenceKey)
    ? qualifies && !severePrimaryCancellation ? 'Recommended placement' : 'Highest-ranked placement'
    : '';
  const earned = earnedFor(option);
  // Where multiple alternatives demonstrate the same improvement, give the
  // words to the strongest measured example. The figures remain visible.
  const peers = options.filter(o => o && earned?.metricId && earnedFor(o)?.metricId === earned.metricId)
    .sort((a,b) => (earnedFor(b)?.improvementDb || 0) - (earnedFor(a)?.improvementDb || 0));
  const benefit = peers[0]?.evidenceKey === option.evidenceKey ? BENEFIT[earned?.metricId] : '';
  const description = option.isCurrent && best.includes(option.evidenceKey) &&
    contenders.every(o => o.comparison?.after != null && !o.comparison.better)
    ? 'No clear placement improvement from the alternatives.' : benefit || '';
  return { badge, description };
}