// subwooferInstanceCompatibility.js — Stage 1 compatibility layer.
//
// When valid subwooferInstances exist (Rule A), Front/Rear control changes
// must update canonical instances directly — NOT rebuild the full array from
// CFG. This module provides pure functions for each compatibility action.
//
// After updating instances, CFG is mirrored for legacy display/export.
//
// Migration state tracks whether runtime instances were created from a legacy
// CFG migration (to prevent autosave on the initial migration change).

import {
  WALL_BUFFER_M,
  generateStableId,
  getCabinetWidthM,
  getCabinetDepthM,
  getCabinetHeightM,
} from "./subwooferInstanceMigration";
import { subwooferCabinetHalfExtents } from "@/components/room/rv/utils/subwooferCabinetFootprint";
import { getSpeakerModelMeta } from "@/components/models/speakers/registry";
import { defaultBottomHeightM } from "@/components/utils/subwooferMounting";

export const MIGRATION_STATE = {
  NONE: "none",
  RUNTIME_MIGRATED: "runtime_migrated",
  PERSISTED: "persisted",
};

// Authority status — distinguishes absent from valid empty from error.
// Do NOT use array length alone to determine authority.
export const INSTANCE_STATUS = {
  UNINITIALISED: "uninitialised",
  ABSENT_LEGACY: "absent_legacy",
  VALID: "valid",
  ERROR: "error",
};

// ---------------------------------------------------------------------------
// Default position helpers
// ---------------------------------------------------------------------------

function getDefaultXs(widthM, qty, placementMode, halfX) {
  if (qty <= 0) return [];
  const minX = WALL_BUFFER_M + halfX;
  const maxX = widthM - WALL_BUFFER_M - halfX;
  if (placementMode === "default" || placementMode === "manual") {
    if (qty === 1) return [widthM * 0.5];
    const margin = widthM * 0.15;
    const span = Math.max(0.01, widthM - margin * 2);
    return Array.from({ length: qty }, (_, i) => margin + span * (i / (qty - 1)));
  }
  if (qty === 1) return [widthM * 0.5];
  if (placementMode === "quarter") return [widthM * 0.25, widthM * 0.75];
  if (placementMode === "third") return [widthM / 3, widthM * 2 / 3];
  if (placementMode === "corners") return [minX, maxX];
  if (placementMode === "midpoint") return [widthM * 0.5];
  if (placementMode === "sixth") return [widthM / 6, (widthM * 5) / 6];
  if (placementMode === "asymmetric") return [widthM * 0.32, widthM * 0.78];
  const margin = widthM * 0.15;
  const span = Math.max(0.01, widthM - margin * 2);
  return Array.from({ length: qty }, (_, i) => margin + span * (i / (qty - 1)));
}

function cabinetFootprint(model, orientation, rotationDeg) {
  return subwooferCabinetHalfExtents(
    getCabinetWidthM(model, orientation), getCabinetDepthM(model), rotationDeg,
  );
}

function clampCentre(value, span, halfExtent) {
  const min = halfExtent + WALL_BUFFER_M;
  const max = span - min;
  return min <= max ? Math.max(min, Math.min(max, value)) : span / 2;
}

function presetPosition(inst, cfg, group, widthM, lengthM, qty, index) {
  const { halfX, halfY } = cabinetFootprint(inst.model, inst.orientation ?? cfg?.orientation, inst.rotationDeg);
  const mode = String(cfg?.placementMode || "default").trim();
  const xs = getDefaultXs(widthM, qty, mode, halfX);
  return {
    x: clampCentre(xs[index] ?? xs[0] ?? widthM / 2, widthM, halfX),
    y: clampCentre(group === "front" ? 0 : lengthM, lengthM, halfY),
  };
}

// ---------------------------------------------------------------------------
// Compatibility actions — each updates instances in-place, preserving order
// ---------------------------------------------------------------------------

/**
 * Update model for instances in a legacy group.
 * The model field changes on every instance in the group (enabled + disabled).
 * ENABLED instances also have their cabinet centre clamped inside the room
 * with the same clearance required by Stage 2 and the optimiser. Wall
 * rotation is preserved, along with IDs, calibration and bottomHeightM.
 */
