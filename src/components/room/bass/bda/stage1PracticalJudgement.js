// stage1PracticalJudgement.js
// ---------------------------------------------------------------------------
// ADI practical placement judgement (adi-practical-2): compares two arrangements'
// PRACTICAL evidence (stage1PracticalEvidence) as a non-compensatory hierarchy.
// It decides nothing alone: stage1SimplerLayoutPreference applies it beside the
// existing acoustic measures, and it never changes a tier, rank, qualification
// verdict, threshold or RP22 grade. A failing result is never made to pass.
//
// Every occupied seat is read, Primary and Secondary, and both shared and
// seat-dependent problems count. The hierarchy, in order, never traded against
// each other:
//   1. Primary protection      (stage1SimplerLayoutPreference, unchanged)
//   2. Low-frequency FOUNDATION  the depth of the depression shared by the occupied
//                              seating below the crossover floor: the part of the
//                              response that placement alone determines.
//   3. Shared UPPER-BASS depression  in the potential crossover integration region.
//                              Never dismissed, but below the foundation because
//                              phase, delay and crossover are known commissioning
//                              levers there (recoverability is NOT assumed).
//   4. LF seating CONSISTENCY  the seat-to-seat spread below 80 Hz. Recognised on
//                              its own, with no cancellation needed.
//   5. SEAT-DEPENDENT problems  the worst individual seat's depression in each
//                              region, for the Primary and the Secondary seats
//                              separately, so a problem that affects only some
//                              seats (for example the outside rear seats) is never
//                              averaged away.
// Opposing shared peaks and narrow cancellations are recorded as evidence only.
//
// "Materially" means the same provisional Artcoustic difference the existing
// preference already treats as real between arrangements (passed in, never a
// new threshold).
// ---------------------------------------------------------------------------

const REGIONS = ["foundation", "upperBass"];
const GROUPS = ["primary", "secondary"];

/** Compare two depression records (depth in dB below the surround). Positive delta: the candidate is shallower (better). */
function depthSide(a, b, materialDb) {
  const A = a?.depthDb ?? 0;
  const B = b?.depthDb ?? 0;
  const deltaDb = A - B;
  const hz = (B > A ? b : a)?.hz ?? null;
  if (deltaDb >= materialDb) return { state: "stronger", deltaDb, hz };
  if (deltaDb <= -materialDb) return { state: "weaker", deltaDb, hz };
  return { state: "comparable", deltaDb, hz };
}

/** The deepest depression among a priority group's seats in one region. */
function worstSeat(evidence, group, region) {
  let worst = null;
  for (const s of evidence.seats || []) {
    if (s.priority !== group || !s[region]) continue;
    if (!worst || s[region].depthDb > worst.depthDb) worst = { ...s[region], seatId: s.seatId };
  }
  return worst;
}

/**
 * LF seating consistency. "stronger" needs the WORST spread to improve materially and the
 * mean spread not to get worse; "weaker" is the reverse. Positive delta: candidate better.
 */
function consistencySide(a, b, materialDb) {
  const A = a?.consistency?.occupied;
  const B = b?.consistency?.occupied;
  if (!A || !B) return { state: "unavailable", deltaDb: null, meanDeltaDb: null, hz: null };
  const deltaDb = A.maxDb - B.maxDb;
  const meanDeltaDb = A.meanDb - B.meanDb;
  const hz = (B.maxDb > A.maxDb ? B : A).maxHz;
  if (deltaDb >= materialDb && meanDeltaDb >= 0) return { state: "stronger", deltaDb, meanDeltaDb, hz };
  if (deltaDb <= -materialDb && meanDeltaDb <= 0) return { state: "weaker", deltaDb, meanDeltaDb, hz };
  return { state: "comparable", deltaDb, meanDeltaDb, hz };
}

/**
 * @param {object|null} preferred  assessPracticalEvidence of the current preference
 * @param {object|null} candidate  assessPracticalEvidence of the more complex arrangement
 * @param {number} materialDb      the existing meaningful-improvement difference
 * @returns {null | {
 *   foundation, upperBass, consistency,
 *   seats: { primary: { foundation, upperBass }, secondary: { foundation, upperBass } }
 * }} each side is { state: "stronger"|"comparable"|"weaker"|"unavailable", deltaDb, hz }.
 *   null when either arrangement carries no practical evidence: it is never estimated.
 */
