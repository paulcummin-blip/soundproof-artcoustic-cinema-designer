// Shared project hydration helper — used by both RoomDesigner (via useProjectLoader)
// and RP22Report for direct project loading.
// Extracted from components/hooks/useProjectLoader.js hydrateFromProject(...).
// Do not add logic here; keep it a pure pass-through to existing setters.

import { restoredFrontWides } from '@/components/room/placement/restoredFrontWides';
import { holdsPosition } from '@/components/room/placement/positionProvenance';
import { readPersistedScreenPlaneM } from "@/components/utils/screenPlanePersistence";
import { normaliseCommercialSelections } from "@/components/state/commercialHydrationAuthority";
import { parseProjectJson } from "@/components/roomdesigner/RoomDesignerHelpers";
import { normaliseSeatPriorities } from "@/components/utils/seatScopeAuthority";
import {
  normaliseLegacySubwoofers,
  bassInputAdapter,
  validateInstances,
  canonicalSubwooferOrientations,
  reconcileSubwooferWallGroups,
  invalidateGeometryMismatchedReceipt,
} from "@/components/utils/subwooferInstanceMigration";
import { MIGRATION_STATE, INSTANCE_STATUS, mirrorInstancesToCfg } from "@/components/utils/subwooferInstanceCompatibility";
import { migrateP12Mode } from "@/components/utils/p12ModeAuthority";
import { hydrateProjectMeasurementUnit } from "@/components/state/measurementPreferenceStore";
import { resolveVisibleWidthInches } from "@/components/hooks/useSeatingRebuild";
import { computeEffectiveRsp } from "@/components/room/rsp/computeEffectiveRsp";
import { normaliseP14Level } from "@/components/room/bass/p14TargetSelectionState";
import {
  hydrateAppliedCalibration,
  migrateLegacyAppliedCalibration,
} from "@/components/room/bass/appliedCalibrationAuthority/appliedCalibrationPersistence";
import { hydrateOptimiserPlan } from "@/components/room/bass/optimiserPlan/optimiserPlanPersistence.js";
import { canonicalProductId, canonicaliseRoleModelMap } from "@/components/utils/modelKeyNormaliser";
import { manualSizeFromPersisted } from "@/components/models/screen/manualScreenConfig";
import { resolvePresetBackupGeometry } from "@/components/models/screen/resolveEffectiveScreen";
import { normalizeAssumedLevel } from "@/components/utils/assumedParameterAuthority";
import { resolveDisplayType } from "@/components/models/screen/displayTypeAuthority";
import { resolveRoomDimsIntegrity } from "@/components/utils/roomDimensionsIntegrity";

const parseMaybe = (val, fallback) => {
  if (val == null) return fallback;
  if (Array.isArray(val)) return val;
  if (typeof val === "object") return val;
  if (typeof val === "string" && val.trim()) {
    try { return JSON.parse(val); } catch { /* ignore */ }
  }
  return fallback;
};

/**
 * Hydrates all app state setters from a raw Project entity object.
 * Mirrors the hydrateFromProject logic in useProjectLoader exactly.
 *
 * @param {Object} p  - Raw project entity from the database
 * @param {Object} appState - From useAppState()
 * @param {Object} setters  - Additional setters that may not be on appState
 *   {
 *     setScreen, setDolbyConfig, setDolbyPreset, setSevenBedLayoutType,
 *     setLcrAimMode, setEnableFrontWides,
 *     setOverheadGlobalModel, setOverheadFrontOverride, setOverheadMidOverride, setOverheadRearOverride,
 *     setUseFrontGlobal, setUseMidGlobal, setUseRearGlobal,
 *     setRowSpacingM, setSeatsPerRowByRow,
 *     setOverlays, setSeatingPositions, setRoomElements,
 *     setFrontSubsCfg, setRearSubsCfg,
 *     setSelectedSpeakersByRole, setSpeakerNodes,
 *     setSpeakerSystem,
 *     setFreeMoveLcr, (optional)
 *   }
 */
