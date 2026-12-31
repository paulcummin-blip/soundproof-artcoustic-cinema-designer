// stage1Constants.js
// Stage 1 Subwoofer Placement Optimiser — versions, caps, tolerances.
// Product-independent, P14-independent, EQ-independent geometric search.

// v2: the ranking comparator is now a deterministic transitive banded-key
// sort (no circular preferences, no generation-order dependence). Finalist
// selection can differ from v1, so cached v1 results are rejected once.
// v3: physical-arrangement deduplication collapses finalists that place
// subwoofers at the same cabinet centres regardless of search-family name,
// before the shortlist limit is applied. Finalist selection can differ from
// v2, so cached v2 results are rejected once.
// v5: validated two-resolution screening. 8 PPO discovery followed by 32 PPO
// refinement of a bounded candidate pool, with a frequency-defined null
// detector (fractional-octave smoothing and reference windows, interpolated
// bandwidth crossings). Cached v4 results are rejected once because the
// screening metrics and response evidence are materially different.
// v9: added placement coverage (rear-wall single-source sweep, front/rear asymmetric
// pairs, single-wall four-source rows). Placement caches written under v8 searched the
// narrower candidate set, so a newly requested search no longer restores them. Applied
// designs, saved ADI plans, published engineering and reports do not carry this
// identity and are unaffected.
// v10: Stage 1 offers only layouts SUB3-12 cabinets (600 x 255 mm) can actually be built
// to (inside the room, centred on each source, no overlap), and the absolute RSP transfer
// level (summed output) no longer ranks placements. The candidate set and finalist
// selection differ from v9, so placement caches written under v9 are not restored.
// Applied designs, saved ADI plans, published engineering and reports are unaffected.
// v11: adaptive additional search. When the baseline search's own refined evidence shows
// that worthwhile improvement may remain, a bounded search next to the promising
// arrangements is added. Placement caches written under v10 did not have it, so they are
// not restored for a new search. Applied designs, saved ADI plans, published engineering
// and reports are unaffected.
export const STAGE1_PLACEMENT_ALGORITHM_VERSION = "stage1-placement-v13-lateral-recommendations";
// v3: the three-source family set was added, so a cached Stage 1 result written
// under v2 has no three_sub_result and is not a current family policy.
// v5: four sources must be two front and two rear; old placement recommendations are stale.
export const STAGE1_FAMILY_POLICY_VERSION = "stage1-family-policy-v5-four-split";
export const STAGE1_CACHE_VERSION = 3;

// Frequency domain for positional consistency screening (RP22 §7.1).
// This is NOT the canonical P19/P20 assessment band — Stage 2 owns that.
export const STAGE1_SCREENING_FREQ_MIN_HZ = 20;
export const STAGE1_SCREENING_FREQ_MAX_HZ = 80;
// Discovery resolution (coarse + fine search). Retained from validation.
export const STAGE1_POINTS_PER_OCTAVE = 8;
// Refinement resolution for the bounded finalist pool. The validated approach
// re-evaluates 12–15 candidates per quantity at 32 PPO and uses the refined
// response evidence for both the preview curves and the displayed metrics, so
// the graph and the numbers always describe the same response.
export const STAGE1_REFINEMENT_POINTS_PER_OCTAVE = 32;
// Bounded refinement pool: the top discovery candidates re-evaluated at the
// refinement resolution. Capped at 15 (within the validated 12–15 range).
export const STAGE1_REFINEMENT_POOL_SIZE = 15;
// Side-wall sub-cap inside the refinement pool: guarantees credible front/rear
// candidates are retained independently of side-wall candidates.
export const STAGE1_REFINEMENT_SIDE_WALL_SUB_CAP = 6;
// Added placement coverage (rear-wall singles, front/rear asymmetric pairs and
// single-wall four-source rows) is screened with the existing candidates, but the
// refinement pool the existing search would have refined is ALWAYS kept whole.
// The added candidates may take at most this many EXTRA refinement slots, so a
// broader exploration can add evidence but can never crowd out an arrangement the
// existing search already validated.
export const STAGE1_REFINEMENT_ADDED_SLOTS = 5;