export function applyModelChange(instances, group, newModel, roomDims, orientation) {
  const model = String(newModel || "").trim();
  if (!model) return instances;
  const W = Number(roomDims?.widthM) || 0;
  const L = Number(roomDims?.lengthM) || 0;
  const hasRoom = W > 0 && L > 0;
  return instances.map((inst) => {
    if (inst?.legacyGroup !== group) return inst;
    if (!hasRoom || inst.enabled === false) return { ...inst, model };
    const { halfX, halfY } = cabinetFootprint(model, inst.orientation ?? orientation, inst.rotationDeg);
    return {
      ...inst,
      model,
      position: {
        ...inst.position,
        x: clampCentre(inst.position?.x, W, halfX),
        y: clampCentre(inst.position?.y, L, halfY),
      },
    };
  });
}

/**
 * Update the ENABLED count of instances in a legacy group.
 * "Quantity" means enabled instances — disabled instances are preserved
 * but not counted.
 *
 * Increase:
 *   1. Re-enable existing disabled group instances first
 *   2. Create new instances only if still required
 *
 * Decrease:
 *   1. Keep the first requested enabled instances
 *   2. Disable only the excess enabled instances
 *   3. Preserve all IDs, models and calibration
 *
 * Count zero disables the group, not destroys its data.
 */
export function applyCountChange(instances, group, newCount, cfg, roomDims) {
  const count = Math.max(0, Math.floor(Number(newCount) || 0));
  const groupInstances = instances.filter((inst) => inst?.legacyGroup === group);
  const enabledGroupInstances = groupInstances.filter((inst) => inst.enabled !== false);
  const currentEnabledCount = enabledGroupInstances.length;

  if (count === currentEnabledCount) return instances;

  if (count < currentEnabledCount) {
    // Keep the first `count` enabled instances; disable the rest.
    // Preserves array order, IDs, models, and calibration.
    let enabledSeen = 0;
    return instances.map((inst) => {
      if (inst?.legacyGroup === group && inst.enabled !== false) {
        enabledSeen++;
        if (enabledSeen > count) {
          return { ...inst, enabled: false };
        }
      }
      return inst;
    });
  }

  // count > currentEnabledCount: need more enabled instances
  const slotsToFill = count - currentEnabledCount;

  // Resolve the current group model — used for both re-enabled and newly
  // created instances so restoration never creates a Mixed active group
  // from stale disabled history.
  // 1. CFG model (explicitly selected or mirrored from a single-model group)
  // 2. First enabled instance's model (for mixed groups — never SUB2-12)
  // 3. SUB2-12 draft (only when truly empty with no model info)
  const cfgModel = String(cfg?.model || "").trim();
  const firstEnabledModel = enabledGroupInstances.length > 0
    ? String(enabledGroupInstances[0].model || "").trim()
    : "";
  const model = cfgModel || firstEnabledModel || "SUB2-12";

  // Step 1: Re-enable existing disabled group instances first.
  // Patch the model to the current group model so restoration cannot
  // create a Mixed active group from stale disabled history.
  let reEnabled = 0;
  const afterReEnable = instances.map((inst) => {
    if (inst?.legacyGroup === group && inst.enabled === false && reEnabled < slotsToFill) {
      reEnabled++;
      return { ...inst, enabled: true, model, orientation: cfg?.orientation ?? inst.orientation ?? "vertical", orientationAuthority: "instance" };
    }
    return inst;
  });

  // Step 2: Create new instances only if still required
  const stillNeeded = slotsToFill - reEnabled;
  if (stillNeeded <= 0) return afterReEnable;
  const widthM = Number(roomDims?.widthM) || 4.5;
  const lengthM = Number(roomDims?.lengthM) || 6.0;
  const bottomHeightM = Number.isFinite(Number(cfg?.bottomHeightM))
    ? Math.max(0, Math.min(2.5, Number(cfg.bottomHeightM)))
    : defaultBottomHeightM(group === "front");

  const existingIds = new Set(afterReEnable.filter((i) => i?.id).map((i) => i.id));
  const newInstances = [];
  for (let i = 0; i < stillNeeded; i++) {
    const totalEnabled = currentEnabledCount + reEnabled + i;
    const rotationDeg = group === "front" ? 0 : 180;
    newInstances.push({
      id: generateStableId(existingIds, group),
      model,
      enabled: true,
      position: presetPosition({ model, rotationDeg }, cfg, group, widthM, lengthM, count, totalEnabled),
      orientation: cfg?.orientation ?? "vertical",
      orientationAuthority: "instance",
      bottomHeightM,
      rotationDeg,
      positionSource: "default",
      legacyGroup: group,
      symmetryLinkId: null,
      gainDb: 0,
      delayMs: 0,
      polarity: 1,
    });
  }

  return [...afterReEnable, ...newInstances];
}

