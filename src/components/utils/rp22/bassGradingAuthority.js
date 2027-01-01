/** Canonical Sound Proof P19/P20 practical grading policy.
 * Round absolute deviation to the nearest 0.1 dB, then apply inclusive
 * design thresholds. This is a Sound Proof convention, not RP22's literal
 * laboratory thresholds. Raw acoustic values remain untouched.
 */

export const BASS_LEVEL_RANK = Object.freeze({
  FAIL: 0,
  L1: 1,
  L2: 2,
  L3: 3,
  L4: 4,
});

export const BASS_RANK_LEVEL = Object.freeze(["FAIL", "L1", "L2", "L3", "L4"]);

export function roundBassDeviation(value) {
  if (value == null || value === "" || typeof value === "boolean") return null;
  const numeric = Math.abs(Number(value));
  return Number.isFinite(numeric) ? Math.round(numeric * 10 + Number.EPSILON) / 10 : null;
}

// Legacy export retained for existing consumers; now follows the tenth-dB policy.
export const floorBassDeviation = roundBassDeviation;

export function gradeP19(value) {
  const db = roundBassDeviation(value);
  if (db == null) return null;
  if (db <= 3) return 4;
  if (db <= 4) return 3;
  if (db <= 5) return 2;
  if (db <= 6) return 1;
  return 0;
}

export function gradeP20(value) {
  const db = roundBassDeviation(value);
  if (db == null) return null;
  if (db <= 3) return 4;
  if (db <= 4) return 3;
  if (db <= 5) return 2;
  return 1;
}

export function canonicalBassLevel(value) {
  if (value === 0 || String(value ?? "").trim().toUpperCase() === "FAIL") return "FAIL";
  const match = String(value ?? "").trim().toUpperCase().match(/^L?([1-4])$/);
  return match ? `L${match[1]}` : null;
}

export function bassLevelFromRank(rank) {
  const numeric = Number(rank);
  return Number.isInteger(numeric) && numeric >= 0 && numeric <= 4
    ? BASS_RANK_LEVEL[numeric]
    : null;
}

export function bassRankFromLevel(level) {
  const canonical = canonicalBassLevel(level);
  return canonical == null ? null : BASS_LEVEL_RANK[canonical];
}

export function lowestBassLevel(levels) {
  const ranks = (Array.isArray(levels) ? levels : [])
    .map(bassRankFromLevel)
    .filter((rank) => rank != null);
  return ranks.length ? bassLevelFromRank(Math.min(...ranks)) : null;
}

export function lowestPrimaryP19P20Level(result) {
  const p19 = Array.isArray(result?.perSeatP19) ? result.perSeatP19 : [];
  const p20 = Array.isArray(result?.perSeatP20) ? result.perSeatP20 : [];
  const primary = [...p19, ...p20].filter((seat) => seat?.isPrimary === true);
  const scoped = primary.length ? primary : [...p19, ...p20];
  return lowestBassLevel(scoped.map((seat) => seat?.level));
}