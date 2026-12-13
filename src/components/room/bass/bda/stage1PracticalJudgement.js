// stage1PracticalJudgement.js
// ---------------------------------------------------------------------------
// ADI practical placement judgement (adi-practical-1): compares two arrangements'
// PRACTICAL evidence (stage1PracticalEvidence) as a non-compensatory hierarchy.
// It decides nothing alone: stage1SimplerLayoutPreference applies it beside the
// existing acoustic measures, and it never changes a tier, rank, qualification
// verdict, threshold or RP22 grade. A failing result is never made to pass.
//
// The hierarchy, in order, never traded against each other:
//   1. Primary protection      (stage1SimplerLayoutPreference, unchanged)
//   2. Low-frequency FOUNDATION  a depression shared across the Primary seating
//                              below the crossover floor. A different foundation
//                              is the strongest practical difference between two
//                              arrangements: it is the part of the response that
//                              placement alone determines.
//   3. Shared UPPER-BASS cancellation  a broad shared cancellation in the potential
//                              crossover integration region. It is never dismissed,
//                              but it ranks below the foundation because phase,
//                              delay and crossover are known commissioning levers
//                              there (recoverability is NOT assumed).
// Seat-dependent problems are already measured by the Primary seat consistency
// measures; opposing requirements, shared peaks and narrow cancellations are
// recorded as evidence and never decide a preference.
//
// "Materially" means the same provisional Artcoustic difference the existing
// preference already treats as real between arrangements (passed in, never a
// new threshold).
// ---------------------------------------------------------------------------

function sideOf(a, b, materialDb) {
  const A = a?.depthDb ?? 0;
  const B = b?.depthDb ?? 0;
  const deltaDb = A - B; // positive: the candidate (b) leaves the shallower shared problem
  const hz = (B > A ? b : a)?.hz ?? null;
  if (deltaDb >= materialDb) return { state: "stronger", deltaDb, hz };
  if (deltaDb <= -materialDb) return { state: "weaker", deltaDb, hz };
  return { state: "comparable", deltaDb, hz };
}

/**
 * @param {object|null} preferred  assessPracticalEvidence of the current preference
 * @param {object|null} candidate  assessPracticalEvidence of the more complex arrangement
 * @param {number} materialDb      the existing meaningful-improvement difference
 * @returns {null | { foundation: {state, deltaDb, hz}, upperBass: {state, deltaDb, hz} }}
 *   null when either arrangement carries no practical evidence: it is never estimated.
 */
export function comparePracticalEvidence(preferred, candidate, materialDb) {
  if (!preferred || !candidate) return null;
  return {
    foundation: sideOf(preferred.foundationShared, candidate.foundationShared, materialDb),
    upperBass: sideOf(preferred.upperBassShared, candidate.upperBassShared, materialDb),
  };
}

/** A compact record of one arrangement's practical evidence for the preference record (Engineering Mode). */
export function practicalDigest(quantity, evidence) {
  if (!evidence) return { quantity, available: false };
  const pick = (f) => ({ hz: f.hz, depthDb: f.depthDb, widthHz: f.widthHz, seatCount: f.seatCount, opposing: f.opposing, crossoverRegion: f.crossoverRegion });
  return {
    quantity, available: true,
    transitionHz: evidence.transitionHz, foundationCeilingHz: evidence.foundationCeilingHz,
    foundationShared: evidence.foundationShared, upperBassShared: evidence.upperBassShared,
    seatDependent: evidence.findings.filter((f) => f.scope === "seat").map(pick),
    opposingCount: evidence.findings.filter((f) => f.opposing).length,
    sharedPeaks: evidence.sharedPeaks, narrowCount: evidence.narrowCount,
  };
}