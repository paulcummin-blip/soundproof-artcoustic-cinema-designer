import { classifyMovementPracticality, isInstalledOnPracticalWall } from '../best-layout/practicalPlacementAuthority.js';
import { COORDINATE_SPACE, resolveCabinetCentre, validateCabinetBoundary, validateCabinetOverlap } from '../stage2/installableWallCentreAuthority.js';
import { buildStage2Sources } from '../stage2/stage2CanonicalEvaluation.js';
import { allowsAutomaticPlacement } from './lateralPlacementPolicy.js';
import { PAIR_OFFSETS } from './practicalWallSearch.js';
import { validateAProhibition } from '../stage1/stage1GeometryValidator.js';

const spreads = ['corners', 'quarter', 'third'];
const fraction = { corners: 0, quarter: 1 / 4, third: 1 / 3 };
const refinementsM = [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3];
const mirrored = (width, left) => [left, width - left];
const combinations = (front, rear) => front.flatMap(f => rear.map(r => [f, r]));

export function resolvedCandidateSources(finalist, roomDims, model, bottomHeight, rsp, frontOrientation, rearOrientation) {
  const sources = buildStage2Sources(finalist, roomDims, model, 0, bottomHeight, rsp, true, frontOrientation, rearOrientation);
  if (sources.some(s => !validateCabinetBoundary({ centre: s, roomDims,
    cabinetWidthM: s.cabinetWidthM, cabinetDepthM: s.cabinetDepthM }).valid) ||
    !validateCabinetOverlap({ sources }).valid) return null;
  return sources;
}

export function standardMirroredFinalists(quantity) {
  const wall = (name, y) => mirrored(1, fraction[name]).map(xNorm => ({ xNorm, yNorm: y, coordinateSpace: COORDINATE_SPACE.WALL_REFERENCE }));
  const seed = (name, sources) => ({ id: `improve-bass-${name}`, familyId: `position-${name}`, sources });
  if (quantity === 4) return combinations(spreads, spreads).map(([f, r]) => seed(`front-${f}-rear-${r}`, [...wall(f, 0), ...wall(r, 1)]));
  if (quantity !== 2) return [];
  return [...spreads.flatMap(s => [seed(`front-${s}`, wall(s, 0)), seed(`rear-${s}`, wall(s, 1))]),
    seed('front-rear-centres', [0, 1].map(yNorm => ({xNorm: 0.5, yNorm, coordinateSpace: COORDINATE_SPACE.WALL_REFERENCE})))];
}

export function generateMirroredWallCandidates({ currentPositions, roomDims, groups, cabinetDims, rspPosition, bottomHeight, mounts = {} }) {
  const { widthM: W, lengthM: L } = roomDims;
  if (!(W > 0 && L > 0)) return [];
  const { model, frontOrientation, rearOrientation } = mounts;
  const buckets = { front: [], rear: [] };
  currentPositions.forEach((p, i) => {
    const wall = isInstalledOnPracticalWall(p, roomDims);
    if (wall) buckets[wall].push(i);
  });
  const wallOptions = (indexes, yNorm) => {
    if (indexes.length < 2) return [{ name: indexes.length ? 'centre' : null, xs: indexes.map(() => W / 2) }];
    if (indexes.length !== 2) return [];
    indexes.sort((a, b) => currentPositions[a].x - currentPositions[b].x);
    const [a, b] = indexes.map(i => currentPositions[i]);
    const corner = Math.max(...[a, b].map(p => resolveCabinetCentre({ roomDims, xNorm: 0, yNorm,
      coordinateSpace: COORDINATE_SPACE.WALL_REFERENCE, modelKey: p.model || model,
      orientation: p.orientation || (yNorm ? rearOrientation : frontOrientation),
      cabinetWidthM: model || p.model ? undefined : cabinetDims.widthM,
      cabinetDepthM: model || p.model ? undefined : cabinetDims.depthM }).x));
    const installedLeft = (W - (b.x - a.x)) / 2;
    const boundedSpread = (name, left, kind) => ({ name, kind, xs: mirrored(W, left) });
    return [...spreads.map(name => boundedSpread(name, name === 'corners' ? corner : W * fraction[name], 'standard')),
      ...refinementsM.map(delta => boundedSpread(`refine-${delta}`, installedLeft + delta, delta === 0 ? 'installed' : 'refine')),
      ...PAIR_OFFSETS.map(offset => boundedSpread(`spread-${offset}`, W * (0.5 - offset), 'ladder'))].filter(option => option.xs[0] < W / 2);
  };
  const front = wallOptions(buckets.front, 0), rear = wallOptions(buckets.rear, 1);
  const seen = new Set();
  const result = [];
  for (const [f, r] of combinations(front, rear)) {
    // Keep the full standard grid and the existing wall ladder, without
    // multiplying the latter into a second broad search.
    const [first, second] = f.kind === 'ladder' ? [f, r] : [r, f];
    if (first.kind === 'ladder' && second.kind && second.kind !== 'installed' && first.name !== second.name) continue;
    if (f.kind === 'refine' && r.kind === 'refine' && f.name !== r.name) continue;
    const coordinates = currentPositions.map(p => ({ x: p.x, y: p.y }));
    for (const [wall, option] of [['front', f], ['rear', r]]) {
      buckets[wall].forEach((i, slot) => { coordinates[i].x = option.xs[slot]; });
    }
    if (!allowsAutomaticPlacement(coordinates, roomDims) ||
        !classifyMovementPracticality({ currentPositions, coordinates, roomDims, groups }).practical ||
        coordinates.every((p, i) => Math.abs(p.x - currentPositions[i].x) <= 0.01)) continue;
    const key = coordinates.map(p => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join('|');
    if (seen.has(key)) continue;
    const name = [f.name && `front ${f.name}`, r.name && `rear ${r.name}`].filter(Boolean).join(', ');
    const id = `mirrored-wall-${f.name}-${r.name}`;
    const finalist = { id, sources: coordinates.map((p, i) => ({
      xNorm: p.x / W, yNorm: p.y / L, coordinateSpace: COORDINATE_SPACE.CABINET_CENTRE,
      sourceId: currentPositions[i].sourceId, modelKey: currentPositions[i].model,
      bottomHeightM: currentPositions[i].bottomHeightM, orientation: currentPositions[i].orientation,
    })) };
    if (!validateAProhibition(finalist.sources).passes) continue;
    const resolved = resolvedCandidateSources(finalist, roomDims, model, bottomHeight, rspPosition, frontOrientation, rearOrientation);
    if (!resolved) continue;
    seen.add(key);
    result.push({ id, coordinates: resolved.map(({ x, y, z }) => ({ x, y, z })), movement: `Mirrored placement: ${name}`, phase: 'symmetric' });
  }
  return result;
}