// subwooferModelSelection.js
// ---------------------------------------------------------------------------
// Selecting a model for a Front/Rear subwoofer group.
//
// A Stage 1 arrangement is applied without a product: its instances carry the
// recommended wall positions and no model. When a model is first selected for
// such an instance, its recommended position is resolved to the real cabinet
// with the SAME installation-clearance methodology Stage 1 Apply uses when a
// model already exists (stage1InstalledCentre / cabinet boundary validation).
// The recommended position retained on the instance is the input, so selecting
// a product never invents a cabinet size and never moves the screen.
//
// Instances that already carry a deliberately selected product follow the
// existing model-change behaviour unchanged. If a cabinet cannot be placed at
// its recommended location the existing clamp is kept: no other model is
// substituted and no dimensions are assumed.
// ---------------------------------------------------------------------------

import { applyModelChange } from "@/components/utils/subwooferInstanceCompatibility";
import { resolveStage1InstalledInstances } from "@/components/room/bass/bda/stage1InstalledGeometry.js";

import { fitDiscoveryCentre } from '@/components/room/bass/seatingGuide/discoveryApply';

const hasModel = (instance) => String(instance?.model ?? "").trim().length > 0;

export function applyGroupModelSelection(instances, group, model, roomDims, orientation) {
  const base = applyModelChange(instances, group, model, roomDims, orientation);
  if (base === instances) return base;
  const chosen = String(model || "").trim();
  const unspecified = new Map(
    (Array.isArray(instances) ? instances : [])
      .filter((instance) => instance?.legacyGroup === group && instance.enabled !== false && !hasModel(instance))
      .map((instance) => [instance.id, instance]),
  );
  if (!unspecified.size) return base;
  return base.map((instance) => {
    const original = unspecified.get(instance?.id);
    if (!original) return instance;
    if(['discovery','standard-guide'].includes(original.positionSource)) return fitDiscoveryCentre({...instance,position:original.position,rotationDeg:original.rotationDeg},roomDims);
    try {
      const [resolved] = resolveStage1InstalledInstances(
        [{ ...original, model: chosen, orientation: original.orientation ?? orientation ?? null }],
        roomDims,
      );
      return { ...instance, position: { ...original.position, x: resolved.position.x, y: resolved.position.y } };
    } catch {
      return instance;
    }
  });
}