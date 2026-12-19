/**
 * Technical Report presentation of viewing angles: whole degrees, for display only.
 * The published full-precision angle remains the authority for every calculation and
 * RP23 grade; this helper never feeds a result back into the engineering.
 */
export function roundViewingAngleDeg(angleDeg) {
  if (angleDeg == null || angleDeg === "") return null;
  const value = Number(angleDeg);
  return Number.isFinite(value) ? Math.round(value) : null;
}

export function formatViewingAngle(angleDeg, fallback = "—") {
  const rounded = roundViewingAngleDeg(angleDeg);
  return rounded == null ? fallback : `${rounded}°`;
}