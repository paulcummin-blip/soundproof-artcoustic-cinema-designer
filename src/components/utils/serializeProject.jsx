// components/utils/serializeProject.js
//
// Single source of truth for how a Room Designer project
// is written into the Project entity.
//
// INPUT: plain JS values from appState + local state
// OUTPUT: flat object that matches entities/Project.json

import { canonicalSubwooferOrientations } from "@/components/utils/subwooferInstanceMigration";
import { mirrorInstancesToCfg } from "@/components/utils/subwooferInstanceCompatibility";
import { readPersistedScreenPlaneM } from "@/components/utils/screenPlanePersistence";
import { migrateP12Mode } from "@/components/utils/p12ModeAuthority";
import { normaliseViewingPriority } from "@/components/utils/viewingPriorityAuthority";
import { resolveRoomDimensionsEdited } from "@/components/utils/roomDimensionsEditedAuthority";
import { canonicalProductId, canonicaliseRoleModelMap } from "@/components/utils/modelKeyNormaliser";
import { manualScreenConfigForPersist } from "@/components/models/screen/manualScreenConfig";
import { resolvePhysicalRoomDims, normaliseOrientation } from "@/components/utils/roomOrientationAuthority";

// Helper: safely parse JSON strings or return native types unchanged
function safeParseJson(value) {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch (e) {
      return null;
    }
  }
  return value;
}

// Helper: ensure array return (backward compatible with stringified arrays)
function asArray(value) {
  const parsed = safeParseJson(value);
  return Array.isArray(parsed) ? parsed : [];
}

// Helper: ensure object return (backward compatible with stringified objects)
function asObject(value) {
  const parsed = safeParseJson(value);
  return (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) ? parsed : {};
}