/**
 * Update bottomHeightM for instances in a legacy group.
 */
export function applyBottomHeightChange(instances, group, newBottomHeightM) {
  const h = Number(newBottomHeightM);
  if (!Number.isFinite(h)) return instances;
  const clamped = Math.max(0, Math.min(2.5, h));
  return instances.map((inst) =>
    inst?.legacyGroup === group && inst.enabled !== false ? { ...inst, bottomHeightM: clamped } : inst
  );
}

/**
 * Update enable state for instances in a legacy group.
 */
export function applyEnableChange(instances, group, enabled) {
  return instances.map((inst) =>
    inst?.legacyGroup === group ? { ...inst, enabled: !!enabled } : inst
  );
}

/**
 * Apply a placement preset to instances in a legacy group.
 * Updates coordinates only — IDs, models, enabled, calibration survive.
 */
export function applyPlacementPreset(instances, group, cfg, roomDims) {
  const widthM = Number(roomDims?.widthM) || 4.5;
  const lengthM = Number(roomDims?.lengthM) || 6.0;

  // Count enabled instances in this group
  const enabledGroupInstances = instances.filter(
    (inst) => inst?.legacyGroup === group && inst.enabled !== false
  );
  const qty = enabledGroupInstances.length;

  const leftToRight = [...enabledGroupInstances].sort((a, b) => a.position.x - b.position.x);
  return instances.map((inst) => {
    if (inst?.legacyGroup !== group || inst.enabled === false) return inst;
    const wallInstance = inst.positionSource === "discovery" ? {...inst, rotationDeg:group==="rear"?180:0} : inst;
    const position = presetPosition(wallInstance, cfg, group, widthM, lengthM, qty, leftToRight.indexOf(inst));
    if (qty === 1 && ["corners", "quarter", "third", "midpoint"].includes(cfg?.placementMode)) {
      // A single cabinet uses the same wall fractions as a pair, on its
      // existing side of the room. Centre remains an explicit choice.
      const { halfX } = cabinetFootprint(inst.model, inst.orientation ?? cfg?.orientation, wallInstance.rotationDeg);
      const fraction = { corners: 0, quarter: .25, third: 1/3, midpoint: .5 }[cfg.placementMode];
      const x = widthM * (inst.position.x > widthM / 2 ? 1 - fraction : fraction);
      position.x = clampCentre(x, widthM, halfX);
    }
    return {
      ...inst,
      position: { ...inst.position, ...position },
      positionSource: "default",
      rotationDeg:wallInstance.rotationDeg,
    };
  });
}

// UX-001: the installed Guide uses the same canonical count and placement
// authorities as the manual Subwoofer Selection controls, in one atomic edit.
export function guideInstalledArrangement(instances, quantity, location, roomDims, frontCfg = {}, rearCfg = {}) {
  const active = instances.filter(i => i?.enabled !== false);
  if (![1, 2, 4].includes(quantity) || !['front', 'rear', 'both'].includes(location) ||
      (quantity === 4 && location !== 'both') || (quantity === 1 && location === 'both')) return null;
  if (!active.length || active.some(i => {
    const meta = getSpeakerModelMeta(i.model, i.orientation);
    return meta?.notFound || meta?.category !== 'SUBWOOFERS';
  })) return null;
  const counts = location === 'both' ? {front: quantity / 2, rear: quantity / 2}
    : {front: location === 'front' ? quantity : 0, rear: location === 'rear' ? quantity : 0};
  let next = instances;
  for (const wall of ['front', 'rear']) {
    const group = instances.filter(i => i.legacyGroup === wall);
    const current = group.filter(i => i.enabled !== false);
    const retained = current[0] || group.find(i => i.enabled === false && i.model);
    const exemplar = retained || active[0];
    const meta = getSpeakerModelMeta(exemplar.model, exemplar.orientation);
    if (counts[wall] && (meta?.notFound || meta?.category !== 'SUBWOOFERS')) return null;
    const cfg = { ...(wall === 'front' ? frontCfg : rearCfg),
      model: exemplar.model, orientation: exemplar.orientation,
      bottomHeightM: defaultBottomHeightM(wall === 'front') };
    const preset = installedWallPlacementOptions(instances, wall, roomDims).selected;
    next = applyCountChange(next, wall, counts[wall], cfg, roomDims);
    // Retained cabinets retain their own product, orientation and height; the
    // count helper's group defaults are for newly introduced cabinets only.
    next = next.map(i => {
      const original = group.find(g => g.id === i.id);
      return original && original.enabled === false && i.enabled !== false
        ? { ...i, model: original.model, orientation: original.orientation,
            orientationAuthority: original.orientationAuthority, bottomHeightM: original.bottomHeightM } : i;
    });
    if (counts[wall] > 0 && current.length !== counts[wall]) {
      const mode = preset && (counts[wall] === 1 || preset !== 'midpoint') ? preset : 'quarter';
      next = applyPlacementPreset(next, wall, { placementMode: mode }, roomDims);
    }
  }
  // No specified product is allowed to fall back to reference dimensions.
  const enabled = next.filter(i => i?.enabled !== false);
  if (enabled.length !== quantity || enabled.some(i => {
    const meta = getSpeakerModelMeta(i.model, i.orientation);
    const h = getCabinetHeightM(i.model, i.orientation);
    return meta?.notFound || meta?.category !== 'SUBWOOFERS' || !Number.isFinite(h) ||
      (Number.isFinite(Number(roomDims?.heightM)) && Number(i.bottomHeightM) + h > Number(roomDims.heightM));
  })) return null;
  // The existing installed physical-placement authority checks the resulting
  // cabinet footprints, not reference cabinet dimensions. Reject any invalid
  // arrangement as a whole rather than committing a partial change.
  for (const wall of ['front', 'rear']) {
    if (!counts[wall]) continue;
    const valid = installedWallPlacementOptions(next, wall, roomDims);
    // A same-count wall can be custom. Its existing position was not edited.
    const priorCount = active.filter(i => i.legacyGroup === wall).length;
    if (priorCount !== counts[wall] && !valid.selected) return null;
  }
  return next;
}

