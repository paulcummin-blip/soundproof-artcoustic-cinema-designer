// useSubwooferCompatibilityActions.jsx
//
// Stage 2 canonical-first UI action handlers for Front/Rear subwoofer controls.
//
// When valid subwooferInstances exist (status VALID), the legacy Front/Rear CFG
// controls (model, count, bottomHeight, placement preset, orientation) update
// the canonical instances directly via a single commitInstances helper.
//
// commitInstances:
//   1. Calls setSubwooferInstances exactly once with the next instance array
//   2. Derives both front/rear CFG mirrors from the same next array
//   3. Applies optional explicit CFG overrides (orientation/placement)
//   4. Writes both CFG mirrors
//   5. Transitions runtime_migrated -> none on a genuine edit (never persisted)
//
// Stable-ID handlers act on a single instance by exact id, preserving array
// order and untouched instances.
//
// Mixed-model rule:
//   Passive CFG mirroring never alters instance models.
//   An explicit model-change action applies the selected model to ALL ENABLED
//   instances in that legacyGroup. This is the only way instance models change
//   via the Front/Rear controls.

import { useCallback, useMemo, useRef } from "react";
import {
  applyCountChange,
  guideInstalledArrangement,
  applyBottomHeightChange,
  applyPlacementPreset,
  mirrorInstancesToCfg,
  patchInstanceById as patchInstanceByIdUtil,
  updateInstancePositionById as updateInstancePositionByIdUtil,
  moveInstanceGroupById as moveInstanceGroupByIdUtil,
  setInstanceEnabledById as setInstanceEnabledByIdUtil,
  INSTANCE_STATUS,
  MIGRATION_STATE,
} from "@/components/utils/subwooferInstanceCompatibility";
import { canonicalSubwooferOrientations, reconcileSubwooferWallGroups, invalidateGeometryMismatchedReceipt } from "@/components/utils/subwooferInstanceMigration";
import { subwooferModelKey } from "@/components/utils/subwooferDisplayLabel";
import { resolveGroupModelDisplay } from "@/components/utils/subwooferDrawingAuthority";
import { applyGroupModelSelection } from "@/components/utils/subwooferModelSelection";
import { neutraliseSubwooferTuning } from "@/components/utils/subwooferNeutralTuning";
import { resetOptimiserPlanAuthority } from "@/components/room/bass/optimiserPlan/optimiserPlanStore.js";
import { resetAppliedCalibrationAuthority } from "@/components/room/bass/appliedCalibrationAuthority/appliedCalibrationAuthorityStore.js";
import { markAppliedCalibrationUserModified } from "@/components/room/bass/appliedCalibrationAuthority/appliedCalibrationAuthorityStore.js";
import { extractAppliedCalibrationValues, computeAppliedCalibrationBasisFingerprint } from "@/components/room/bass/appliedCalibrationAuthority/appliedCalibrationAuthority.js";

/**
 * @param {Object} appState - From useAppState()
 * @param {Object} frontSubsCfg - Legacy front config
 * @param {Object} rearSubsCfg - Legacy rear config
 * @returns {Object} canonical-first handlers + stable-ID handlers
 */
