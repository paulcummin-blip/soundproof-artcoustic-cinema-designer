// planDesignCompatibility.js
// ---------------------------------------------------------------------------
// Pure decision: may a completed ADI plan be merged into the stored design
// version while the ordinary autosave queue is still dirty?
//
// A dirty queue alone only means "some unsaved edit exists". It is not grounds
// to reject a plan-only write. What matters is engineering identity:
//   1. the live design's engineering inputs are unchanged since the ADI save
//      began (the plan still describes the design on screen), and
//   2. the stored design already carries those same engineering inputs (so the
//      plan is attached to the design it was evaluated against).
// Unrelated unsaved edits (names, pricing, notes, overlays, ...) may differ and
// stay queued for the normal autosave. No calculation happens here.
// ---------------------------------------------------------------------------

// Serialized design_state keys that feed the bass/RP22 engineering result.
export const ENGINEERING_DESIGN_KEYS = [
  "room_orientation", "screen_size", "aspect_ratio", "manual_dimensions", "manual_width_m",
  "manual_height_m", "screen_manual_config", "display_type", "screen_height_from_floor",
  "screen_mount_mode", "float_depth_m", "speaker_clearance_m", "tv_preset_key", "tv_width_mm",
  "border_thickness_m", "seating_positions", "row_spacing_m", "seats_per_row_by_row",
  "seating_rows", "seats_per_row", "seat_spacing", "mlp_basis", "seating_block_offset",
  "row_ear_heights", "dolby_config", "seven_bed_layout_type", "lcr_aim_mode",
  "enable_front_wides", "global_surround_model", "extra_surround_count", "selected_speakers",
  "selected_speakers_by_role", "spl_speaker_nodes", "room_elements", "subwoofers",
  "subwooferInstances", "front_subs_cfg", "rear_subs_cfg", "overhead_global_model",
  "overhead_front_override", "overhead_mid_override", "overhead_rear_override",
  "use_front_global", "use_mid_global", "use_rear_global", "spl_config", "rsp_mode",
  "manual_rsp_y_m", "manual_rsp_x_m", "designated_rsp_seat_id", "viewing_priority",
  "target_spl", "amplifier_power", "acoustic_treatment_enabled", "selected_abfuser_qty",
  "assumed_p15_level", "assumed_p21_level", "p15_construction_level",
  "p21_early_reflection_preset", "aim_front_wides_at_mlp", "aim_side_surrounds_at_mlp",
  "aim_rear_surrounds_at_mlp", "applied_calibration", "applied_seating_provenance",
];
// Physical-room fields that live on the shared Project rather than design_state.
export const ENGINEERING_SHARED_KEYS = ["roomDims", "room_width", "room_length", "room_height", "screen_wall"];

const wire = value => JSON.parse(JSON.stringify(value ?? null));
function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])]));
  }
  return value;
}
const pick = (source, keys) => Object.fromEntries(keys.map(key => [key, source?.[key]]));

/** Canonical engineering identity of a design_state plus its shared room fields. */
export function engineeringIdentity(designState, shared) {
  if (!designState || typeof designState !== "object" || !shared || typeof shared !== "object") return null;
  return JSON.stringify(sorted(wire({
    design: pick(designState, ENGINEERING_DESIGN_KEYS),
    shared: pick(shared, ENGINEERING_SHARED_KEYS),
  })));
}

/** Parse the shared-fields signature the autosave stamps on each acknowledged save. */
export function sharedFromSignature(signature) {
  try {
    const parsed = JSON.parse(signature);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch { return null; }
}

/**
 * @param {string|null} startedWith live identity when the ADI save began
 * @param {string|null} live        live identity now
 * @param {string|null} stored      identity of the freshly read stored version
 */
export function checkPlanDesignCompatibility({ startedWith, live, stored }) {
  if (!startedWith || !live || !stored) {
    return { ok: false, verificationUnavailable: true, reason: "The design identity could not be verified. The ADI result has been retained." };
  }
  if (live !== startedWith) {
    return { ok: false, reason: "The design changed after this ADI result was calculated. The result has been retained and was not attached to the changed design." };
  }
  if (stored !== live) {
    return { ok: false, reason: "The saved design does not yet contain the engineering inputs this ADI result was calculated for. The result has been retained." };
  }
  return { ok: true, reason: null };
}