// Installed choices use the exact same preset position logic as the commit,
// never the preliminary reference cabinet. Omit physically overlapping choices.
export function installedWallPlacementOptions(instances, group, roomDims) {
  const width = Number(roomDims?.widthM), length = Number(roomDims?.lengthM);
  const enabled = (instances || []).filter(i => i?.enabled !== false);
  const wall = enabled.filter(i => i?.legacyGroup === group);
  if (!(width > 0 && length > 0) || ![1, 2].includes(wall.length)) return { options: [], selected: null };
  if (![1, 2].includes(enabled.length) && !(enabled.length === 4 &&
      enabled.filter(i => i.legacyGroup === "front").length === 2 &&
      enabled.filter(i => i.legacyGroup === "rear").length === 2)) return { options: [], selected: null };
  const knownWall = wall.every(i => {
    const meta = getSpeakerModelMeta(i.model, i.orientation);
    const { halfY } = cabinetFootprint(i.model, i.orientation, i.rotationDeg);
    const r = ((Number(i.rotationDeg) || 0) % 180 + 180) % 180;
    const d = group === "front" ? i.position.y : length - i.position.y;
    return !meta?.notFound && meta.category === "SUBWOOFERS" &&
      Math.min(r, 180-r) <= 1 && d >= 0 && d <= halfY + WALL_BUFFER_M + .02;
  });
  if (!knownWall) return { options: [], selected: null };
  let selected = null;
  const presets = [["corners",wall.length === 1 ? "Corner" : "Corners"],["quarter","¼ width"],["third","⅓ width"]];
  if (wall.length === 1) presets.push(["midpoint","Centre"]);
  const options = presets.filter(([mode]) => {
    const next = applyPlacementPreset(instances, group, { placementMode: mode }, roomDims)
      .filter(i => i.legacyGroup === group && i.enabled !== false)
      .sort((a,b) => a.position.x - b.position.x);
    const footprints = next.map(i => cabinetFootprint(i.model,i.orientation,i.rotationDeg));
    if (next.some((i,n) => {
      const {halfX,halfY} = footprints[n];
      return i.position.x < halfX || i.position.x > width - halfX ||
        i.position.y < halfY || i.position.y > length - halfY;
    })) return false;
    if (next.length === 2 && next[1].position.x - next[0].position.x < footprints[0].halfX + footprints[1].halfX) return false;
    if (next.every(i => {
      const prev = wall.find(p => p.id === i.id);
      return Math.abs(prev.position.x-i.position.x)<.005 && Math.abs(prev.position.y-i.position.y)<.02;
    })) selected = mode;
    return true;
  });
  return { options, selected };
}

// ---------------------------------------------------------------------------
// Stable-ID actions — act on a single instance by exact id
// ---------------------------------------------------------------------------

/**
 * Patch canonical fields on a single instance by exact id.
 * Preserves array order and all untouched instances.
 */