export function comparePracticalEvidence(preferred, candidate, materialDb) {
  if (!preferred || !candidate) return null;
  const seats = {};
  for (const group of GROUPS) {
    seats[group] = {};
    for (const region of REGIONS) {
      seats[group][region] = depthSide(worstSeat(preferred, group, region), worstSeat(candidate, group, region), materialDb);
    }
  }
  return {
    foundation: depthSide(preferred.foundationShared, candidate.foundationShared, materialDb),
    upperBass: depthSide(preferred.upperBassShared, candidate.upperBassShared, materialDb),
    consistency: consistencySide(preferred, candidate, materialDb),
    seats,
  };
}

const REGION_LABEL = { foundation: "low-frequency foundation", upperBass: "upper-bass response" };
const GROUP_LABEL = { primary: "Primary", secondary: "Secondary" };

/**
 * What the more complex arrangement does better and worse in practice, relative to the
 * simpler one. Independent of qualification and of which arrangement is preferred: it
 * states strengths and weaknesses, it never recommends.
 * @returns {{ strengths: object[], concerns: object[] } | null}
 */
export function describePracticalDifferences(simpler, complex, materialDb) {
  const c = comparePracticalEvidence(simpler, complex, materialDb);
  if (!c) return null;
  const strengths = [];
  const concerns = [];
  const note = (side, item) => {
    if (side.state === "stronger") strengths.push({ ...item, deltaDb: side.deltaDb, hz: side.hz });
    if (side.state === "weaker") concerns.push({ ...item, deltaDb: Math.abs(side.deltaDb), hz: side.hz });
  };
  note(c.foundation, { id: "foundation", scope: "shared", label: `shared ${REGION_LABEL.foundation}` });
  note(c.upperBass, { id: "upperBass", scope: "shared", label: `shared ${REGION_LABEL.upperBass}` });
  note(c.consistency, { id: "consistency", scope: "seats", label: "seat-to-seat consistency below 80 Hz", meanDeltaDb: c.consistency.meanDeltaDb });
  for (const group of GROUPS) {
    for (const region of REGIONS) {
      note(c.seats[group][region], { id: `${group}.${region}`, scope: group, label: `${GROUP_LABEL[group]} seat ${REGION_LABEL[region]}` });
    }
  }
  // Broad cancellations (existing 10 dB / 10 Hz definition) that only the complex arrangement shows, with their seats.
  const had = (list, f) => list.some((g) => g.region === f.region && Math.abs(g.hz - f.hz) <= Math.max(g.widthHz, f.widthHz) / 2);
  (complex.findings || []).filter((f) => !had(simpler.findings || [], f)).forEach((f) => concerns.push({
    id: `cancellation.${f.region}`, scope: f.scope, label: `broad cancellation affecting ${f.seatIds.length ? f.seatIds.join(", ") : "the seating average"}`,
    deltaDb: f.depthDb, hz: f.hz, seatIds: f.seatIds, priorities: f.priorities,
  }));
  (simpler.findings || []).filter((f) => !had(complex.findings || [], f)).forEach((f) => strengths.push({
    id: `cancellation.${f.region}`, scope: f.scope, label: `removes the broad cancellation affecting ${f.seatIds.length ? f.seatIds.join(", ") : "the seating average"}`,
    deltaDb: f.depthDb, hz: f.hz, seatIds: f.seatIds, priorities: f.priorities,
  }));
  return { strengths, concerns };
}

/** A compact record of one arrangement's practical evidence for the preference record (Engineering Mode). */
export function practicalDigest(quantity, evidence) {
  if (!evidence) return { quantity, available: false };
  const seatWorst = (group, region) => {
    const w = worstSeat(evidence, group, region);
    return w ? { seatId: w.seatId, hz: w.hz, depthDb: w.depthDb } : null;
  };
  return {
    quantity, available: true, version: evidence.version,
    transitionHz: evidence.transitionHz, foundationCeilingHz: evidence.foundationCeilingHz,
    occupiedCount: evidence.occupiedCount,
    consistency: evidence.consistency,
    foundationShared: evidence.foundationShared, upperBassShared: evidence.upperBassShared,
    rsp: evidence.rsp,
    seatWorst: {
      primary: { foundation: seatWorst("primary", "foundation"), upperBass: seatWorst("primary", "upperBass") },
      secondary: { foundation: seatWorst("secondary", "foundation"), upperBass: seatWorst("secondary", "upperBass") },
    },
    cancellations: (evidence.findings || []).map((f) => ({
      region: f.region, scope: f.scope, hz: f.hz, depthDb: f.depthDb, startHz: f.startHz, endHz: f.endHz,
      seatIds: f.seatIds, priorities: f.priorities, crossoverRegion: f.crossoverRegion,
    })),
    sharedPeaks: evidence.sharedPeaks, narrowCount: evidence.narrowCount,
  };
}