// SEAT-11A/11C: the Guide's wall and placement choices. These only filter and
// label Stage 1 candidates; nothing is scored here.
import { generateStage1Candidates } from '@/components/room/bass/stage1/stage1CandidateGenerator';
import { generateAddedCoverageCandidates } from '@/components/room/bass/stage1/stage1AddedCoverage';
import { stage1CandidateFeasibility } from '@/components/room/bass/stage1/stage1PhysicalFeasibility';
import { stage1Installation } from '@/components/room/bass/stage1/stage1Installation';
import { dedupeByPhysicalArrangement } from '@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint';
import { standardArrangements } from '@/components/room/bass/seatingGuide/standardArrangements';
import { splitArrangements } from '@/components/room/bass/seatingGuide/splitArrangements';

export const LOCATIONS = [['front', 'Front'], ['rear', 'Rear'], ['both', 'Front & rear']];
export const PLACEMENTS = [['corners', 'Corners'], ['quarter', '¼ width'], ['third', '⅓ width'], ['centre', 'Centre']];

const near = (value, target) => Math.abs(value - target) < 0.005;
const placementOf = x => (near(x, 0) || near(x, 1)) ? 'corners'
  : (near(x, 0.25) || near(x, 0.75)) ? 'quarter'
    : (near(x, 1 / 3) || near(x, 2 / 3)) ? 'third'
      : near(x, 0.5) ? 'centre' : null;

const sharedPlacement = sources => {
  const placements = new Set(sources.map(s => placementOf(s.xNorm)));
  return placements.size === 1 ? [...placements][0] : null;
};

/** Front/rear wall layouts only; a wall's placement is null when its sources do not share one. */
export function layoutOf(sources) {
  if (!sources.every(s => s.yNorm === 0 || s.yNorm === 1)) return {location: null, front: null, rear: null};
  const front = sources.filter(s => s.yNorm === 0);
  const rear = sources.filter(s => s.yNorm === 1);
  return {
    location: !rear.length ? 'front' : !front.length ? 'rear' : 'both',
    front: sharedPlacement(front),
    rear: sharedPlacement(rear),
  };
}

export const matchesLayout = (layout, pick) =>
  ['location', 'front', 'rear'].every(field => !pick[field] || layout?.[field] === pick[field]);

/**
 * Installation checks for a chosen layout. A front subwoofer need not stand
 * behind the screen (a TV installation, for example), so no screen width applies.
 * Room, height and cabinet fit still do. The shared rule itself is unchanged.
 */
export const chosenLayoutAccept = roomDims => stage1Installation({...roomDims, screenWidthM: undefined}).accept;

const offered = (sources, quantity) => {
  const {location, front, rear} = layoutOf(sources);
  if (!location || (location !== 'rear' && !front) || (location !== 'front' && !rear)) return false;
  // Split layouts are equal on each wall, and four are always two front, two rear.
  if (location === 'both') return sources.filter(s => s.yNorm === 0).length === quantity / 2;
  return quantity !== 4;
};

export function layoutCandidates(roomDims, quantity) {
  const accept = chosenLayoutAccept(roomDims);
  const {candidates} = generateStage1Candidates(quantity);
  candidates.push(...standardArrangements(quantity, candidates));
  candidates.push(...splitArrangements(quantity));
  candidates.push(...generateAddedCoverageCandidates(quantity, candidates, roomDims));
  return dedupeByPhysicalArrangement(candidates).filter(candidate =>
    offered(candidate.sources, quantity) && accept(candidate) &&
    stage1CandidateFeasibility(candidate, roomDims).feasible);
}

/** The supported wall and placement combinations. */
export function availableLayouts(roomDims, quantity) {
  return [...new Map(layoutCandidates(roomDims, quantity).map(c => {
    const layout = layoutOf(c.sources);
    return [`${layout.location}|${layout.front}|${layout.rear}`, layout];
  })).values()];
}

/** Keep the other choices where supported; otherwise leave them to the Stage 1 ranking. */
export function nextPick(options, current, field, value) {
  let next = {...current, [field]: value};
  if (field === 'location') {
    next.front = value === 'rear' ? null : current.front ?? current.rear;
    next.rear = value === 'front' ? null : current.rear ?? current.front;
  }
  if (options.some(option => matchesLayout(option, next))) return next;
  return {location: next.location, front: null, rear: null, [field]: value};
}