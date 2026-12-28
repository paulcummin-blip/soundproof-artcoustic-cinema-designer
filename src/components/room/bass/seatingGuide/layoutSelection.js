// SEAT-11A: the Guide's Location and Placement choices. These only filter and
// label the existing Stage 1 candidates; nothing is generated or scored here.
import { generateStage1Candidates } from '@/components/room/bass/stage1/stage1CandidateGenerator';
import { generateAddedCoverageCandidates } from '@/components/room/bass/stage1/stage1AddedCoverage';
import { stage1CandidateFeasibility } from '@/components/room/bass/stage1/stage1PhysicalFeasibility';
import { stage1Installation } from '@/components/room/bass/stage1/stage1Installation';
import { dedupeByPhysicalArrangement } from '@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint';
import { standardArrangements } from '@/components/room/bass/seatingGuide/standardArrangements';

export const LOCATIONS = [['front', 'Front'], ['rear', 'Rear'], ['both', 'Front & rear']];
export const PLACEMENTS = [['corners', 'Corners'], ['quarter', '¼ width'], ['third', '⅓ width'], ['centre', 'Centre']];

const near = (value, target) => Math.abs(value - target) < 0.005;
const placementOf = x => (near(x, 0) || near(x, 1)) ? 'corners'
  : (near(x, 0.25) || near(x, 0.75)) ? 'quarter'
    : (near(x, 1 / 3) || near(x, 2 / 3)) ? 'third'
      : near(x, 0.5) ? 'centre' : null;

/** Front/rear wall layouts only; a field is null when the sources do not share it. */
export function layoutOf(sources) {
  const onFrontRear = sources.every(s => s.yNorm === 0 || s.yNorm === 1);
  if (!onFrontRear) return {location: null, placement: null};
  const front = sources.filter(s => s.yNorm === 0).length;
  const placements = new Set(sources.map(s => placementOf(s.xNorm)));
  return {
    location: front === sources.length ? 'front' : front === 0 ? 'rear' : 'both',
    placement: placements.size === 1 ? [...placements][0] : null,
  };
}

export const matchesLayout = (layout, pick) =>
  (!pick.location || layout?.location === pick.location) &&
  (!pick.placement || layout?.placement === pick.placement);

/** Stage 1 candidates that pass the installation checks and carry both labels. */
export function layoutCandidates(roomDims, quantity) {
  const installation = stage1Installation(roomDims);
  const {candidates} = generateStage1Candidates(quantity);
  candidates.push(...standardArrangements(quantity, candidates), ...installation.seeds(quantity));
  candidates.push(...generateAddedCoverageCandidates(quantity, candidates, roomDims));
  return dedupeByPhysicalArrangement(candidates).filter(candidate => {
    const {location, placement} = layoutOf(candidate.sources);
    return location && placement && installation.accept(candidate) &&
      stage1CandidateFeasibility(candidate, roomDims).feasible;
  });
}

/** The supported Location × Placement combinations. */
export function availableLayouts(roomDims, quantity) {
  const found = new Map(layoutCandidates(roomDims, quantity).map(c => {
    const layout = layoutOf(c.sources);
    return [`${layout.location}|${layout.placement}`, layout];
  }));
  return [...found.values()];
}

/** Keep the other choice where supported; otherwise leave it to the Stage 1 ranking. */
export function nextPick(options, current, field, value) {
  const other = field === 'location' ? 'placement' : 'location';
  const supported = options.some(o => o[field] === value && o[other] === current[other]);
  return {[field]: value, [other]: supported ? current[other] : null};
}