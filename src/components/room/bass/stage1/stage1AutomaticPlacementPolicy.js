// UAT-06A: only automatic proposed placements are subject to this policy.
// Normalised wall coordinates are checked by their geometry, not family labels.
// The Guide and assessment of an installed/manual layout do not use this gate.
import { allowsAutomaticPlacement } from '../improveBassV2/lateralPlacementPolicy';

export function allowsStage1AutomaticPlacement(candidate, roomDims) {
  const sources = candidate?.sources;
  if (!Array.isArray(sources) || !sources.length) return false;
  // Persisted normalised positions have three decimal places. Reflection is
  // exact at that resolution; check again in the actual room when available.
  const widthM = roomDims?.widthM > 0 ? roomDims.widthM : 1000;
  const lengthM = roomDims?.lengthM > 0 ? roomDims.lengthM : 1000;
  return allowsAutomaticPlacement(sources.map(s => ({
    x: s.xNorm * widthM, y: s.yNorm * lengthM,
  })), { widthM });
}
