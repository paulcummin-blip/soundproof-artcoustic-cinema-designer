// movementTolerance.js — ADI Stage C practical movement policy (PURE).
//
// Cumulative movement is always measured from the geometry of the LAST COMPLETED
// calculation (the anchor), never from the previous interaction, so many tiny
// nudges cannot walk a design away from the evidence it is being compared to.
//
// The tiers come from test/stage-c-movement-tolerance-benchmark.mjs (production
// engine path, Rooms B and C, 2 and 4 subwoofers, ordinary and null-sensitive
// positions). Measured: at 100 mm P14 moved <= 0.15 dB, P18 did not move and P19
// moved <= 0.2 dB, but P20 / Primary-Secondary seat consistency moved up to 8.2 dB
// (2.8 dB at 50 mm, 1.4 dB at 30 mm, 0.6 dB at 10 mm) at a sensitive position.
// A universal 100 mm tolerance is therefore NOT supported; only P14/P18/P19-level
// evidence tolerates it. See experiments/stage-c-validation.
//
// This module never changes a fingerprint and never makes a result authoritative:
// formal assessment and document issuance keep requiring the exact current
// evidence. A tier only says how much of an earlier result may be reused to avoid
// restarting background work while the designer is still adjusting.

export const MOVEMENT_TIERS = Object.freeze({
  EXACT: "exact",             // same geometry at 1 mm resolution
  APPROXIMATE: "approximate", // all parameters within the measured interactive band
  PARTIAL: "partial",         // P14/P18/P19 evidence reusable; seat consistency is not
  SUPERSEDED: "superseded",   // anything older is obsolete
});

export const MOVEMENT_LIMITS_MM = Object.freeze({
  exactBelow: 0.5,        // below the 1 mm design resolution
  approximateAll: 10,     // worst measured P20 change 0.6 dB
  partialCapacity: 100,   // worst measured P14 0.15 dB, P18 0 Hz, P19 0.2 dB
});

export const REUSE_BY_TIER = Object.freeze({
  [MOVEMENT_TIERS.EXACT]: Object.freeze({ capability: true, extension: true, rspResponse: true, seatConsistency: true, formalEvidence: true }),
  [MOVEMENT_TIERS.APPROXIMATE]: Object.freeze({ capability: true, extension: true, rspResponse: true, seatConsistency: true, formalEvidence: false }),
  [MOVEMENT_TIERS.PARTIAL]: Object.freeze({ capability: true, extension: true, rspResponse: true, seatConsistency: false, formalEvidence: false }),
  [MOVEMENT_TIERS.SUPERSEDED]: Object.freeze({ capability: false, extension: false, rspResponse: false, seatConsistency: false, formalEvidence: false }),
});

const finite = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);

const pointsById = (list) => {
  const map = new Map();
  (Array.isArray(list) ? list : []).forEach((item, index) => {
    const x = finite(item?.x);
    const y = finite(item?.y);
    if (x == null || y == null) return;
    map.set(String(item?.id ?? `#${index}`), { x, y, z: finite(item?.z) ?? 0 });
  });
  return map;
};

function largestDisplacementMm(anchorList, currentList) {
  const before = pointsById(anchorList);
  const after = pointsById(currentList);
  if (before.size !== after.size) return { structural: true, mm: Infinity };
  let mm = 0;
  for (const [id, a] of before) {
    const b = after.get(id);
    if (!b) return { structural: true, mm: Infinity };
    mm = Math.max(mm, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * 1000);
  }
  return { structural: false, mm };
}

/**
 * Largest single-element displacement (mm) between two geometry snapshots
 * { seats, subs, rsp } in metres. A different element set is a structural change.
 */
export function measureCumulativeMovement(anchor, current) {
  if (!anchor || !current) return { structural: true, maxMm: Infinity, seatsMm: Infinity, subsMm: Infinity, rspMm: Infinity };
  const seats = largestDisplacementMm(anchor.seats, current.seats);
  const subs = largestDisplacementMm(anchor.subs, current.subs);
  const rsp = largestDisplacementMm(anchor.rsp ? [anchor.rsp] : [], current.rsp ? [current.rsp] : []);
  return {
    structural: seats.structural || subs.structural || rsp.structural,
    seatsMm: seats.mm, subsMm: subs.mm, rspMm: rsp.mm,
    maxMm: Math.max(seats.mm, subs.mm, rsp.mm),
  };
}

/**
 * Classify a design against the last completed calculation's geometry.
 * `sameIdentity` must be false whenever anything other than seat/subwoofer/RSP
 * position changed (room, product, quantity, objective inputs): that is never a
 * movement and always supersedes.
 */
export function classifyMovement(anchor, current, { sameIdentity = true } = {}) {
  if (!sameIdentity) return { tier: MOVEMENT_TIERS.SUPERSEDED, maxMm: Infinity, reason: "non-positional-change" };
  const measured = measureCumulativeMovement(anchor, current);
  if (measured.structural) return { tier: MOVEMENT_TIERS.SUPERSEDED, ...measured, reason: "elements-added-or-removed" };
  const { maxMm } = measured;
  const tier = maxMm < MOVEMENT_LIMITS_MM.exactBelow ? MOVEMENT_TIERS.EXACT
    : maxMm <= MOVEMENT_LIMITS_MM.approximateAll ? MOVEMENT_TIERS.APPROXIMATE
      : maxMm <= MOVEMENT_LIMITS_MM.partialCapacity ? MOVEMENT_TIERS.PARTIAL
        : MOVEMENT_TIERS.SUPERSEDED;
  return { tier, ...measured, reason: tier };
}

export const reuseForTier = (tier) => REUSE_BY_TIER[tier] || REUSE_BY_TIER[MOVEMENT_TIERS.SUPERSEDED];

/**
 * Whether queued background work for the anchor should survive a movement.
 * Retained work is only ever a preparation hint: nothing it produces is
 * published, and the exact calculation for the current geometry is requested
 * separately and automatically.
 */
export const shouldRetainBackgroundQueue = (classification) =>
  classification?.tier === MOVEMENT_TIERS.EXACT || classification?.tier === MOVEMENT_TIERS.APPROXIMATE;

/** Geometry snapshot (metres, 1 mm resolution preserved) for anchoring. */
export function snapshotGeometry({ seatingPositions, sources, rspPosition } = {}) {
  const pick = (item) => ({ id: item?.id ?? null, x: finite(item?.x), y: finite(item?.y), z: finite(item?.z) ?? 0 });
  return {
    seats: (Array.isArray(seatingPositions) ? seatingPositions : []).map(pick),
    subs: (Array.isArray(sources) ? sources : []).map(pick),
    rsp: rspPosition ? pick(rspPosition) : null,
  };
}