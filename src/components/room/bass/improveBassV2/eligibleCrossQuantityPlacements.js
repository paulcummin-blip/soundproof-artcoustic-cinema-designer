import { classifyPlacementPracticality } from '../best-layout/practicalPlacementAuthority.js';
import { COORDINATE_SPACE } from '../stage2/installableWallCentreAuthority.js';
import { allowsAutomaticPlacement, requiresLateralSymmetry } from './lateralPlacementPolicy.js';
import { resolvedCandidateSources, standardMirroredFinalists } from './mirroredPlacementCandidates.js';
import { screenPositionCandidates, promoteScreenedCandidates } from './positionScreeningEngine.js';
import { MAX_CROSS_QUANTITY_CANDIDATES_PER_QUANTITY } from './candidateDesignContext.js';

export function eligibleCrossQuantityPlacements({ finalists, quantity, roomDims, selectedSubModel,
  subwooferBottomHeightM, seatingPositions, rspPosition, frontOrientation, rearOrientation }) {
  const limit = MAX_CROSS_QUANTITY_CANDIDATES_PER_QUANTITY;
  if (!requiresLateralSymmetry(quantity)) return finalists.slice(0, limit);
  const practical = coordinates => allowsAutomaticPlacement(coordinates, roomDims, quantity) &&
    classifyPlacementPracticality({ coordinates, roomDims }).practical;
  // Stage 2 remains shared with Starting Layout and the Guide. Its already
  // assessed placements are optional seeds, not Improve Bass's search space.
  const eligible = finalists.filter(f => practical(f.coordinates));
  if (!selectedSubModel || !rspPosition || !seatingPositions?.length) return eligible.slice(0, limit);
  const generated = standardMirroredFinalists(quantity).flatMap(f => {
    const sources = resolvedCandidateSources(f, roomDims, selectedSubModel, subwooferBottomHeightM,
      rspPosition, frontOrientation, rearOrientation);
    if (!sources || !practical(sources)) return [];
    const coordinates = sources.map(({ x, y, z }) => ({ x, y, z }));
    return [{ ...f, coordinates, sources: coordinates.map(({x, y}) => ({
      xNorm: x / roomDims.widthM, yNorm: y / roomDims.lengthM, coordinateSpace: COORDINATE_SPACE.CABINET_CENTRE,
    })) }];
  });
  if (!generated.length) return eligible.slice(0, limit);
  // Same bounded discovery and downstream confirmation as the local search;
  // the full physically feasible standard grid enters acoustic screening.
  const screened = screenPositionCandidates(generated, roomDims, seatingPositions, rspPosition,
    subwooferBottomHeightM, undefined, { qStrategy: 'ab_corrected' });
  const fromGrid = promoteScreenedCandidates(screened.ranked, limit);
  const key = f => f.coordinates.map(p => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).sort().join('|');
  const unique = new Map();
  // Represent the generated grid as well as the best practical Stage 2 seed.
  for (const f of [...fromGrid.slice(0, 1), ...eligible.slice(0, 1), ...fromGrid.slice(1), ...eligible.slice(1)]) {
    if (!unique.has(key(f))) unique.set(key(f), f);
  }
  return [...unique.values()].slice(0, limit);
}