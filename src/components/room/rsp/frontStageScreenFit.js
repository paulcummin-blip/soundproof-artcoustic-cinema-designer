import { SCREEN_BUFFER_M, WALL_BUFFER_M, yHalfExtentM } from '@/components/room/rv/utils/rvGeometry';

/** Fit at the existing lateral position, aimed at the RSP from the final centre.
 * The wall and screen bounds come from the same projected cabinet as the live
 * clearance check. A real shortfall is returned, not resolved by moving the screen.
 */
export function fitFrontCabinetToScreen({ position, keepDepth, rsp, angled, depthM, widthM, screenPlaneM }) {
  const project = y => yHalfExtentM(depthM, widthM,
    angled ? Math.atan2(rsp.x - position.x, rsp.y - y) * 180 / Math.PI : 0);
  const originalY = position.y;
  let y = originalY;
  for (let i = 0; i < 16; i++) {
    const half = project(y);
    const wallY = WALL_BUFFER_M + half;
    const screenY = screenPlaneM - SCREEN_BUFFER_M - half;
    const next = keepDepth ? Math.max(wallY, Math.min(originalY, screenY)) : wallY;
    if (Math.abs(next - y) < 1e-9) { y = next; break; }
    y = next;
  }
  const half = project(y);
  return { y, half, shortfallM: y + half + SCREEN_BUFFER_M - screenPlaneM };
}

export function raiseScreenForFrontStage(setScreen, screen, { req, mountMode }) {
  const field = mountMode === 'floating' ? 'floatDepthM' : 'speakerClearanceM';
  if ((Number(screen?.[field]) || 0) < req) setScreen?.(prev => ({ ...prev, [field]: req }));
}