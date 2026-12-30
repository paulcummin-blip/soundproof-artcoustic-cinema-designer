import { useState } from 'react';
import { getCanonicalRole } from '@/components/utils/surroundRoleMap';
import { resolveEffectiveViewableDimsM } from '@/components/models/screen/resolveEffectiveScreen';

export const isFrontScreenRole = role => ['FL', 'FC', 'FR'].includes(getCanonicalRole(role));

function installationKey(app, speakers, room) {
  const s = app.screen;
  const image = resolveEffectiveViewableDimsM(s);
  const front = speakers.filter(p => isFrontScreenRole(p.role)).map(p => [getCanonicalRole(p.role), p.model, p.orientation,
    p.positionSource === 'user' ? [p.position?.x, p.position?.z] : null]).sort();
  const subs = (app.subwooferInstances || []).filter(p => p.enabled !== false && p.position?.y < room.length / 2)
    .map(p => [p.id, p.model, p.position?.x, p.position?.y, p.bottomHeightM, p.rotationDeg]).sort();
  // Derived LCR yaw and depth are results of an RSP move, not installation edits.
  return JSON.stringify([room.width, room.length, room.height, image.widthM, image.heightM, s?.tvPresetKey,
    s?.heightFromFloorM, s?.borderThicknessM, s?.mountMode, s?.floatDepthM, s?.speakerClearanceM,
    app.screenPlaneLocked, app.lockedScreenFrontPlaneM, app.lcrAimMode, front, subs]);
}

export default function useRspScreenPlane({ app, speakers, room, scope, ready }) {
  const [previous, setPrevious] = useState(null);
  if (!ready || !app) {
    if (previous) setPrevious(null);
    return null;
  }
  const install = installationKey(app, speakers, room);
  const mode = app.rspMode || 'auto_from_screen';
  const rsp = JSON.stringify([mode, mode === 'manual_position' ? app.manualRspY_m : null,
    mode === 'manual_position' ? app.manualRspX_m : null, mode === 'seat_bound' ? app.designatedRspSeatId : null]);
  const plane = app.screenFrontPlaneM;
  const established = Number.isFinite(plane) && plane >= 0 ? plane : null;
  if (previous?.scope !== scope || previous.install !== install || previous.rsp !== rsp) {
    const sameVersion = previous?.scope === scope;
    const fixed = !sameVersion ? (mode === 'auto_from_screen' ? null : established)
      : previous.install !== install ? null : previous.fixed ?? established;
    // Adjust before children render: neither the visible nor hidden plan may publish
    // a speculative depth in the first render of an independent RSP move.
    setPrevious({ scope, install, rsp, fixed });
    return fixed;
  }
  return previous.fixed;
}