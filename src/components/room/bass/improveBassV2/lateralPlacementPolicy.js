// Improve Bass movement policy only. An installed layout is not a candidate.
export const requiresLateralSymmetry = (quantity) => quantity === 2 || quantity === 4;

// Compare physical cabinet centres in plan, not family labels or source order.
// Use the existing 1 mm installed geometry resolution, not the much wider
// tolerance for recognising a pair in electronic calibration.
export function allowsAutomaticPlacement(coordinates, roomDims, quantity = coordinates?.length) {
  if (!requiresLateralSymmetry(quantity)) return true;
  const width = roomDims?.widthM;
  const tolerance = 0.001;
  if (!(width > 0) || coordinates?.length !== quantity ||
      coordinates.some(p => !Number.isFinite(p?.x) || !Number.isFinite(p?.y))) return false;
  const unmatched = [...coordinates];
  function matchRemaining(points) {
    if (points.length === 0) return true;
    const [left, ...others] = points;
    if (Math.abs(left.x - width / 2) <= tolerance / 2 && matchRemaining(others)) return true;
    return others.some((right, i) => Math.abs(left.x + right.x - width) <= tolerance &&
      Math.abs(left.y - right.y) <= tolerance && matchRemaining(others.filter((_, j) => i !== j)));
  }
  return matchRemaining(unmatched);
}

export function automaticPositionPhases(quantity) {
  return requiresLateralSymmetry(quantity) ? ['symmetric'] : ['symmetric', 'asymmetric-pair', 'individual'];
}