export function useSubwooferCompatibilityActions(appState, frontSubsCfg, rearSubsCfg, options = {}) {
  const instances = Array.isArray(appState?.subwooferInstances) ? appState.subwooferInstances : [];
  const status = appState?.subwooferInstancesStatus ?? INSTANCE_STATUS.UNINITIALISED;

  // Project/version identity for Applied Calibration Authority stamping.
  // Stored in refs so setInstanceCalibration's useCallback doesn't capture
  // stale values — the refs are updated on every render.
  // Prefer explicit options, fall back to appState/URL for backward compatibility
  // (the RoomDesigner page is too large to modify the call site).
  const projectIdRef = useRef(options?.projectId ?? null);
  if (options?.projectId) {
    projectIdRef.current = options.projectId;
  } else if (typeof window !== "undefined") {
    try {
      const url = new URL(window.location.href);
      const urlId = url.searchParams.get("projectId") || url.searchParams.get("project") || url.searchParams.get("id");
      if (urlId) projectIdRef.current = urlId;
    } catch { /* ignore */ }
  }
  const versionIdRef = useRef(options?.versionId ?? null);
  versionIdRef.current = options?.versionId ?? appState?.activeVersionId ?? versionIdRef.current;
  // A valid empty instance array is authoritative but editable.
  // hasCanonical is driven by status, not array length.
  const hasCanonical = status === INSTANCE_STATUS.VALID;

  // Display-only model value for the Front/Rear model selector.
  //   null        → no enabled instances and no CFG model (show placeholder)
  //   "<key>"     → all enabled instances share one model (canonical lowercase key)
  //   "__mixed__" → enabled instances have different models
  // Values are normalised to the canonical model key so the selector value
  // matches SelectItem keys regardless of the case persisted on instances.
  const frontModelDisplay = useMemo(() => {
    const enabled = instances.filter((i) => i?.legacyGroup === "front" && i.enabled !== false);
    if (enabled.length === 0) return subwooferModelKey(frontSubsCfg?.model) || null;
    return resolveGroupModelDisplay(enabled);
  }, [instances, frontSubsCfg]);

  const rearModelDisplay = useMemo(() => {
    const enabled = instances.filter((i) => i?.legacyGroup === "rear" && i.enabled !== false);
    if (enabled.length === 0) return subwooferModelKey(rearSubsCfg?.model) || null;
    return resolveGroupModelDisplay(enabled);
  }, [instances, rearSubsCfg]);

  // --- Quantity derived from enabled canonical instances ---
  // The UI authority for the Front/Rear count selectors. The CFG mirror
  // (frontSubsCfg.count) is kept for backward compatibility but is NOT the
  // display authority — it can lag one frame behind instance changes.
  const frontCount = useMemo(
    () => instances.filter((i) => i?.legacyGroup === "front" && i.enabled !== false).length,
    [instances]
  );

  const rearCount = useMemo(
    () => instances.filter((i) => i?.legacyGroup === "rear" && i.enabled !== false).length,
    [instances]
  );

  // --- Single canonical-first commit helper ---
  // 1. setSubwooferInstances exactly once
  // 2. derive both CFG mirrors from the same next array
  // 3. apply optional explicit CFG overrides (orientation/placement)
  // 4. write both CFG mirrors
  // 5. transition runtime_migrated -> none (never persisted here)
  const commitInstances = useCallback((nextInstances, cfgOverrides) => {
    nextInstances = reconcileSubwooferWallGroups(
      canonicalSubwooferOrientations(nextInstances, frontSubsCfg, rearSubsCfg), appState?.roomDims);
    const oldReceipt = appState?.splConfig?.bassAdiReceipt;
    const receipt = invalidateGeometryMismatchedReceipt(oldReceipt, nextInstances);
    if (receipt !== oldReceipt) appState?.updateGlobalSpl?.({ bassAdiReceipt: receipt });
    if (typeof appState?.setSubwooferInstances === "function") {
      appState.setSubwooferInstances(nextInstances);
    }
    const mirrored = mirrorInstancesToCfg(nextInstances, frontSubsCfg, rearSubsCfg);
    const nextFrontCfg = cfgOverrides?.front ? { ...mirrored.front, ...cfgOverrides.front } : mirrored.front;
    const nextRearCfg = cfgOverrides?.rear ? { ...mirrored.rear, ...cfgOverrides.rear } : mirrored.rear;
    if (typeof appState?.setFrontSubsCfg === "function") {
      appState.setFrontSubsCfg(nextFrontCfg);
    }
    if (typeof appState?.setRearSubsCfg === "function") {
      appState.setRearSubsCfg(nextRearCfg);
    }
    // A genuine user edit transitions runtime_migrated → none so autosave can fire.
    // "persisted" is only set after a successful save, not on edit.
    if (
      appState?.subwooferInstanceMigrationState === MIGRATION_STATE.RUNTIME_MIGRATED &&
      typeof appState?.setSubwooferInstanceMigrationState === "function"
    ) {
      appState.setSubwooferInstanceMigrationState(MIGRATION_STATE.NONE);
    }
  }, [appState, frontSubsCfg, rearSubsCfg]);

  // --- Arrangement change (quantity / layout) ---
  // A genuinely different arrangement starts every subwoofer neutral
  // (0 dB, 0 ms, 0°, Normal) and drops the old Applied Calibration record, so
  // prior ADI tuning is never carried into the new arrangement. Unchanged
  // arrays (no-op edits) are left untouched.
  const commitArrangementChange = useCallback((next, cfgOverrides) => {
    if (next === instances) return;
    commitInstances(neutraliseSubwooferTuning(next), cfgOverrides);
    if (projectIdRef.current && versionIdRef.current) {
      resetAppliedCalibrationAuthority(projectIdRef.current, versionIdRef.current);
    }
  }, [instances, commitInstances]);

  // --- Group model change: affects ENABLED instances only ---
  // When no enabled instances exist, mirrorInstancesToCfg sets model to null.
  // Preserve the explicitly selected model in CFG so future instance creation
  // uses it. "__mixed__" is never saved as a product model.
  const setFrontSubModel = useCallback((model) => {
    if (!hasCanonical) return;
    const next = applyGroupModelSelection(instances, "front", model, appState?.roomDims, frontSubsCfg?.orientation);
    const enabledFront = next.filter((i) => i?.legacyGroup === "front" && i.enabled !== false);
    const overrides = enabledFront.length === 0 ? { front: { model } } : undefined;
    commitInstances(next, overrides);
  }, [hasCanonical, instances, appState?.roomDims, frontSubsCfg?.orientation, commitInstances]);

  const setRearSubModel = useCallback((model) => {
    if (!hasCanonical) return;
    const next = applyGroupModelSelection(instances, "rear", model, appState?.roomDims, rearSubsCfg?.orientation);
    const enabledRear = next.filter((i) => i?.legacyGroup === "rear" && i.enabled !== false);
    const overrides = enabledRear.length === 0 ? { rear: { model } } : undefined;
    commitInstances(next, overrides);
  }, [hasCanonical, instances, appState?.roomDims, rearSubsCfg?.orientation, commitInstances]);

  // --- Count change ---
  const setFrontSubCount = useCallback((count) => {
    if (!hasCanonical) return;
    const next = applyCountChange(instances, "front", count, frontSubsCfg, appState?.roomDims);
    commitArrangementChange(next);
  }, [hasCanonical, instances, frontSubsCfg, appState?.roomDims, commitArrangementChange]);

  const setRearSubCount = useCallback((count) => {
    if (!hasCanonical) return;
    const next = applyCountChange(instances, "rear", count, rearSubsCfg, appState?.roomDims);
    commitArrangementChange(next);
  }, [hasCanonical, instances, rearSubsCfg, appState?.roomDims, commitArrangementChange]);

  const setGuideArrangement = useCallback((quantity, location) => {
    if (!hasCanonical) return false;
    const next = guideInstalledArrangement(instances, quantity, location, appState?.roomDims, frontSubsCfg, rearSubsCfg);
    if (!next) return false;
    commitArrangementChange(next);
    return true;
  }, [hasCanonical, instances, appState?.roomDims, frontSubsCfg, rearSubsCfg, commitArrangementChange]);

  // --- Bottom height change: affects ENABLED instances only ---
  const setFrontBottomHeight = useCallback((value) => {
    if (!hasCanonical) return;
    const next = applyBottomHeightChange(instances, "front", value);
    commitInstances(next);
  }, [hasCanonical, instances, commitInstances]);

  const setRearBottomHeight = useCallback((value) => {
    if (!hasCanonical) return;
    const next = applyBottomHeightChange(instances, "rear", value);
    commitInstances(next);
  }, [hasCanonical, instances, commitInstances]);

  // --- Placement preset ---
  const applyFrontPlacementPreset = useCallback((mode) => {
    if (!hasCanonical) return;
    const cfgWithMode = { ...frontSubsCfg, placementMode: mode };
    const next = applyPlacementPreset(instances, "front", cfgWithMode, appState?.roomDims);
    // Preserve the new placementMode in the mirrored CFG
    commitArrangementChange(next, { front: { placementMode: mode, isManual: false } });
  }, [hasCanonical, instances, frontSubsCfg, appState?.roomDims, commitArrangementChange]);

  const applyRearPlacementPreset = useCallback((mode) => {
    if (!hasCanonical) return;
    const cfgWithMode = { ...rearSubsCfg, placementMode: mode };
    const next = applyPlacementPreset(instances, "rear", cfgWithMode, appState?.roomDims);
    commitArrangementChange(next, { rear: { placementMode: mode, isManual: false } });
  }, [hasCanonical, instances, rearSubsCfg, appState?.roomDims, commitArrangementChange]);

  // Update canonical cabinet orientation; the compatibility configuration
  // is only the mirror. Preserve positions, bottom heights and product IDs.
  const setFrontOrientation = useCallback((orientation) => {
    if (!hasCanonical || !["horizontal", "vertical"].includes(orientation)) return;
    commitInstances(instances.map(inst => inst.legacyGroup === "front"
      ? { ...inst, orientation, orientationAuthority: "instance" } : inst));
  }, [hasCanonical, instances, commitInstances]);
  const setRearOrientation = useCallback((orientation) => {
    if (!hasCanonical || !["horizontal", "vertical"].includes(orientation)) return;
    commitInstances(instances.map(inst => inst.legacyGroup === "rear"
      ? { ...inst, orientation, orientationAuthority: "instance" } : inst));
  }, [hasCanonical, instances, commitInstances]);

  // --- Stable-ID handlers: act on a single instance by exact id ---
  const patchInstance = useCallback((id, patch) => {
    if (!hasCanonical) return;
    commitInstances(patchInstanceByIdUtil(instances, id, patch));
  }, [hasCanonical, instances, commitInstances]);

  const updateInstancePosition = useCallback((id, position) => {
    if (!hasCanonical) return;
    commitInstances(updateInstancePositionByIdUtil(instances, id, position));
  }, [hasCanonical, instances, commitInstances]);

  const moveInstanceGroup = useCallback((id, newGroup) => {
    if (!hasCanonical) return;
    commitArrangementChange(moveInstanceGroupByIdUtil(instances, id, newGroup));
  }, [hasCanonical, instances, commitArrangementChange]);

  const setInstanceEnabled = useCallback((id, enabled) => {
    if (!hasCanonical) return;
    commitArrangementChange(setInstanceEnabledByIdUtil(instances, id, enabled));
  }, [hasCanonical, instances, commitArrangementChange]);

  const setInstanceCalibration = useCallback((id, calibration) => {
    if (!hasCanonical) return;
    const patch = {};
    if (Number.isFinite(Number(calibration?.gainDb))) patch.gainDb = Number(calibration.gainDb);
    if (Number.isFinite(Number(calibration?.delayMs))) patch.delayMs = Number(calibration.delayMs);
    if (calibration?.polarity === 1 || calibration?.polarity === -1) patch.polarity = calibration.polarity;
    const nextInstances = patchInstanceByIdUtil(instances, id, patch);
    commitInstances(nextInstances);
    // Stamp the Applied Calibration Authority — manual edit.
    // Source becomes Manual; the Recommendation Authority is unchanged.
    // Compute the basis fingerprint from the current design state so the
    // authority has a non-empty basisFingerprint and is persisted by
    // serializeAppliedCalibration. Without this, manual edits are lost on
    // reload (serializeAppliedCalibration rejects empty fingerprints).
    if (projectIdRef.current && versionIdRef.current) {
      try {
        const rspPosition = (Number.isFinite(Number(appState?.mlpX_m)) || Number.isFinite(Number(appState?.mlpY_m)))
          ? {
              x: Number(appState.mlpX_m) || 0,
              y: Number(appState.mlpY_m) || 0,
              z: null,
              designatedRspSeatId: appState?.designatedRspSeatId ?? null,
            }
          : null;
        const basisFp = computeAppliedCalibrationBasisFingerprint({
          subwooferInstances: nextInstances,
          roomDims: appState?.roomDims,
          seatingPositions: appState?.seatingPositions,
          rspPosition,
          selectedSubModel: nextInstances?.find((s) => s?.enabled !== false)?.model || null,
        });
        markAppliedCalibrationUserModified(
          projectIdRef.current,
          versionIdRef.current,
          basisFp,
          extractAppliedCalibrationValues(nextInstances),
        );
      } catch {
        // Non-fatal: authority stamp failure must not block the edit
      }
    }
  }, [hasCanonical, instances, commitInstances]);

  // Reset Subwoofer Tuning: every instance (positions, models, counts and
  // crossover untouched) back to 0 dB / 0 ms / 0° / Normal; clears the Applied
  // Calibration and the ADI tuning recommendation. Does not recalculate — the
  // changed tuning makes the existing bass result out of date.
  const resetSubwooferTuning = useCallback(() => {
    if (!hasCanonical) return;
    commitInstances(neutraliseSubwooferTuning(instances));
    if (projectIdRef.current && versionIdRef.current) {
      resetAppliedCalibrationAuthority(projectIdRef.current, versionIdRef.current);
      resetOptimiserPlanAuthority(projectIdRef.current, versionIdRef.current);
    }
  }, [hasCanonical, instances, commitInstances]);

  return {
    resetSubwooferTuning,
    hasCanonicalInstances: hasCanonical,
    frontModelDisplay,
    rearModelDisplay,
    frontCount,
    rearCount,
    setFrontSubModel,
    setRearSubModel,
    setFrontSubCount,
    setRearSubCount,
    setGuideArrangement,
    setFrontBottomHeight,
    setRearBottomHeight,
    applyFrontPlacementPreset,
    applyRearPlacementPreset,
    setFrontOrientation,
    setRearOrientation,
    commitInstances,
    commitArrangementChange,
    patchInstance,
    updateInstancePosition,
    moveInstanceGroup,
    setInstanceEnabled,
    setInstanceCalibration,
  };
}