export function patchInstanceById(instances, id, patch) {
  if (!id || !patch || typeof patch !== "object") return instances;
  return instances.map((inst) =>
    inst?.id === id ? { ...inst, ...patch } : inst
  );
}

/**
 * Update position {x, y} on a single instance by exact id.
 */
export function updateInstancePositionById(instances, id, position) {
  if (!id || !position) return instances;
  const x = Number(position?.x);
  const y = Number(position?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return instances;
  return instances.map((inst) =>
    inst?.id === id ? { ...inst, position: { x, y } } : inst
  );
}

/**
 * Move a single instance between front/rear groups by exact id.
 * Preserves id, model, enabled, and calibration. Only changes legacyGroup
 * and group-facing rotationDeg (front=0, rear=180) when the group changes.
 */
export function moveInstanceGroupById(instances, id, newGroup) {
  if (!id || (newGroup !== "front" && newGroup !== "rear")) return instances;
  return instances.map((inst) => {
    if (inst?.id !== id) return inst;
    if (inst.legacyGroup === newGroup) return inst;
    const groupRotation = newGroup === "front" ? 0 : 180;
    return {
      ...inst,
      legacyGroup: newGroup,
      rotationDeg: inst.rotationDeg === groupRotation ? inst.rotationDeg : groupRotation,
    };
  });
}

/**
 * Set enabled state on a single instance by exact id.
 */
export function setInstanceEnabledById(instances, id, enabled) {
  if (!id) return instances;
  return instances.map((inst) =>
    inst?.id === id ? { ...inst, enabled: !!enabled } : inst
  );
}

// ---------------------------------------------------------------------------
// Mirror instances → CFG (one-way, for legacy display/export)
// ---------------------------------------------------------------------------

/**
 * Mirror canonical instances into front/rear CFG objects.
 * Preserves placementMode, isManual, orientation from current CFG.
 * Updates model, count, positions, bottomHeightM from enabled instances.
 */
export function mirrorInstancesToCfg(instances, currentFrontCfg, currentRearCfg) {
  const frontInstances = instances.filter(
    (inst) => inst?.legacyGroup === "front" && inst.enabled !== false
  );
  const rearInstances = instances.filter(
    (inst) => inst?.legacyGroup === "rear" && inst.enabled !== false
  );

  const buildCfg = (groupInstances, currentCfg) => {
    if (!groupInstances.length) {
      return {
        ...(currentCfg || {}),
        model: currentCfg?.model || null,
        count: 0,
        positions: [],
      };
    }
    // Mixed-model rule: if instances in this group have different models,
    // do NOT collapse to the first model. Set model to null (mixed) so the
    // UI can indicate a mixed group. Only a single-model group mirrors its
    // model into CFG. Passive mirroring never alters instance models.
    const models = new Set(groupInstances.map((inst) => String(inst.model || "").trim()));
    const model = models.size === 1 ? [...models][0] : null;
    const positions = groupInstances.map((inst) => ({
      x: Number(inst.position?.x) || 0,
      y: Number(inst.position?.y) || 0,
    }));
    const bottomHeightM = Number(groupInstances[0]?.bottomHeightM);
    const orientations = new Set(groupInstances.map(inst => inst.orientation ?? "vertical"));
    return {
      ...(currentCfg || {}),
      model,
      count: groupInstances.length,
      orientation: orientations.size === 1 ? [...orientations][0] : null,
      positions,
      bottomHeightM: Number.isFinite(bottomHeightM) ? bottomHeightM : (currentCfg?.bottomHeightM ?? 0.05),
    };
  };

  return {
    front: buildCfg(frontInstances, currentFrontCfg),
    rear: buildCfg(rearInstances, currentRearCfg),
  };
}

// ---------------------------------------------------------------------------
// Detect which CFG fields changed between previous and current
// ---------------------------------------------------------------------------

/**
 * Compare two CFG objects and return which fields changed.
 * @returns {{model:boolean, count:boolean, bottomHeightM:boolean, placementMode:boolean}}
 */
export function detectCfgChanges(prevCfg, currentCfg) {
  const p = prevCfg || {};
  const c = currentCfg || {};
  return {
    model: String(c.model || "") !== String(p.model || ""),
    count: Number(c.count) !== Number(p.count),
    bottomHeightM:
      Number(c.bottomHeightM) !== Number(p.bottomHeightM),
    placementMode: String(c.placementMode || "") !== String(p.placementMode || ""),
  };
}