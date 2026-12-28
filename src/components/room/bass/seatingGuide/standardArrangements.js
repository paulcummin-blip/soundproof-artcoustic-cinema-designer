import { FAMILY_IDS as F } from '@/components/room/bass/stage1/stage1FamilyRegistry';
import { buildPhysicalArrangementFingerprint } from '@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint';

// The standard arrangements, seeded into the one Stage 1 search so the Guide and
// the Room Mode Optimiser are offered the same layouts. Front y = 0, rear y = 1.
export const source = (xNorm, yNorm) => ({ xNorm, yNorm });
export const seed = (familyId, sources) => ({
  id: `${familyId}:${sources.map(s => `${s.xNorm}_${s.yNorm}`).join('|')}`,
  familyId, sources, searchTier: 1, symmetryState: 'symmetric', seedDisplacement: 0,
});
// Corner, quarter-width and third-width, as a fraction of the room width.
export const PAIR_OFFSETS = [0, 0.25, 0.333];

function singles() {
  return [0, 1].flatMap(y => [0, 0.25, 0.333, 0.5, 0.667, 0.75, 1].map(x => {
    const familyId = x === 0.5 ? (y ? F.ONE_REAR_MID : F.ONE_FRONT_MID)
      : !y && (x === 0.25 || x === 0.75) ? F.ONE_FRONT_QUARTER : F.ONE_BOUNDARY_CUSTOM;
    return seed(familyId, [source(x, y)]);
  }));
}

function pairs() {
  const families = [
    [F.FRONT_CORNER_PAIR, F.C_FRONT_PAIR, F.FRONT_THIRD_PAIR],
    [F.REAR_CORNER_PAIR, F.REAR_QUARTER_PAIR, F.REAR_THIRD_PAIR],
  ];
  const sameWall = [0, 1].flatMap(y => PAIR_OFFSETS.map((t, i) =>
    seed(families[y][i], [source(t, y), source(1 - t, y)])));
  return [...sameWall, seed(F.RP22_F, [source(0.5, 0), source(0.5, 1)])];
}

function quads() {
  return [F.RP22_E, F.RP22_C, F.FOUR_THIRD_PAIRS].map((familyId, i) => {
    const t = PAIR_OFFSETS[i];
    return seed(familyId, [source(t, 0), source(1 - t, 0), source(t, 1), source(1 - t, 1)]);
  });
}

/** Four across the front wall, evenly spread; `outer` is a fraction of room width from centre. */
export const screenRow = outer => seed(F.FOUR_SINGLE_WALL_ROW,
  [-1, -1 / 3, 1 / 3, 1].map(k => source(0.5 + k * outer, 0)));

/** Every standard arrangement of one quantity that the search does not already hold. */
export function standardArrangements(quantity, existing = []) {
  const have = new Set(existing.map(buildPhysicalArrangementFingerprint));
  const all = quantity === 1 ? singles() : quantity === 2 ? pairs() : quantity === 4 ? quads() : [];
  return all.filter(candidate => !have.has(buildPhysicalArrangementFingerprint(candidate)));
}