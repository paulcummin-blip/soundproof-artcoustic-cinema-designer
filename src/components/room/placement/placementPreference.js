// placementPreference.js
// ADI-POS-01B. The order in which two arrangements are preferred. It only
// compares grades the RP22 authorities produced: it defines no threshold, adds no
// levels together and averages nothing.

// The design has no stored whole-system RP22 target, so Level 2 is the working
// target for placement. It orders candidates only: nothing is graded by it.
export const PLACEMENT_TARGET_LEVEL = 2;
// Reason enough to move a speaker stops one grade above the target. Higher grades
// still settle ties, but are never pursued for their own sake.
const WORTHWHILE_LEVEL = PLACEMENT_TARGET_LEVEL + 1;

const ascending = (list) => [...list].sort((a, b) => a - b);

/** Negative when a is better. Weakest grade first. */
function compareGrades(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) if (a[i] !== b[i]) return b[i] - a[i];
  return 0;
}

function minima(rows) {
  const lowest = {};
  rows.forEach((row) => Object.entries(row).forEach(([p, level]) => { lowest[p] = Math.min(lowest[p] ?? 9, level); }));
  return lowest;
}

const shortfalls = (rows) => rows.reduce((n, row) => n + Object.values(row).filter((l) => l < PLACEMENT_TARGET_LEVEL).length, 0);

/**
 * @param {object}      result     assessPlacement output
 * @param {number}      conflicts  confirmed physical conflicts
 * @param {Set<string>} primaryIds Primary seat ids
 * @param {object|null} reference  assessPlacement output of the existing start
 */
export function scorePlacement(result, conflicts, primaryIds, reference) {
  const primary = [result.room, result.seats.mlp];
  const secondary = [];
  Object.entries(result.seats).forEach(([id, row]) => {
    if (id !== "mlp") (primaryIds.has(id) ? primary : secondary).push(row);
  });

  let losses = 0; // an achieved target missed, or a result that can no longer be assessed
  let falls = 0; // any grade lower than the existing start
  let steep = 0; // a grade lower by more than one level
  if (reference) {
    const rows = [[reference.room, result.room], ...Object.keys(reference.seats).map((id) => [reference.seats[id], result.seats[id] || {}])];
    rows.forEach(([was, now]) => Object.entries(was).forEach(([p, level]) => {
      const next = now[p];
      if (next === undefined || (level >= PLACEMENT_TARGET_LEVEL && next < PLACEMENT_TARGET_LEVEL)) losses += 1;
      if (next < level) falls += 1;
      if (level - next > 1) steep += 1;
    }));
  }
  const lowest = minima(primary);
  // Output capability (P13) is protected above, but a metre-scale move is never
  // justified by a decibel at a grade boundary once the target is met.
  const { p13, ...worthwhile } = lowest;
  return {
    conflicts, losses, falls, steep,
    primaryShort: shortfalls(primary), secondaryShort: shortfalls(secondary),
    primaryWorth: ascending(Object.values(worthwhile).map((l) => Math.min(l, WORTHWHILE_LEVEL))),
    primaryMin: ascending(Object.values(lowest)),
    secondaryMin: ascending(Object.values(minima(secondary))),
    primaryAll: ascending(primary.flatMap(Object.values)),
  };
}

const required = (a, b) => a.conflicts - b.conflicts || a.losses - b.losses || a.primaryShort - b.primaryShort;

/** True when `a` is a good enough reason to leave the existing start `b`. */
export function isMaterialImprovement(a, b) {
  const must = required(a, b);
  if (must) return must < 0;
  const worth = compareGrades(a.primaryWorth, b.primaryWorth) || a.secondaryShort - b.secondaryShort;
  // With every shortfall unchanged, a better grade may not be bought with a lower one.
  return worth < 0 && (a.secondaryShort < b.secondaryShort ? a.steep === 0 : a.falls === 0);
}

/** Orders two { score, independent } candidates. Zero means equally good. */
export function comparePlacements(a, b) {
  const x = a.score;
  const y = b.score;
  return required(x, y) || x.steep - y.steep || compareGrades(x.primaryWorth, y.primaryWorth)
    || x.secondaryShort - y.secondaryShort || Number(a.independent) - Number(b.independent)
    || compareGrades(x.primaryMin, y.primaryMin) || compareGrades(x.secondaryMin, y.secondaryMin)
    || compareGrades(x.primaryAll, y.primaryAll);
}