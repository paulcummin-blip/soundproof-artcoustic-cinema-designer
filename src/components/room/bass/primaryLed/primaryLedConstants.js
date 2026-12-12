// primaryLedConstants.js
// ---------------------------------------------------------------------------
// Constants of the validated Primary-led occupied-seat placement methodology
// (five-room commissioned benchmark of 11 December 2026).
//
// The ±5 dB all-seat screen is an ARTCOUSTIC provisional design comparison,
// borrowed from the numerical P19 Level 1 tolerance. It is NOT an RP22
// criterion: RP22 defines P19 at the RSP only and P20 has no numerical Level 1
// limit. The 1 dB tie margin is a decision-resolution trial, not an audibility
// claim, and is never a cancellation threshold or a formal grade boundary.
// ---------------------------------------------------------------------------

export const PRIMARY_LED_METHOD_VERSION = "primary-led-occupied-seat-1";

/** Maximum absolute one-third-octave departure from the common house target. */
export const SEAT_SCREEN_LIMIT_DB = 5;

/** Practical tie margin applied separately at each elimination step. */
export const PRACTICAL_TIE_MARGIN_DB = 1;
export const TIE_EPSILON_DB = 1e-9;

/** Equal log-frequency interval count used for the auxiliary RMS and spread. */
export const STATISTICS_GRID_POINTS = 150;

/** Auxiliary RMS / spread use residuals serialised to 0.001 dB. */
export const RESIDUAL_ROUNDING = 1000;

/** Cabinet-volume and obstruction tolerance (metres). */
export const FIT_TOLERANCE_M = 1e-6;

export const RECIPE_NAME = Object.freeze({
  AUTO: "auto",
  SAVED: "saved",
  LEVEL_DELAY: "level-delay",
  ALTERNATE_CROSSOVER: "alternate-crossover",
  REAR_POLARITY: "rear-polarity-reversed",
  REAR_DELAY: "rear-bank-delay",
  FRONT_DELAY: "front-bank-delay",
  REAR_GAIN: "rear-bank-gain-3db",
});

/** Recipes the selector treats as the simplest existing commissioning. */
export const SIMPLE_RECIPE_NAMES = Object.freeze([RECIPE_NAME.AUTO, RECIPE_NAME.SAVED]);

export const OUTCOME = Object.freeze({
  PASSING: "passing",
  LIMITED: "limited",
  UNAVAILABLE: "unavailable",
  INCOMPLETE: "incomplete",
});

/**
 * Lifecycle of the published commissioned verdict. Held here, not in the store,
 * so the pure dealer-authority bridge (commissionedAuthority) can read it
 * without importing the presentation store.
 */
export const PRIMARY_LED_STATUS = Object.freeze({
  IDLE: "idle",
  UNAVAILABLE: "unavailable",
  WAITING: "waiting",
  RUNNING: "running",
  COMPLETE: "complete",
  ERROR: "error",
});

/** What the wider diagnostic did, disclosed with every customer-facing result. */
export const SEARCH_SCOPE = Object.freeze({
  SHORTLIST: "refined-shortlist",
  SHORTLIST_WITH_ALTERNATIVES: "shortlist-with-alternatives",
  WIDER_DIAGNOSTIC: "wider-diagnostic",
});