// Source height fallback (acoustic centre Z). Product-independent.
export const STAGE1_FALLBACK_SOURCE_HEIGHT_M = 0.05;

// Auto-start delay after geometry settles (ms).
export const STAGE1_START_DELAY_MS = 600;
export const STAGE1_DEBOUNCE_MS = 250;

// Candidate budgets (normal hard caps).
// Three sources have no canonical RP22 family set, so their budget is the
// tightest of the multi-source budgets (64 normal / 96 fallback): it bounds the
// added wall-position search rather than opening a combinatorial one. The family
// set itself generates ~35 coarse candidates.
export const STAGE1_CANDIDATE_BUDGETS = Object.freeze({
  1: { normal: 96, fallback: 160 },
  2: { normal: 128, fallback: 240, allocation: { C_FRONT_PAIR: 48, RP22_F: 40, RP22_G: 40 } },
  3: { normal: 64, fallback: 96 },
  4: { normal: 192, fallback: 280, allocation: { RP22_C: 72, RP22_E: 60, RP22_D: 60 } },
});

// Finalist count per quantity.
// Bounded concurrency for Stage 1 independent candidate evaluation (coarse +
// fine phases). The phase barrier (coarse completes before fine starts) is
// preserved — only evaluations WITHIN each phase run concurrently.
export const STAGE1_CONCURRENCY = 3;

export const STAGE1_FINALIST_COUNT = Object.freeze({
  1: 5,
  2: 5,
  3: 5,
  4: 5,
});

// Diversity: minimum normalised displacement between finalists of the same family.
export const STAGE1_DIVERSITY_MIN_DISPLACEMENT_NORM = 0.03;

// A-prohibition tolerance (normalised).
export const STAGE1_A_PROHIBITION_TOLERANCE_NORM = 0.05;

// Frequency-defined broad depression / null detector (validated method).
// Smoothing and reference windows are fixed in fractional-octave terms so the
// detector represents the same physical bandwidth at every resolution and
// narrow simulated features can never dominate practical recommendations.
//   smoothingFractionOctave  — half-width of the moving-average smoothing window
//   shoulderFractionOctave   — half-width of the reference shoulder window
//   broadDepthDb             — minimum depth for a broad depression
//   severeDepthDb             — depth at which a broad depression is severe
//   minBandwidthFractionOctave — minimum qualifying bandwidth (interpolated)
export const STAGE1_NULL_RULE = Object.freeze({
  smoothingFractionOctave: 1 / 8,
  shoulderFractionOctave: 1 / 2,
  broadDepthDb: 8,
  severeDepthDb: 10,
  minBandwidthFractionOctave: 1 / 8,
});

// Screening variation tolerance (dB) for lexicographic tie comparison.
export const STAGE1_TIE_TOLERANCE = Object.freeze({
  variationDb: 0.15,
  smoothnessDb: 0.15,
  coherenceDb: 0.15,
});

// Local search parameters.
export const STAGE1_LOCAL_SEARCH = Object.freeze({
  coarseStep: 0.05,
  fineStep: 0.01,
  fineRadius: 0.04,
  coarseRange: { min: 0.15, max: 0.35 },
  sideWallRange: { min: 0.15, max: 0.85 },
  frontWallRange: { min: 0.10, max: 0.90 },
});

// Lexicographic ranking priorities (ordered).
export const STAGE1_RANKING_PRIORITIES = Object.freeze([
  "primarySevereProblemCount",
  "worstPrimarySpatialVariation",
  "primaryResponseSmoothness",
  "primaryRspCoherence",
  "secondarySpatialConsistency",
  "familyPreferenceRank",
]);