export function serializeProject(input = {}) {
  const {
    // Meta (RoomDesigner is NOT allowed to rename an existing project)
    name,

    // Geometry / room
    roomDims = { widthM: 4.5, lengthM: 6.0, heightM: 2.4 },

    // Legacy dimensions – kept for backwards compatibility
    dimensions = {},

    // Screen config
    screen = {},

    // Seating & layout
    seatingPositions = [],
    seatsPerRowByRow = [],
    rowSpacingM = 1.8,
    seatingRows = 1,
    seatsPerRow = 1,
    seatSpacing = 0.6,
    mlpBasis = "middle",
    seatingBlockOffset = 0,
    rowEarHeights = [],

    // Speakers / subs / elements
    placedSpeakers = [],
    roomElements = [],
    subwoofers = [],

    // Config + overlays
    dolbyLayout = "5.1",
    overlays = {},
    frozenTabs = {},
    sevenBedLayoutType = "rears",

    // Speaker selection & SPL
    speakerSelections = {},
    selectedSpeakersByRole = {},
    speakerNodes = [],
    splConfig = { globalPowerW: 100, globalEqHeadroomDb: 0, perRole: {} },
    globalSurroundModel = null,
    extraSurroundCount = 0,

    // Front wides / bed layout
    enableFrontWides = false,
    lcrAimMode = "angled",

    // Overheads
    overheadGlobalModel = null,
    overheadFrontOverride = null,
    overheadMidOverride = null,
    overheadRearOverride = null,
    useFrontGlobal = true,
    useMidGlobal = true,
    useRearGlobal = true,

    // Screen plane
    screenFrontPlaneM = null,

    // Subwoofer config (stored as JSON blobs for now)
    frontSubsCfg = null,
    rearSubsCfg = null,

    // Stage 1: Canonical subwoofer instance array (new authority)
    subwooferInstances = null,
  appliedSeatingProvenance = null,

    // P12 result (from app state, written by LCRPanel)
    p12Mode = null,
    p12Level = null,

    // RSP mode + manual RSP Y (from appState)
    rspMode = "auto_from_screen",
    manualRspY_m = null,
    manualRspX_m = null,
    designatedRspSeatId = null,

    // Viewing priority (multi-row viewing intent)
    viewingPriority = "balanced",

    // Commercial selections — the priced state of this design version. Persisted
    // in design_state so report navigation, refresh and reopen cannot silently
    // reset a manual extra or the price-display basis to its default.
    manualExtras = [],
    priceMode = "incVat",
    showPrices = true,
    difficultyMultiplier = 1,

    // Acoustic treatment (Abfuser product selection)
    acousticTreatmentEnabled = false,
    selectedAbfuserQty = 0,
    abfuserQtySource = "none",
    legacyAbfuserAutoQty = 0,

    // P15/P21 assumed design levels — persisted on the Project entity.
    assumedP15Level = null,
    assumedP21Level = null,

    // room_dimensions_edited authority — the existing stored flag.
    // Passed by the save path so serializeProject never resets it to false.
    existingRoomDimensionsEdited = false,

    // Link ear & platform heights toggle — persisted per-project.
    linkEarPlatformHeights = true,

    // Surround / wide aim-at-MLP toggles — persisted per-version so speaker
    // rotation survives project reload, version creation, and report generation.
    aimFrontWidesAtMLP = false,
    aimSideSurroundsAtMLP = false,
    aimRearSurroundsAtMLP = false,

    // Applied Calibration Authority — persisted per-version so the designer's
    // accepted calibration survives page refresh, application restart, and
    // project reopen. Null = no calibration applied.
    appliedCalibration = null,

    // ADI Optimisation Plan — the evaluated optimiser result, persisted
    // per-version so the optimisation plan is restored on reopen without
    // recomputation. Null = no evaluated optimiser result saved.
    optimiserPlan = null,

    // Room orientation — PER-VERSION. Which physical wall pair is the screen
    // wall. "length_front" (default) = screen on a short wall, effective dims =
    // physical dims. "width_front" = screen on a long wall, effective W/L are
    // swapped. The physical room dimensions written to the shared Project are
    // derived from the effective dims + orientation so rotation never changes
    // the physical room shared across versions.
    roomOrientation = "length_front",
  } = input;

  const canonicalSubs = canonicalSubwooferOrientations(subwooferInstances, frontSubsCfg, rearSubsCfg, true);
  const mirroredSubs = Array.isArray(canonicalSubs) ? mirrorInstancesToCfg(canonicalSubs, frontSubsCfg, rearSubsCfg) : null;

  // Effective (view) room dims — what every geometry consumer reads.
  const effectiveWidthM =
    Number(roomDims?.widthM) ||
    Number(dimensions?.width) ||
    0;
  const effectiveLengthM =
    Number(roomDims?.lengthM) ||
    Number(dimensions?.length) ||
    0;
  const effectiveHeightM =
    Number(roomDims?.heightM) ||
    Number(dimensions?.height) ||
    0;

  // Derive the PHYSICAL room dimensions from the effective dims + orientation.
  // The physical room is shared on the Project entity across all versions, so
  // rotation (which only swaps effective W/L) never changes it.
  const orientation = normaliseOrientation(roomOrientation);
  const physicalDims = resolvePhysicalRoomDims(
    { widthM: effectiveWidthM, lengthM: effectiveLengthM, heightM: effectiveHeightM },
    orientation,
  );
  const widthM = physicalDims.widthM;
  const lengthM = physicalDims.lengthM;
  const heightM = physicalDims.heightM;

  // Screen
  const visibleWidthInches = Number(screen?.visibleWidthInches) || 0;
  const aspectRatio = screen?.aspectRatio || "16:9";
  // The manual override is derived from the ONE authority — screen.manualSize —
  // so the saved configuration can never disagree with the controls, the drawing
  // or the geometry. screen_manual_config carries the same configuration
  // including its mode, so an override is restored exactly as it was left.
  const manualConfig = manualScreenConfigForPersist(screen);
  const manualMode = manualConfig.enabled;
  const manualWidthM = manualConfig.widthM;
  const manualHeightM = manualConfig.heightM;
  const screenHeightFromFloorM =
    typeof screen?.heightFromFloorM === "number"
      ? screen.heightFromFloorM
      : 0.5;
  const floatDepthM = Number(screen?.floatDepthM) || 0;
  const speakerClearanceM =
    Number(screen?.speakerClearanceM ?? 0.02) || 0.02;
  const showScreenPlane = !!screen?.showScreenPlane;
  const showCavity = !!screen?.showCavity;
  // Visual-only fabric false wall behind the screen. Not a Project shared field,
  // so it lands in design_state and is therefore saved per design version.
  const showScreenWall = !!screen?.showScreenWall;

  // Helper to JSON-stringify safely
  const j = (value, fallback) => {
    try {
      if (value == null) return fallback ?? null;
      return JSON.stringify(value);
    } catch (e) {
      return fallback ?? null;
    }
  };

  const persistedScreenPlaneM = readPersistedScreenPlaneM(screenFrontPlaneM);

  return {
    // Meta
    name: name || "Untitled Room",

    // Room dims (canonical + legacy)
    room_width: widthM,
    room_length: lengthM,
    room_height: heightM,
    roomDims: j(
      {
        widthM,
        lengthM,
        heightM,
      },
      null
    ),

    // Per-version room orientation (screen wall selection). Lives in design_state
    // because it is a per-version design choice, not a shared physical property.
    room_orientation: orientation,

    // Screen
    screen_size: visibleWidthInches,
    aspect_ratio: aspectRatio,
    manual_dimensions: manualMode,
    manual_width_m: manualWidthM,
    manual_height_m: manualHeightM,
    screen_manual_config: manualConfig,
    // How the display is described to a client: a television or a projection
    // screen. Derived from the same one authority the manual configuration
    // carries, so the saved design, the report and the published evidence all
    // state the same display.
    display_type: manualConfig.displayType,
    screen_height_from_floor: screenHeightFromFloorM,
    screen_mount_mode: screen?.mountMode || "floating",
    float_depth_m: floatDepthM,
    show_screen_plane: showScreenPlane,
    show_cavity: showCavity,
    show_screen_wall: showScreenWall,
    speaker_clearance_m: speakerClearanceM,
    // A missing derived value must not overwrite the existing entity value.
    ...(persistedScreenPlaneM !== null ? { screen_front_plane_m: persistedScreenPlaneM } : {}),
    tv_preset_key: screen?.tvPresetKey ?? null,
    tv_width_mm: Number(screen?.tvWidthMm) || null,
    border_thickness_m: Number(screen?.borderThicknessM) || 0.08,

    // Seating & layout
    seating_positions: asArray(seatingPositions),
    applied_seating_provenance: appliedSeatingProvenance || null,
    row_spacing_m: Number(rowSpacingM) || 1.8,
    seats_per_row_by_row: asArray(seatsPerRowByRow),
    seating_rows: Number(seatingRows) || 1,
    seats_per_row: Number(seatsPerRow) || 1,
    seat_spacing: Number(seatSpacing) || 0.6,
    mlp_basis: typeof mlpBasis === "string" ? mlpBasis : "middle",
    seating_block_offset: Number(seatingBlockOffset) || 0,
    row_ear_heights: asArray(rowEarHeights),

    // Dolby / bed layout
    dolby_config: dolbyLayout || "5.1",
    seven_bed_layout_type: sevenBedLayoutType,
    lcr_aim_mode: lcrAimMode,
    enable_front_wides: !!enableFrontWides,
    global_surround_model: globalSurroundModel,
    extra_surround_count: Number.isFinite(Number(extraSurroundCount)) ? Number(extraSurroundCount) : 0,

    // Speakers & subs
    // Audit: ensure each placed speaker retains id, role, model, position.x/y/z
    selected_speakers: asArray(placedSpeakers).map((spk) => {
      if (!spk || typeof spk !== 'object') return spk;
      const pos = spk.position || {};
      return {
        ...spk,
        id: spk.id ?? spk.role ?? '',
        role: spk.role ?? '',
        // Product identity is the canonical base model. A surround is stored as
        // its base product plus its role — a legacy "_s" product id is never
        // written back into design_state.
        model: canonicalProductId(spk.model ?? ''),
        position: {
          ...pos,
          x: typeof pos.x === 'number' ? pos.x : 0,
          y: typeof pos.y === 'number' ? pos.y : 0,
          z: typeof pos.z === 'number' ? pos.z : 0,
        },
      };
    }),
    selected_speakers_by_role: canonicaliseRoleModelMap(asObject(selectedSpeakersByRole)),
    spl_speaker_nodes: asArray(speakerNodes),
    room_elements: asArray(roomElements),
    subwoofers: asArray(subwoofers),
    // Stage 1: Persist canonical subwoofer instances.
    subwooferInstances: Array.isArray(canonicalSubs) ? canonicalSubs : [],

    // Sub configs must be objects to match Project schema.
    // Normalise shape so all paths (SubwooferSelector, AppStateProvider, DB restore)
    // produce the same JSON signature — prevents autosave being permanently dirty.
    ...(frontSubsCfg && typeof frontSubsCfg === "object" ? {
      front_subs_cfg: {
        model: frontSubsCfg.model || "SUB2-12",
        count: Number(frontSubsCfg.count) || 0,
        positions: Array.isArray(frontSubsCfg.positions) ? frontSubsCfg.positions : [],
        tuning: Array.isArray(frontSubsCfg.tuning) ? frontSubsCfg.tuning : [],
        orientation: mirroredSubs?.front?.orientation ?? frontSubsCfg.orientation ?? "vertical",
        bottomHeightM: Number.isFinite(Number(frontSubsCfg.bottomHeightM))
          ? Number(frontSubsCfg.bottomHeightM)
          : undefined,
      }
    } : {}),
    ...(rearSubsCfg && typeof rearSubsCfg === "object" ? {
      rear_subs_cfg: {
        model: rearSubsCfg.model || "SUB2-12",
        count: Number(rearSubsCfg.count) || 0,
        positions: Array.isArray(rearSubsCfg.positions) ? rearSubsCfg.positions : [],
        tuning: Array.isArray(rearSubsCfg.tuning) ? rearSubsCfg.tuning : [],
        orientation: mirroredSubs?.rear?.orientation ?? rearSubsCfg.orientation ?? "vertical",
        bottomHeightM: Number.isFinite(Number(rearSubsCfg.bottomHeightM))
          ? Number(rearSubsCfg.bottomHeightM)
          : undefined,
      }
    } : {}),

    // Overlays / UI state
    overlays: asObject(overlays),
    frozen_tabs: j(frozenTabs || {}, "{}"),

    // Overheads
    overhead_global_model: overheadGlobalModel,
    overhead_front_override: overheadFrontOverride,
    overhead_mid_override: overheadMidOverride,
    overhead_rear_override: overheadRearOverride,
    use_front_global: !!useFrontGlobal,
    use_mid_global: !!useMidGlobal,
    use_rear_global: !!useRearGlobal,

    // SPL config (merged with current P12 result if available)
    // Defensive normalisation at the serialization boundary: only canonical
    // p12Mode values ("minimum"/"recommended") are ever persisted to p12_mode.
    spl_config: {
      ...asObject(splConfig),
      ...(p12Mode != null ? { p12_mode: migrateP12Mode(p12Mode) } : {}),
      ...(p12Level != null ? { p12_level: p12Level } : {}),
    },

    // RSP mode + manual RSP position (x, y) + designated seat binding
    rsp_mode: typeof rspMode === "string" && rspMode ? rspMode : "auto_from_screen",
    manual_rsp_y_m: Number.isFinite(Number(manualRspY_m)) ? Number(manualRspY_m) : null,
    manual_rsp_x_m: Number.isFinite(Number(manualRspX_m)) ? Number(manualRspX_m) : null,
    designated_rsp_seat_id: typeof designatedRspSeatId === "string" && designatedRspSeatId.trim() ? designatedRspSeatId : null,

    // Viewing priority (multi-row viewing intent) — project-scoped.
    // Normalise at the persistence boundary as a final guard against stale
    // row_N values during the same render in which a row is removed.
    viewing_priority: normaliseViewingPriority(
      viewingPriority,
      Math.max(
        1,
        asArray(seatsPerRowByRow).length,
        Number(seatingRows) || 0,
        ...asArray(seatingPositions).map((seat) => Number(seat?.rowNumber) || 1)
      )
    ),

    // Commercial selections (per-version design_state). Manual extras are stored
    // verbatim — no row is dropped or coalesced here.
    manual_extras: asArray(manualExtras),
    price_mode: priceMode === "exVat" ? "exVat" : "incVat",
    show_prices: showPrices !== false,
    difficulty_multiplier: Number.isFinite(Number(difficultyMultiplier))
      ? Number(difficultyMultiplier)
      : 1,

    // Acoustic treatment (Abfuser product selection).
    // Only the designer's decision is stored as the selected quantity — the ADI
    // recommendation is recalculated from geometry and is never persisted as a
    // selection. legacy_abfuser_auto_qty retains any retired automatic value.
    // Switching treatment OFF excludes it from pricing, the proposal and the
    // equipment quantities — it never discards the recommendation or the
    // designer's own quantity, so switching it back on restores exactly what
    // was chosen. The ON/OFF decision itself is stored as stored.
    acoustic_treatment_enabled: !!acousticTreatmentEnabled,
    selected_abfuser_qty: Math.max(0, Math.floor(Number(selectedAbfuserQty) || 0)),
    abfuser_qty_source: abfuserQtySource || "none",
    legacy_abfuser_auto_qty: Math.max(0, Math.floor(Number(legacyAbfuserAutoQty) || 0)),

    // P15/P21 assumed design levels (null = not yet assumed; effective default is L2)
    assumed_p15_level: assumedP15Level || null,
    assumed_p21_level: assumedP21Level || null,

    // room_dimensions_edited — write-once-true flag.
    // True if already true on the stored project OR current dims differ from
    // the generic 4.5 × 6.0 × 2.4 m hydration defaults. Never reset to false.
    room_dimensions_edited: resolveRoomDimensionsEdited(
      existingRoomDimensionsEdited,
      widthM,
      lengthM,
      heightM
    ),

    // Link ear & platform heights toggle — persisted per-project.
    link_ear_platform_heights: typeof linkEarPlatformHeights === "boolean" ? linkEarPlatformHeights : true,

    // Surround / wide aim-at-MLP toggles — per-version design state.
    aim_front_wides_at_mlp: !!aimFrontWidesAtMLP,
    aim_side_surrounds_at_mlp: !!aimSideSurroundsAtMLP,
    aim_rear_surrounds_at_mlp: !!aimRearSurroundsAtMLP,

    // Applied Calibration Authority — persisted inside design_state (per-version).
    // The authority store is in-memory; this field makes it durable.
    applied_calibration: appliedCalibration || null,
    optimiser_plan: optimiserPlan || null,
  };
}