export function hydrateProjectIntoAppState(p, appState, setters = {}) {
  if (!p) return;

  // Project-level length-unit display preference (presentation only, read-only here).
  if (p?.id) hydrateProjectMeasurementUnit(p.id, p.measurement_unit);

  // HYDRATION PROTECTION: At the start of every project load, clear previous
  // subwoofer state so a previous project never leaks into the next project.
  if (typeof appState?.setSubwooferInstancesStatus === "function") {
    appState.setSubwooferInstancesStatus(INSTANCE_STATUS.UNINITIALISED);
  }
  if (typeof appState?.setSubwooferInstances === "function") {
    appState.setSubwooferInstances([]);
  }
  if (typeof appState?.setSubwoofers === "function") {
    appState.setSubwoofers([]);
  }

  const {
    setScreen,
    setDolbyConfig,
    setDolbyPreset,
    setSevenBedLayoutType,
    setLcrAimMode,
    setEnableFrontWides,
    setOverheadGlobalModel,
    setOverheadFrontOverride,
    setOverheadMidOverride,
    setOverheadRearOverride,
    setUseFrontGlobal,
    setUseMidGlobal,
    setUseRearGlobal,
    setRowSpacingM,
    setSeatsPerRowByRow,
    setSeatingRows,
    setSeatsPerRow,
    setSeatSpacing,
    setMlpBasis,
    setSeatingBlockOffset,
    setRowEarHeights,
    setOverlays,
    setSeatingPositions,
    setRoomElements,
    setFrontSubsCfg,
    setRearSubsCfg,
    setSelectedSpeakersByRole,
    setSpeakerNodes,
    setSpeakerSystem,
    setFreeMoveLcr,
    setGlobalSurroundModel,
    setExtraSurroundCount,
    setRspMode,
    setManualRspY_m,
    setManualRspX_m,
    setDesignatedRspSeatId,
  } = setters;

  // 1) ROOM DIMS
  if (appState?.setRoomDims) {
    let nextWidthM, nextLengthM, nextHeightM;
    if (p.roomDims) {
      try {
        const parsed = JSON.parse(p.roomDims);
        nextWidthM = Number(parsed?.widthM ?? parsed?.width) || Number(p?.room_width) || 4.5;
        nextLengthM = Number(parsed?.lengthM ?? parsed?.length) || Number(p?.room_length) || 6.0;
        nextHeightM = Number(parsed?.heightM ?? parsed?.height) || Number(p?.room_height) || 2.4;
      } catch {
        nextWidthM = Number(p?.room_width) || 4.5;
        nextLengthM = Number(p?.room_length) || 6.0;
        nextHeightM = Number(p?.room_height) || 2.4;
      }
    } else {
      nextWidthM = Number(p?.room_width) || 4.5;
      nextLengthM = Number(p?.room_length) || 6.0;
      nextHeightM = Number(p?.room_height) || 2.4;
    }
    appState.setRoomDims({ widthM: nextWidthM, lengthM: nextLengthM, heightM: nextHeightM });
  }

  // 1b) ROOM DIMS INTEGRITY — track whether valid dimensions were actually
  // loaded from the saved Project record vs. silently substituted defaults.
  // An established project with missing/invalid stored dimensions must not
  // present generic 4.5 × 6.0 × 2.4 m defaults as confirmed saved geometry.
  if (typeof appState?.setRoomDimsIntegrity === "function") {
    appState.setRoomDimsIntegrity(resolveRoomDimsIntegrity(p));
  }

  // 1b) ROOM ORIENTATION — per-version. mergedP carries the version's own
  // orientation (resolved by mergeProjectAndVersion from design_state). The
  // shared Project orientation is legacy and never overwrites this.
  if (typeof appState?.setRoomOrientation === "function") {
    const orientationRaw = p?.room_orientation;
    appState.setRoomOrientation(
      orientationRaw === "width_front" ? "width_front" : "length_front",
    );
  }

  // 2) SCREEN
  const screenSizeInches = Number(p?.screen_size) || 120;
  const aspectRatio = p?.aspect_ratio || "16:9";
  const hasTvPreset = !!p?.tv_preset_key;
  // The manual override is restored from the same single authority the writer
  // saved: its full configuration when present, otherwise the flat manual trio.
  // An enabled override is never dropped, so its toggle, its dropdown, its
  // dimensions and the screen geometry all come back exactly as the designer
  // left them.
  const hydratedManualSize = manualSizeFromPersisted(p);
  // The inactive preset backup restores the PRESET the design states — never the
  // effective width. Saving an effective manual width as `screen_size` and reading
  // it back into this backup is what let an inactive UI field enter the design's
  // engineering identity. With no preset stated, the backup is the canonical unset
  // preset, so a save/load round trip leaves inactive state exactly as it was.
  const presetBackup = resolvePresetBackupGeometry({
    tvPresetKey: p?.tv_preset_key ?? null,
    tvWidthMm: Number(p?.tv_width_mm) || null,
    aspectRatio: p?.aspect_ratio,
  });
  if (typeof setScreen === "function") {
    setScreen((prev) => ({
      ...prev,
      // A previous project must not override the screen being hydrated.
      // Clear transient manual/preset geometry and restore this project alone.
      manualSize: hydratedManualSize,
      presetVisibleWidthInches: hydratedManualSize ? presetBackup.visibleWidthInches : undefined,
      presetAspectRatio: hydratedManualSize ? presetBackup.aspectRatio : undefined,
      presetTvPresetKey: hydratedManualSize ? presetBackup.tvPresetKey : undefined,
      presetTvWidthMm: hydratedManualSize ? presetBackup.tvWidthMm : undefined,
      viewableWidthM: undefined,
      viewableHeightM: undefined,
      screenPlaneY_m: readPersistedScreenPlaneM(p?.screen_front_plane_m) ?? undefined,
      // For TV presets, derive visibleWidthInches from the canonical preset key/mm
      // so live state stays coherent with persisted tv_preset_key/tv_width_mm.
      // For projector/manual projects (no tv_preset_key), restore screen_size directly.
      visibleWidthInches: hasTvPreset
        ? resolveVisibleWidthInches({
            tvPresetKey: p?.tv_preset_key ?? null,
            tvWidthMm: Number(p?.tv_width_mm) || null,
            visibleWidthInches: screenSizeInches,
          })
        : screenSizeInches,
      aspectRatio,
      manualMode: !!p?.manual_dimensions,
      manualWidthM: Number(p?.manual_width_m) || 0,
      manualHeightM: Number(p?.manual_height_m) || 0,
      mountMode: p?.screen_mount_mode || "floating",
      // The version's display identity, from the one display authority, so a
      // surface reading the live screen state can tell a television from a
      // projection screen rather than infer it from a width.
      displayType: resolveDisplayType(p),
      floatDepthM: Number(p?.float_depth_m) || 0.2,
      showScreenPlane: !!p?.show_screen_plane,
      showCavity: !!p?.show_cavity,
      showScreenWall: !!p?.show_screen_wall,
      speakerClearanceM: Number(p?.speaker_clearance_m) || 0.02,
      heightFromFloorM: typeof p?.screen_height_from_floor === "number" ? p.screen_height_from_floor : 0.5,
      tvPresetKey: p?.tv_preset_key ?? null,
      tvWidthMm: Number(p?.tv_width_mm) || null,
      borderThicknessM: Number(p?.border_thickness_m) || 0.08,
    }));
  }

  // 3) LAYOUT / DOLBY
  if (typeof setDolbyConfig === "function") setDolbyConfig(p?.dolby_config || "5.1");
  if (typeof setDolbyPreset === "function") setDolbyPreset(p?.dolby_config || "5.1");
  if (typeof setSevenBedLayoutType === "function") setSevenBedLayoutType(p?.seven_bed_layout_type || "rears");

  const hydratedLcrAimMode = p?.lcr_aim_mode;
  if ((hydratedLcrAimMode === "flat" || hydratedLcrAimMode === "angled") && typeof setLcrAimMode === "function") {
    setLcrAimMode(hydratedLcrAimMode);
  }
  if (typeof setEnableFrontWides === "function") setEnableFrontWides(p?.enable_front_wides ?? false);
  if (typeof setFreeMoveLcr === "function") setFreeMoveLcr(!!p?.free_move_lcr);

  if (typeof setGlobalSurroundModel === "function") {
    setGlobalSurroundModel(p?.global_surround_model || null);
  }

  if (typeof setExtraSurroundCount === "function") {
    const nextExtraCount = Number(p?.extra_surround_count);
    setExtraSurroundCount(Number.isFinite(nextExtraCount) ? nextExtraCount : 0);
  }

  const rowSpacing = Number(p?.row_spacing_m) || 1.8;
  if (typeof setRowSpacingM === "function") setRowSpacingM(rowSpacing);

  const seatsPerRowByRowData = parseMaybe(p?.seats_per_row_by_row, []);
  if (Array.isArray(seatsPerRowByRowData) && typeof setSeatsPerRowByRow === "function") {
    setSeatsPerRowByRow(seatsPerRowByRowData);
  }

  const seatingRows = Number(p?.seating_rows);
  if (Number.isFinite(seatingRows) && typeof setSeatingRows === "function") setSeatingRows(seatingRows);

  const seatsPerRow = Number(p?.seats_per_row);
  if (Number.isFinite(seatsPerRow) && typeof setSeatsPerRow === "function") setSeatsPerRow(seatsPerRow);

  const seatSpacing = Number(p?.seat_spacing);
  if (Number.isFinite(seatSpacing) && typeof setSeatSpacing === "function") setSeatSpacing(seatSpacing);

  if (typeof p?.mlp_basis === "string" && typeof setMlpBasis === "function") setMlpBasis(p.mlp_basis);

  const seatingBlockOffset = Number(p?.seating_block_offset);
  if (Number.isFinite(seatingBlockOffset) && typeof setSeatingBlockOffset === "function") setSeatingBlockOffset(seatingBlockOffset);

  const rowEarHeights = parseMaybe(p?.row_ear_heights, []);
  if (Array.isArray(rowEarHeights) && typeof setRowEarHeights === "function") setRowEarHeights(rowEarHeights);

  // 3b) LINK EAR & PLATFORM HEIGHTS — persisted per-project
  if (typeof appState?.setLinkEarPlatformHeights === "function") {
    appState.setLinkEarPlatformHeights(typeof p?.link_ear_platform_heights === "boolean" ? p.link_ear_platform_heights : true);
  }

  // 4) OVERHEAD CONFIG
  if (typeof setOverheadGlobalModel === "function") setOverheadGlobalModel(p?.overhead_global_model || null);
  if (typeof setOverheadFrontOverride === "function") setOverheadFrontOverride(p?.overhead_front_override || null);
  if (typeof setOverheadMidOverride === "function") setOverheadMidOverride(p?.overhead_mid_override || null);
  if (typeof setOverheadRearOverride === "function") setOverheadRearOverride(p?.overhead_rear_override || null);
  if (typeof setUseFrontGlobal === "function") setUseFrontGlobal(typeof p?.use_front_global === "boolean" ? p.use_front_global : true);
  if (typeof setUseMidGlobal === "function") setUseMidGlobal(typeof p?.use_mid_global === "boolean" ? p.use_mid_global : true);
  if (typeof setUseRearGlobal === "function") setUseRearGlobal(typeof p?.use_rear_global === "boolean" ? p.use_rear_global : true);

  // 5) OVERLAYS
  const defaultOverlays = {
    LCR: false, FRONT_WIDE: false, SIDE_SURROUND: false, REAR_SURROUND: false,
    OVERHEADS_2: false, OVERHEADS_4: false, OVERHEADS_6: false, RP22_ANGLES: false,
    enableDolbyZones: false, ROOM_DIMS: true,
  };
  const overlaysData = parseMaybe(p?.overlays, defaultOverlays);
  const normalisedOverlays = { ...defaultOverlays, ...overlaysData };
  // Stage 1: Normalise overhead toggle fields to strict booleans — legacy object
  // values must not pass through as overlay toggles to RP22ZonesOverlay.
  for (const key of ['OVERHEADS_2', 'OVERHEADS_4', 'OVERHEADS_6']) {
    normalisedOverlays[key] = typeof normalisedOverlays[key] === 'boolean' ? normalisedOverlays[key] : defaultOverlays[key];
  }
  // Room Dimensions overlay defaults to ON for every project open, regardless
  // of any previously saved value. The designer can turn it off for the current
  // session; it returns to ON when the project is reopened. Speaker Positions
  // and all other overlays are unaffected.
  normalisedOverlays.ROOM_DIMS = true;
  if (typeof setOverlays === "function") setOverlays(normalisedOverlays);

  // 6) SEATING — normalise priorities once so no active seat reaches scoped-rating
  //    calculation with undefined/null/empty-string priority.
  const sp = parseMaybe(p?.seating_positions, []);
  if (Array.isArray(sp) && typeof setSeatingPositions === "function") setSeatingPositions(normaliseSeatPriorities(sp));

  // 7) ROOM ELEMENTS
  const re = parseMaybe(p?.room_elements, []);
  if (typeof setRoomElements === "function") setRoomElements(Array.isArray(re) ? re : []);

  let hydratedSubwooferInstances = null;
  // 8) SUB CONFIG
  if (typeof setFrontSubsCfg === "function" && typeof setRearSubsCfg === "function") {
    const defaultInactive = { model: null, count: 0, positions: [], tuning: [] };
    const frontCfgRaw = parseProjectJson((p?.front_subs_cfg ?? p?.frontSubsCfg), null);
    const rearCfgRaw = parseProjectJson((p?.rear_subs_cfg ?? p?.rearSubsCfg), null);
    const loadedSubs = parseProjectJson(p?.subwoofers, []);
    const subsList = Array.isArray(loadedSubs) ? loadedSubs : [];
    const frontSubs = subsList.filter(s => (s?.group === "front") || String(s?.role || "").startsWith("SUBF"));
    const rearSubs = subsList.filter(s => (s?.group === "rear") || String(s?.role || "").startsWith("SUBR"));

    const isCfgUsable = (cfg) => {
      if (!cfg || typeof cfg !== "object") return false;
      const hasModel = typeof cfg.model === "string" && cfg.model.trim().length > 0;
      const hasCount = Number.isFinite(Number(cfg.count)) && Number(cfg.count) > 0;
      return hasModel || hasCount;
    };
    const deriveCfgFromSubs = (subs) => {
      if (!subs.length) return null;
      const model = String(subs?.[0]?.model || "SUB2-12").trim() || "SUB2-12";
      const positions = subs
        .map(s => ({ x: Number(s?.position?.x), y: Number(s?.position?.y) }))
        .filter(pos => Number.isFinite(pos.x) && Number.isFinite(pos.y));
      return { model, count: subs.length, positions, tuning: [] };
    };

    const frontCfg = isCfgUsable(frontCfgRaw) ? frontCfgRaw : (deriveCfgFromSubs(frontSubs) || defaultInactive);
    const rearCfg = isCfgUsable(rearCfgRaw) ? rearCfgRaw : (deriveCfgFromSubs(rearSubs) || defaultInactive);
    setFrontSubsCfg(frontCfg);
    setRearSubsCfg(rearCfg);
    // Orientation metadata for bassInputAdapter — must match the settled
    // useSubwooferSync call (appState.frontSubsCfg/rearSubsCfg.orientation) so
    // the first hydration-ready source centre-Z equals the later settled
    // source centre-Z. SUB4-12 horizontal changes cabinet height/centre-Z;
    // omitting orientation here would produce a transient R1 fingerprint.
    const frontOrientation = frontCfg?.orientation ?? null;
    const rearOrientation = rearCfg?.orientation ?? null;

    // Stage 1: Subwoofer instance migration — authority rules A/B/C.
    //
    // A) Valid subwooferInstances exist → instances are canonical.
    //    Analysis uses instances. Save uses instances. CFG cannot overwrite
    //    IDs, models, positions, enabled state, or calibration.
    //
    // B) Instances absent → normalise legacy CFG once into runtime instances.
    //    Do NOT autosave merely because migration occurred. Persist on the
    //    next normal user save.
    //
    // C) Instances present but malformed → report an explicit migration/load
    //    error. Do NOT silently replace from CFG. Do NOT autosave corrupted
    //    or substituted data.
    //
    // D) Both sources exist and disagree → subwooferInstances wins; CFG
    //    remains compatibility data only.
    const roomDimsForNorm = {
      widthM: Number(p?.room_width) || 4.5,
      lengthM: Number(p?.room_length) || 6.0,
      heightM: Number(p?.room_height) || 2.4,
    };

    // Detect field presence directly from the project object BEFORE parsing.
    // parseProjectJson swallows parse errors (returns fallback), so we cannot
    // distinguish "field absent" from "field present but unparseable" after
    // parsing. Malformed-present data must never migrate from CFG.
    const instanceFieldPresent =
      Object.prototype.hasOwnProperty.call(p, "subwooferInstances") &&
      p.subwooferInstances !== undefined &&
      p.subwooferInstances !== null;

    let rawInstances = null;
    let parseFailed = false;
    if (instanceFieldPresent) {
      const raw = p.subwooferInstances;
      if (Array.isArray(raw)) {
        rawInstances = raw;
      } else if (typeof raw === "string") {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            rawInstances = parsed;
          } else {
            parseFailed = true;
          }
        } catch {
          parseFailed = true;
        }
      } else {
        // object, number, boolean, etc. — not a valid instances array
        parseFailed = true;
      }
    }

    // Distinguish: field absent, parse failed, valid empty array, malformed present array
    const instancesAbsent = !instanceFieldPresent;
    const instancesPresent = Array.isArray(rawInstances) && rawInstances.length > 0;
    const instancesEmptyValid = Array.isArray(rawInstances) && rawInstances.length === 0;
    const validation = validateInstances(rawInstances);

    if (parseFailed) {
      // Rule C (parse failure): field present but unparseable or not an array — ERROR.
      // Do NOT substitute CFG, do NOT migrate, do NOT autosave.
      const errMsg = `[subwooferInstanceMigration] Rule C: project "${p?.id || p?.name || "?"}" has subwooferInstances field present but unparseable or not an array. ` +
        `Instances were cleared. CFG was NOT substituted. Bass/RP22 analysis is blocked for this project.`;
      console.error(errMsg);
      if (typeof window !== "undefined") {
        try {
          window.dispatchEvent(new CustomEvent("subwoofer-instance-migration-error", {
            detail: { projectId: p?.id, errors: ["subwooferInstances present but unparseable or not an array"], fatal: true },
          }));
        } catch { /* ignore */ }
      }
      if (typeof appState?.setSubwooferInstances === "function") {
        appState.setSubwooferInstances([]);
      }
      if (typeof appState?.setSubwoofers === "function") {
        appState.setSubwoofers([]);
      }
      if (typeof appState?.setSubwooferInstancesStatus === "function") {
        appState.setSubwooferInstancesStatus(INSTANCE_STATUS.ERROR);
      }
      if (typeof appState?.setSubwooferInstanceMigrationState === "function") {
        appState.setSubwooferInstanceMigrationState(MIGRATION_STATE.NONE);
      }
    } else if (instancesPresent && !validation.valid) {
      // Rule C: malformed instances — clear ALL subwoofer state, block analysis,
      // expose error, do NOT substitute CFG, do NOT autosave.
      const errMsg = `[subwooferInstanceMigration] Rule C: project "${p?.id || p?.name || "?"}" has malformed subwooferInstances. ` +
        `Errors: ${validation.errors.join("; ")}. ` +
        `Instances were cleared. CFG was NOT substituted. Bass/RP22 analysis is blocked for this project.`;
      console.error(errMsg);
      if (typeof window !== "undefined") {
        try {
          window.dispatchEvent(new CustomEvent("subwoofer-instance-migration-error", {
            detail: { projectId: p?.id, errors: validation.errors, fatal: true },
          }));
        } catch { /* ignore */ }
      }
      // Clear subwooferInstances and runtime subwoofers
      if (typeof appState?.setSubwooferInstances === "function") {
        appState.setSubwooferInstances([]);
      }
      if (typeof appState?.setSubwoofers === "function") {
        appState.setSubwoofers([]);
      }
      // Set authority status to ERROR — blocks analysis and autosave
      if (typeof appState?.setSubwooferInstancesStatus === "function") {
        appState.setSubwooferInstancesStatus(INSTANCE_STATUS.ERROR);
      }
      if (typeof appState?.setSubwooferInstanceMigrationState === "function") {
        appState.setSubwooferInstanceMigrationState(MIGRATION_STATE.NONE);
      }
    } else if (instancesPresent && validation.valid) {
      // Legacy display orientation must survive the transition to instance authority.
      const canonical = reconcileSubwooferWallGroups(
        canonicalSubwooferOrientations(rawInstances, frontCfg, rearCfg, true), roomDimsForNorm);
      hydratedSubwooferInstances = canonical;
      const mirrored = mirrorInstancesToCfg(canonical, frontCfg, rearCfg);
      setFrontSubsCfg(mirrored.front);
      setRearSubsCfg(mirrored.rear);
      if (typeof appState?.setSubwooferInstances === "function") {
        appState.setSubwooferInstances(canonical);
      }
      if (typeof appState?.setSubwoofers === "function") {
        appState.setSubwoofers(bassInputAdapter(canonical));
      }
      if (typeof appState?.setSubwooferInstancesStatus === "function") {
        appState.setSubwooferInstancesStatus(INSTANCE_STATUS.VALID);
      }
      // Already persisted — no migration needed
      if (typeof appState?.setSubwooferInstanceMigrationState === "function") {
        appState.setSubwooferInstanceMigrationState(MIGRATION_STATE.PERSISTED);
      }
    } else if (instancesEmptyValid) {
      // Valid empty array — project intentionally has zero subwoofers
      if (typeof appState?.setSubwooferInstances === "function") {
        appState.setSubwooferInstances([]);
      }
      if (typeof appState?.setSubwoofers === "function") {
        appState.setSubwoofers([]);
      }
      if (typeof appState?.setSubwooferInstancesStatus === "function") {
        appState.setSubwooferInstancesStatus(INSTANCE_STATUS.VALID);
      }
      if (typeof appState?.setSubwooferInstanceMigrationState === "function") {
        appState.setSubwooferInstanceMigrationState(MIGRATION_STATE.PERSISTED);
      }
    } else {
      // Rule B: instances absent — normalise from CFG once into runtime instances.
      // Do NOT autosave merely because migration occurred.
      const frontCfgForNorm = isCfgUsable(frontCfgRaw) ? frontCfgRaw : deriveCfgFromSubs(frontSubs);
      const rearCfgForNorm = isCfgUsable(rearCfgRaw) ? rearCfgRaw : deriveCfgFromSubs(rearSubs);
      if (frontCfgForNorm || rearCfgForNorm) {
        const migrated = normaliseLegacySubwoofers(frontCfgForNorm, rearCfgForNorm, roomDimsForNorm, null);
        if (migrated.length > 0) {
          if (typeof appState?.setSubwooferInstances === "function") {
            appState.setSubwooferInstances(migrated);
          }
          if (typeof appState?.setSubwoofers === "function") {
            appState.setSubwoofers(bassInputAdapter(migrated, { frontOrientation, rearOrientation }));
          }
          // Authority status is VALID (instances are now canonical)
          if (typeof appState?.setSubwooferInstancesStatus === "function") {
            appState.setSubwooferInstancesStatus(INSTANCE_STATUS.VALID);
          }
          // Mark as runtime_migrated — autosave must ignore this initial change
          if (typeof appState?.setSubwooferInstanceMigrationState === "function") {
            appState.setSubwooferInstanceMigrationState(MIGRATION_STATE.RUNTIME_MIGRATED);
          }
        } else {
          // Migration produced zero instances — valid empty
          if (typeof appState?.setSubwooferInstances === "function") {
            appState.setSubwooferInstances([]);
          }
          if (typeof appState?.setSubwooferInstancesStatus === "function") {
            appState.setSubwooferInstancesStatus(INSTANCE_STATUS.VALID);
          }
          if (typeof appState?.setSubwooferInstanceMigrationState === "function") {
            appState.setSubwooferInstanceMigrationState(MIGRATION_STATE.NONE);
          }
        }
      } else if (subsList.length && typeof appState?.setSubwoofers === "function") {
        // Fallback: no instances and no usable CFG — use legacy subsList.
        appState.setSubwoofers(subsList);
        if (typeof appState?.setSubwooferInstancesStatus === "function") {
          appState.setSubwooferInstancesStatus(INSTANCE_STATUS.ABSENT_LEGACY);
        }
        if (typeof appState?.setSubwooferInstanceMigrationState === "function") {
          appState.setSubwooferInstanceMigrationState(MIGRATION_STATE.NONE);
        }
      } else {
        // No instances, no CFG, no legacy subs — valid empty
        if (typeof appState?.setSubwooferInstances === "function") {
          appState.setSubwooferInstances([]);
        }
        if (typeof appState?.setSubwooferInstancesStatus === "function") {
          appState.setSubwooferInstancesStatus(INSTANCE_STATUS.VALID);
        }
        if (typeof appState?.setSubwooferInstanceMigrationState === "function") {
          appState.setSubwooferInstanceMigrationState(MIGRATION_STATE.NONE);
        }
      }
    }
  }

  // 9) SPEAKER ROLES + SPL NODES
  if (typeof setSelectedSpeakersByRole === "function") {
    // Legacy migration: product identity is canonical. A stored "_s" id is a
    // role-encoded identity, not a product, so it is normalised to the base
    // product on hydrate while every role key is preserved.
    setSelectedSpeakersByRole(canonicaliseRoleModelMap(parseMaybe(p?.selected_speakers_by_role, {})));
  }

  // Parse spl_speaker_nodes once — used both for setSpeakerNodes and position merge below.
  const speakerNodes = (() => {
    const nodes = parseMaybe(p?.spl_speaker_nodes, []);
    return Array.isArray(nodes) ? nodes : [];
  })();

  if (typeof setSpeakerNodes === "function") {
    setSpeakerNodes(speakerNodes);
  }

  // Build a canonical role → node position map.
  // Handles aliases: FC / C / Centre / Center all resolve to the same key.
  // Used only for the merge lookup — original role values are never mutated.
  const normalizeSpeakerRole = (r) => {
    if (!r) return "";
    const u = String(r).toUpperCase().trim();
    if (u === "C" || u === "CENTRE" || u === "CENTER" || u === "FC") return "FC";
    return u;
  };
  const nodePositionByCanonRole = new Map();
  speakerNodes.forEach(node => {
    const key = normalizeSpeakerRole(node?.role ?? node?.channel);
    if (!key) return;
    const x = Number(node.x), y = Number(node.y), z = Number(node.z);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      nodePositionByCanonRole.set(key, { x, y, z });
    }
  });

  // 10) SPL CONFIG
  if (typeof appState?.setSplConfig === "function") {
    const splCfg = parseMaybe(p?.spl_config, null);
    const defaultSplConfig = {
      lcrW: 100, surroundsW: 100, overheadsW: 100, globalPowerW: 100,
      globalEqHeadroomDb: 0, radiationMode: 'half-space', p13Mode: 'minimum', perRole: {}
    };
    // FIX 1: Preserve null P14 level — Number(null)===0 coerces to a valid
    // level. Apply normaliseP14Level so null stays null through hydration.
    const mergedSplCfg = splCfg || defaultSplConfig;
    appState.setSplConfig({
      ...mergedSplCfg,
      ...(mergedSplCfg.bassAdiReceipt ? { bassAdiReceipt: invalidateGeometryMismatchedReceipt(mergedSplCfg.bassAdiReceipt, hydratedSubwooferInstances) } : {}),
      selectedP14Level: normaliseP14Level(mergedSplCfg?.selectedP14Level),
      // Auto time-alignment: preserve an explicit boolean saved value (including
      // false), default to enabled (true) for legacy designs without the field
      // or with a non-boolean value (null/undefined).
      autoAlignEnabled: typeof mergedSplCfg?.autoAlignEnabled === "boolean"
        ? mergedSplCfg.autoAlignEnabled
        : true,
    });
  }

  // 10b) P12 mode/level (stored inside spl_config on the entity)
  // Legacy vocabulary migration: half-space -> minimum, anechoic -> recommended.
  // Unknown/missing -> minimum. This is the ONLY place radiation vocabulary is
  // translated to p12Mode; after hydration the two authorities are independent.
  if (typeof appState?.setP12Mode === "function") {
    appState.setP12Mode(migrateP12Mode(p?.spl_config?.p12_mode ?? null));
  }
  if (typeof appState?.setP12Level === "function") {
    appState.setP12Level(p?.spl_config?.p12_level ?? null);
  }

  // 10c) screenFrontPlaneM — restore persisted value so signature matches on first autosave tick
  if (typeof appState?.setScreenFrontPlaneM === "function") {
    appState.setScreenFrontPlaneM(readPersistedScreenPlaneM(p?.screen_front_plane_m));
  }

  // 10d) RSP MODE + MANUAL RSP POSITION (x, y)
  if (typeof setRspMode === "function") {
    setRspMode(p?.rsp_mode || "auto_from_screen");
  }
  if (typeof setManualRspY_m === "function") {
    const y = Number(p?.manual_rsp_y_m);
    setManualRspY_m(Number.isFinite(y) ? y : null);
  }
  if (typeof setManualRspX_m === "function") {
    const x = Number(p?.manual_rsp_x_m);
    setManualRspX_m(Number.isFinite(x) ? x : null);
  }
  if (typeof setDesignatedRspSeatId === "function") {
    const seatId = p?.designated_rsp_seat_id;
    setDesignatedRspSeatId(typeof seatId === "string" && seatId.trim() ? seatId : null);
  }

  // 10d2) SYNCHRONOUS RSP DERIVATION — close the cold-hydration first-render gap.
  // computeEffectiveRsp is the SAME pure authority used by useEffectiveRsp in
  // Room Designer. Deriving mlpY_m / mlpX_m here (before hydration is declared
  // ready) guarantees the first hydration-ready render carries the real RSP,
  // so the live calibration fingerprint immediately matches the persisted
  // authority and no transient rsp:null fingerprint can wipe restored results.
  // Row-derived modes have no precomputed Y at hydration → fall through to
  // null (the RoomDesigner effect still owns those — no regression).
  if (typeof appState?.setMlpY_m === "function" || typeof appState?.setMlpX_m === "function") {
    const rspModeHydrated = p?.rsp_mode || "auto_from_screen";
    const manualRspYHydrated = (() => {
      const y = Number(p?.manual_rsp_y_m);
      return Number.isFinite(y) ? y : null;
    })();
    const roomWidthHydrated = (() => {
      const rd = parseMaybe(p?.roomDims, null);
      const w = Number(rd?.widthM ?? rd?.width) || Number(p?.room_width) || 4.5;
      return Number.isFinite(w) ? w : 4.5;
    })();
    const screenFrontPlaneHydrated = (() => {
      return readPersistedScreenPlaneM(p?.screen_front_plane_m);
    })();
    const screenWidthHydratedM = (() => {
      const TV_KEY_TO_INCHES = { tv65: 55.55, tv77: 67.36, tv83: 72.52, tv100: 87.80 };
      if (p?.tv_preset_key && TV_KEY_TO_INCHES[p.tv_preset_key]) {
        return TV_KEY_TO_INCHES[p.tv_preset_key] * 0.0254;
      }
      const vwi = Number(p?.screen_size);
      if (Number.isFinite(vwi) && vwi > 0) return vwi * 0.0254;
      const mw = Number(p?.manual_width_m);
      if (Number.isFinite(mw) && mw > 0) return mw;
      const mh = Number(p?.manual_height_m);
      const ar = Number(p?.aspect_ratio);
      if (Number.isFinite(mh) && mh > 0 && Number.isFinite(ar) && ar > 0) return (mh * ar);
      return 120 * 0.0254;
    })();

    // Resolve the designated RSP seat for seat_bound mode at hydration so the
    // first render carries the exact seat coordinates (P20 = 0 parity on cold open).
    const designatedRspSeatIdHydrated = typeof p?.designated_rsp_seat_id === "string" ? p.designated_rsp_seat_id : null;
    const designatedRspSeatHydrated = (() => {
      if (!designatedRspSeatIdHydrated) return null;
      const spHydrated = parseMaybe(p?.seating_positions, []);
      const seat = (Array.isArray(spHydrated) ? spHydrated : []).find((s) => s?.id === designatedRspSeatIdHydrated);
      if (!seat) return null;
      const sx = Number(seat.x);
      const sy = Number(seat.y);
      if (!Number.isFinite(sx) || !Number.isFinite(sy)) return null;
      const sz = Number.isFinite(Number(seat.z)) ? Number(seat.z) : 1.2;
      return { id: seat.id, x: sx, y: sy, z: sz };
    })();

    const rsp = computeEffectiveRsp({
      rspMode: rspModeHydrated,
      manualRspY_m: manualRspYHydrated,
      manualRspX_m: null,
      roomWidthM: roomWidthHydrated,
      screenFrontPlaneM: screenFrontPlaneHydrated,
      screenWidthM: screenWidthHydratedM,
      currentMlpY_m: null,
      rowDerivedRspYByMode: {},
      designatedRspSeat: designatedRspSeatHydrated,
    });

    // Only publish an AUTHORITATIVE RSP derivation — never the "Current RSP"
    // fallback, which carries currentMlpY_m (null at hydration → 0 via
    // Number(null)). Row-derived modes have no precomputed Y at hydration, so
    // they fall through to the fallback and are left for the RoomDesigner
    // effect (no regression). y > 0 mirrors buildAuthoritativeRspPosition's
    // y<=0 rejection, so a degenerate 0 never seeds a synthetic RSP.
    if (Number.isFinite(rsp.effectiveRspY_m) && rsp.effectiveRspY_m > 0 && rsp.rspSourceLabel !== "Current RSP") {
      const roundedY = Math.round(rsp.effectiveRspY_m * 1000) / 1000;
      appState?.setMlpY_m?.(roundedY);
    }
    if (Number.isFinite(rsp.effectiveRspX_m)) {
      const roundedX = Math.round(rsp.effectiveRspX_m * 1000) / 1000;
      appState?.setMlpX_m?.(roundedX);
    }
  }

  // 10e) VIEWING PRIORITY (multi-row viewing intent) — project-scoped
  if (typeof appState?.setViewingPriority === "function") {
    const vp = typeof p?.viewing_priority === "string" && p.viewing_priority
      ? p.viewing_priority
      : "balanced";
    appState.setViewingPriority(vp);
  }

  // 10e2) P15/P21 DESIGN ASSUMPTIONS
  // Restore the designer's selected assumption from the version's design_state.
  // Falls back to L2 when no level has been saved yet.
  const storedP15Level = normalizeAssumedLevel(p?.assumedP15Level ?? p?.assumed_p15_level) || "L2";
  const storedP21Level = normalizeAssumedLevel(p?.assumedP21Level ?? p?.assumed_p21_level) || "L2";
  appState?.setAssumedP15LevelSafe?.(storedP15Level);
  appState?.setAssumedP21LevelSafe?.(storedP21Level);

  // 10c) COMMERCIAL SELECTIONS (manual extras + price-display basis)
  // Hydrated from the loaded version before anything can render a default, so a
  // populated selection is never replaced by an empty one. Both hydration and
  // the autosave baseline read these fields through the same normaliser.
  const commercialSelections = normaliseCommercialSelections(p);
  if (typeof appState?.setManualExtras === "function") {
    appState.setManualExtras(commercialSelections.manualExtras);
  }
  if (typeof appState?.setPriceMode === "function") {
    appState.setPriceMode(commercialSelections.priceMode);
  }
  if (typeof appState?.setShowPrices === "function") {
    appState.setShowPrices(commercialSelections.showPrices);
  }
  if (typeof appState?.setDifficultyMultiplier === "function") {
    appState.setDifficultyMultiplier(commercialSelections.difficultyMultiplier);
  }

  // 10f) ACOUSTIC TREATMENT (Abfuser product selection)
  if (typeof appState?.setAcousticTreatmentEnabled === "function") {
    appState.setAcousticTreatmentEnabled(commercialSelections.acousticTreatment.enabled);
  }

  // 10g) SURROUND / WIDE AIM-AT-MLP TOGGLES — persisted per-version so speaker
  // rotation survives project reload, version creation, and report generation.
  if (typeof appState?.setAimFrontWidesAtMLP === "function") {
    appState.setAimFrontWidesAtMLP(!!p?.aim_front_wides_at_mlp);
  }
  if (typeof appState?.setAimSideSurroundsAtMLP === "function") {
    appState.setAimSideSurroundsAtMLP(!!p?.aim_side_surrounds_at_mlp);
  }
  if (typeof appState?.setAimRearSurroundsAtMLP === "function") {
    appState.setAimRearSurroundsAtMLP(!!p?.aim_rear_surrounds_at_mlp);
  }
  // Migration: a legacy automatic quantity is retained as legacyAutoQuantity and
  // is NOT restored as the included quantity. Only an explicit designer value is
  // restored as the selection.
  const abfuserQuantity = commercialSelections.acousticTreatment;
  if (typeof appState?.setSelectedAbfuserQty === "function") {
    appState.setSelectedAbfuserQty(abfuserQuantity.selectedQuantity);
  }
  if (typeof appState?.setAbfuserQtySource === "function") {
    appState.setAbfuserQtySource(abfuserQuantity.quantitySource);
  }
  if (typeof appState?.setLegacyAbfuserAutoQty === "function") {
    appState.setLegacyAbfuserAutoQty(abfuserQuantity.legacyAutoQuantity);
  }

  // 11) PLACED SPEAKERS
  const loadedSpeakers = (() => {
    const v1 = parseMaybe(p?.selected_speakers, null);
    if (Array.isArray(v1)) return v1;
    const legacy = parseMaybe(p?.placedSpeakers, null);
    if (Array.isArray(legacy)) return legacy;
    return null;
  })();

  if (typeof setSpeakerSystem === "function") {
    // Merge spl_speaker_nodes positions into placedSpeakers.
    // spl_speaker_nodes is the position authority — it contains the live x/y/z
    // set by the Room Designer (e.g. FC z=0.59m). selected_speakers may have
    // stale or missing position.z, causing FrontElevation to fall back to 1.2m.
    //
    // USER-POSITION GUARD: A speaker with positionSource === "user" and valid
    // finite saved x/y is an intentional manual placement. Its selected_speakers
    // position is authoritative and must NOT be overwritten by spl_speaker_nodes
    // (which may still hold stale pre-drag coordinates). Only non-user speakers
    // (auto / seeded / legacy / absent positionSource) fall back to the node
    // merge. This preserves id, role, model, position, positionSource,
    // isOnRearWall, and any aiming/rotation metadata on the user speaker.
    const isUserPositioned = (spk) => {
      // A starting position chosen by initial placement is saved with the speaker
      // too, so an older node can never move it on reopening (ADI-POS-01B).
      if (!holdsPosition(spk)) return false;
      const pos = spk.position || {};
      const x = Number(pos.x);
      const y = Number(pos.y);
      return Number.isFinite(x) && Number.isFinite(y);
    };

    const mergedSpeakers = Array.isArray(loadedSpeakers)
      ? loadedSpeakers.map(spk => {
          // User-positioned speakers are authoritative — return untouched.
          if (isUserPositioned(spk)) return spk;
          // Non-user speakers: fall back to spl_speaker_nodes position merge.
          const nodePos = nodePositionByCanonRole.get(normalizeSpeakerRole(spk?.role));
          if (!nodePos) return spk;
          return {
            ...spk,
            position: {
              ...(spk.position || {}),
              x: nodePos.x,
              y: nodePos.y,
              z: nodePos.z,
            },
          };
        })
      : [];

    // Legacy migration: normalise a stored "_s" product id to its base product.
    // Role, id, position, positionSource and aiming metadata are untouched, and
    // the values are acoustically identical, so no acoustic result moves. This
    // is idempotent, so it does not make the project perpetually dirty.
    const canonicalSpeakers = mergedSpeakers.map((spk) => (
      spk && typeof spk === 'object' && spk.model
        ? { ...spk, model: canonicalProductId(spk.model) }
        : spk
    ));

    appState?.setRestoredWides?.(restoredFrontWides(p, canonicalSpeakers));
    console.log('[HYDRATE speakers]', {
      extra_surround_count: p?.extra_surround_count,
      global_surround_model: p?.global_surround_model,
      roles: mergedSpeakers.map(s => `${s?.role} z=${s?.position?.z}`),
    });
    setSpeakerSystem((prev) => ({
      ...(prev || {}),
      placedSpeakers: canonicalSpeakers,
    }));
  }

  // 12) APPLIED CALIBRATION AUTHORITY — hydrate from persisted state
  // The authority store is in-memory; this step reconstructs it from the
  // persisted applied_calibration field in design_state so the designer's
  // accepted calibration survives page refresh, application restart, and
  // project reopen.
  //
  // Legacy migration: if no persisted authority exists but the subwoofer
  // instances have optimiser tuning provenance (tuningSource === "v2-optimised"
  // or appliedV2Provenance), reconstruct an authority with source = Unknown.
  const _hydrateProjectId = p?.id || null;
  const _hydrateVersionId = p?._version_id || p?.active_version_id || null;
  if (_hydrateProjectId && _hydrateVersionId) {
    const persistedCal = p?.applied_calibration ?? null;
    if (persistedCal && persistedCal.basisFingerprint) {
      hydrateAppliedCalibration(_hydrateProjectId, _hydrateVersionId, persistedCal, null);
    } else {
      // Legacy migration — no persisted authority, check instance provenance
      const _instancesForMigration = Array.isArray(appState?.subwooferInstances)
        ? appState.subwooferInstances
        : [];
      if (_instancesForMigration.length > 0) {
        migrateLegacyAppliedCalibration(_hydrateProjectId, _hydrateVersionId, _instancesForMigration, null);
      }
    }
  }

  // 13) ADI OPTIMISATION PLAN — restore the evaluated optimiser result.
  // Read-only: restoring the saved plan never triggers recalculation (rule 1).
  // Staleness is resolved against the current design fingerprint at read time;
  // the saved plan is never rewritten or dropped on load.
  if (_hydrateProjectId && _hydrateVersionId) {
    hydrateOptimiserPlan(_hydrateProjectId, _hydrateVersionId, p?.optimiser_plan ?? null);
  }
}