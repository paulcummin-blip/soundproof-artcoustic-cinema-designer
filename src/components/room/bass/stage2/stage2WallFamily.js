import { FAMILY_IDS } from "../stage1/stage1FamilyRegistry.js";

// Families whose canonical seed places one or more sources on a SIDE wall
// (xNorm ∈ {0,1}, yNorm strictly between 0 and 1) or mixes side-wall sources
// with front/rear-wall sources. These are the only families ever considered as
// exceptional alternatives; every other family is conventional.
const SIDE_OR_MIXED_FAMILY_IDS = new Set([
  FAMILY_IDS.ONE_SIDE_QUARTER,
  FAMILY_IDS.RP22_G,            // left/right wall midpoints
  FAMILY_IDS.RP22_D,            // side-wall quarter positions
  FAMILY_IDS.RP22_B_LAST_RESORT, // four wall midpoints (front + rear + side)
]);

/**
 * Whether a family places subwoofers on a side wall or mixes side-wall with
 * front/rear-wall sources. Conventional front/rear, corner, three-sub and
 * custom-boundary families return false.
 */
export function isSideOrMixedWallFamily(familyId) {
  return SIDE_OR_MIXED_FAMILY_IDS.has(familyId);
}

