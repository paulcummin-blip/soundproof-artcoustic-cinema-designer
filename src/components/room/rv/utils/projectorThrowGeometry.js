// projectorThrowGeometry.js
// Single source of truth for the projector throw-distance measurement.
//
// The stored projector position (y_lens_m) is the cabinet centre; the body is
// centred on it (see resolveProjectorPosition). The throw distance is measured
// from the cabinet edge closest to the screen (the lens face) to the screen
// plane, along the room depth axis. The edge is chosen by which side of the
// projector the screen is on, so it stays correct when the projector is moved,
// resized, or placed outside the room. Display only: nothing here is persisted.

const DEFAULT_BODY_DEPTH_M = 0.517;

export function resolveProjectorBodyDepthM(projectorEl) {
  return Number(projectorEl?.body_depth_m) || Number(projectorEl?.thickness_m) || DEFAULT_BODY_DEPTH_M;
}

/**
 * @param {number} centreY       Stored projector centre on the depth axis (m)
 * @param {number} screenY       Screen surface plane on the depth axis (m)
 * @param {number} bodyDepthM    Cabinet depth (m)
 * @returns {{lensFaceY:number, rearFaceY:number, throwDistM:number}|null}
 */
export function computeProjectorThrow(centreY, screenY, bodyDepthM) {
  const c = Number(centreY);
  const s = Number(screenY);
  const d = Number(bodyDepthM);
  if (![c, s, d].every(Number.isFinite)) return null;
  const towardScreen = s >= c ? 1 : -1;
  const lensFaceY = c + (towardScreen * d) / 2;
  const rearFaceY = c - (towardScreen * d) / 2;
  return { lensFaceY, rearFaceY, throwDistM: Math.abs(s - lensFaceY) };
}