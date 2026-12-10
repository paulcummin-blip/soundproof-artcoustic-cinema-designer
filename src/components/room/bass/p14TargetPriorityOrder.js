// p14TargetPriorityOrder.js — Pure ordering policy for the P14 background target bank.
//
// The designer's selected RP22 bass performance objective is calculated first
// (the foreground target). The remaining alternatives follow in the order below.
// Minimum and Recommended remain distinct targets: every target keeps its own
// key, dB value and cache identity, and this module only decides ORDER.
//
//   L1 selected: L1, L2, L3, L4
//   L2 selected: L2, L3, L1, L4
//   L3 selected: L3, L4, L2, L1
//   L4 selected: L4, L3, L2, L1
//
// Targets on the same basis as the selected target are queued first in that
// order; the other basis then follows in the same level order. The selected
// target itself is never queued here (it is the foreground calculation).
//
// No bass physics, RP22 threshold, fingerprint or cache rule is read or changed.

export const P14_LEVEL_PRIORITY = Object.freeze({
  1: Object.freeze([1, 2, 3, 4]),
  2: Object.freeze([2, 3, 1, 4]),
  3: Object.freeze([3, 4, 2, 1]),
  4: Object.freeze([4, 3, 2, 1]),
});

/**
 * Order the remaining background targets for a selected foreground target.
 *
 * @param {Array<{key:string,basis:string,level:number}>} targets candidate targets
 * @param {string|null} foregroundTargetKey key of the selected target
 * @returns {Array} a new array; the foreground target is excluded
 */
export function orderBackgroundTargets(targets, foregroundTargetKey) {
  const list = Array.isArray(targets) ? targets : [];
  const foreground = list.find((target) => target?.key === foregroundTargetKey) || null;
  const rest = list.filter((target) => target && target.key !== foregroundTargetKey);
  const priority = P14_LEVEL_PRIORITY[foreground?.level];
  if (!foreground || !priority) {
    return rest.slice().sort((a, b) => String(a.key || "").localeCompare(String(b.key || "")));
  }
  const rank = (target) => {
    const index = priority.indexOf(Number(target.level));
    return index === -1 ? priority.length : index;
  };
  const basisRank = (target) => (target.basis === foreground.basis ? 0 : 1);
  return rest.slice().sort((a, b) => (
    basisRank(a) - basisRank(b)
    || rank(a) - rank(b)
    || String(a.key || "").localeCompare(String(b.key || ""))
  ));
}