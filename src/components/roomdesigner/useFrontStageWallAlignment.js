import { useEffect, useRef } from 'react';
import { detectFrontStageMode } from '@/components/roomdesigner/utils/lcrHeightAuthority';
import { getCanonicalRole } from '@/components/utils/surroundRoleMap';
import { getSpeakerModelMeta } from '@/components/models/speakers/registry';
import { mergePreserveOverheads } from '@/components/room/utils/speakerHelpers';
import { yHalfExtentM_physical } from '@/components/room/rv/RenderPrimitives';
import { fitFrontCabinetToScreen, raiseScreenForFrontStage } from '@/components/room/rsp/frontStageScreenFit';

function installedLcr(speaker) {
  return ['FL', 'FC', 'FR'].includes(getCanonicalRole(speaker.role)) &&
    !!speaker.model && !/^(off|none|not selected)$/i.test(String(speaker.model).trim());
}

export default function useFrontStageWallAlignment({ ready, isFrozen, isDraggingRef, speakers, rsp,
  aimMode, screen, setScreen, setSpeakers, dolbyPreset, lcrHeight, fixedPlane }) {
  const pending = useRef(null);
  const constrained = Number.isFinite(fixedPlane);
  const mode = detectFrontStageMode(speakers);
  const conflicts = [];
  let extent = 0;
  const next = !ready || !rsp ? speakers : speakers.map(s => {
    if (!installedLcr(s)) return s;
    const role = getCanonicalRole(s.role), current = s.position;
    const meta = getSpeakerModelMeta(s.model, constrained ? screen?.tvPresetKey || 'vertical' : undefined);
    const depthM = Number(meta?.depthM) || 0.082, widthM = Number(meta?.widthM) || 0.27;
    if (constrained) {
      if (!Number.isFinite(current?.x) || !Number.isFinite(current?.y) || !meta) return s;
      const fit = fitFrontCabinetToScreen({ position: current, keepDepth: s.positionSource === 'user', rsp,
        angled: aimMode === 'angled' && role !== 'FC', depthM, widthM, screenPlaneM: fixedPlane });
      if (fit.shortfallM > 0.0005) conflicts.push(role);
      return Math.abs(fit.y - current.y) > 1e-7 ? { ...s, position: { ...current, y: fit.y } } : s;
    }
    // Explicit front-stage edits retain the original wall alignment and automatic screen clearance.
    const yaw = aimMode === 'angled' && current ? Math.atan2(rsp.x - current.x, rsp.y - current.y) * 180 / Math.PI : 0;
    const half = yHalfExtentM_physical(depthM, widthM, yaw), wallY = 0.01 + half;
    const keep = s.positionSource === 'user' && (current?.y ?? wallY) >= wallY - 0.001;
    extent = Math.max(extent, (keep ? current?.y ?? wallY : wallY) + half);
    const z = mode === 'center_only' && role !== 'FC' ? current?.z : lcrHeight;
    return !keep && (Math.abs((current?.y ?? 0) - wallY) > 0.001 || Math.abs((current?.z ?? z) - z) > 0.001)
      ? { ...s, position: { ...current, y: wallY, ...(z == null ? {} : { z }) } } : s;
  });

  useEffect(() => {
    if (constrained || !ready) pending.current = null;
    if (!ready || isFrozen || !rsp) return;
    const dragging = isDraggingRef.current;
    const requirement = extent > 0 ? { req: Math.round((extent + 0.01) * 1000) / 1000, mountMode: screen?.mountMode || 'baffle' } : null;
    if (dragging) { if (!constrained && requirement) pending.current = requirement; return; }
    if (next.some((s, i) => s !== speakers[i])) setSpeakers(prev => mergePreserveOverheads(prev, next, dolbyPreset));
    if (!constrained) {
      if (pending.current) raiseScreenForFrontStage(setScreen, screen, pending.current);
      pending.current = null;
      if (requirement) raiseScreenForFrontStage(setScreen, screen, requirement);
    }
  });
  return conflicts;
}