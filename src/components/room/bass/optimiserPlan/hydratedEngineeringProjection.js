// hydratedEngineeringProjection.js
// ---------------------------------------------------------------------------
// One authoritative engineering identity for the ADI plan-save gates.
//
// The hydration binding (stamped from the stored design at cold reopen) and
// the live identity (read from the hydrated appState at retry) must compare
// the SAME projection. Both sides go through this function. It normalizes the
// verified defaults hydration stamps on the serialized payload for engineering
// keys, so a missing/null field on either side normalizes to the same default
// and the two identities match when the design is unchanged. Actual designer
// values are never overridden. A genuine engineering-input change (both sides
// carry a real, different value) still produces a different identity and the
// gate fails closed — that is the intended behaviour and it is preserved.
//
// This is presentation-only bookkeeping for the identity comparison. No
// calculation, no save, no mutation of stored data.
// ---------------------------------------------------------------------------

import {
  engineeringIdentity,
  ENGINEERING_DESIGN_KEYS,
  ENGINEERING_SHARED_KEYS,
} from "./planDesignCompatibility.js";

// Verified defaults hydration/serialization applies for engineering keys. A
// null/undefined/empty value on either side is filled with its default so the
// two projections agree when the only difference is a missing default. Values
// present on both sides (including a designer's actual choice) are untouched.
const VERIFIED_DEFAULTS = {
  // design_state engineering keys
  room_orientation: "length_front",
  aspect_ratio: "16:9",
  screen_height_from_floor: 0.5,
  screen_mount_mode: "floating",
  float_depth_m: 0.2,
  speaker_clearance_m: 0.02,
  border_thickness_m: 0.08,
  row_spacing_m: 1.8,
  seating_rows: 1,
  seats_per_row: 1,
  seat_spacing: 0.6,
  mlp_basis: "middle",
  seating_block_offset: 0,
  dolby_config: "5.1",
  seven_bed_layout_type: "rears",
  lcr_aim_mode: "angled",
  enable_front_wides: false,
  extra_surround_count: 0,
  use_front_global: true,
  use_mid_global: true,
  use_rear_global: true,
  rsp_mode: "auto_from_screen",
  viewing_priority: "balanced",
  acoustic_treatment_enabled: false,
  selected_abfuser_qty: 0,
  aim_front_wides_at_mlp: false,
  aim_side_surrounds_at_mlp: false,
  aim_rear_surrounds_at_mlp: false,
  // shared engineering keys
  screen_wall: "front",
};

const isMissing = (value) => value === null || value === undefined || value === "";

/**
 * Canonical engineering identity of a design_state plus its shared room fields,
 * with verified defaults normalized so the hydration binding and the live
 * identity compare the same projection. Returns null when either input is
 * absent (fail closed — the caller treats a null identity as unverifiable).
 */
export function hydratedEngineeringProjection(designState, shared) {
  if (!designState || typeof designState !== "object" || !shared || typeof shared !== "object") {
    return null;
  }
  const normalize = (source, keys) => {
    const out = { ...source };
    for (const key of keys) {
      if (isMissing(out[key]) && key in VERIFIED_DEFAULTS) {
        out[key] = VERIFIED_DEFAULTS[key];
      }
    }
    return out;
  };
  const normalizedDesign = normalize(designState, ENGINEERING_DESIGN_KEYS);
  if (normalizedDesign.spl_config && typeof normalizedDesign.spl_config === "object") {
    // The receipt changes from verifying to verified after the settings have
    // been calculated. It is evidence about the tuning, not a tuning input.
    const { bassAdiReceipt: _receipt, ...engineeringSpl } = normalizedDesign.spl_config;
    normalizedDesign.spl_config = engineeringSpl;
  }
  return engineeringIdentity(
    normalizedDesign,
    normalize(shared, ENGINEERING_SHARED_KEYS),
  );
}