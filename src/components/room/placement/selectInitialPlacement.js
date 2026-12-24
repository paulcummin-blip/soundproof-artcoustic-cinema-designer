// selectInitialPlacement.js
// ADI-POS-01B. Chooses the starting position of NEWLY installed surround, wide or
// overhead speakers from a small deterministic set. The existing starting
// position is always assessed first and is kept unless another is materially
// better. See placementPreference.js for the order of preference.

import { assessPlacement } from "./placementAssessment";
import { conflictingRoles } from "./placementFeasibility";
import { applyMoves, independentMoves, placementCandidates } from "./placementCandidates";
import { PLACEMENT_TARGET_LEVEL, comparePlacements, isMaterialImprovement, scorePlacement } from "./placementPreference";
import { resolveSeatPriority, hasNoPrimarySeat, PRIMARY } from "@/components/utils/seatPriorityAuthority";
import { getCanonicalRole } from "@/components/utils/surroundRoleMap";

export const FITTING_TOLERANCE_M = 0.05;
const SHORTLIST = 6;

/** The arrangement moved by a realistic fitting error, along the surface it is mounted on. */
export function shiftMoves(moves, dx, dy) {
  return Object.fromEntries(Object.entries(moves).map(([role, m]) => [role, {
    x: m.x + (/^(SL|SR|LW|RW)$/.test(role) ? 0 : dx),
    y: m.y + (/^SB[LR]$/.test(role) ? 0 : dy),
  }]));
}

export const FITTING_SHIFTS = [[1, 0], [-1, 0], [0, 1], [0, -1]].map((d) => d.map((v) => v * FITTING_TOLERANCE_M));

/**
 * @param {Array}       speakers complete list, new roles already at their existing start
 * @param {Set<string>} roles    canonical roles being installed now
 * @param {object}      ctx      { dims, rsp, seats, aimState, splConfig, getEffectiveSplInputs, obstructions }
 * @returns {{ moves: object|null, evaluated: number, baseline: object, chosen: object }}
 *   moves is null when the existing start is kept.
 */
export function selectInitialPlacement(speakers, roles, ctx) {
  const noPrimary = hasNoPrimarySeat(ctx.seats);
  const primaryIds = new Set(ctx.seats.filter((s) => noPrimary || resolveSeatPriority(s) === PRIMARY).map((s) => s.id));
  let evaluated = 0;
  let reference = null;
  const evaluate = (moves, independent = false) => {
    const list = applyMoves(speakers, moves);
    const blocked = conflictingRoles(list, roles, ctx);
    evaluated += 1;
    const result = assessPlacement(list, ctx);
    return { moves, independent, blocked, result, score: scorePlacement(result, blocked.size, primaryIds, reference) };
  };

  const baseline = evaluate({});
  reference = baseline.result;
  const keep = () => ({ moves: null, evaluated, baseline, chosen: baseline });

  const { first, refine } = placementCandidates(speakers, roles, ctx);
  let pool = first.map((m) => evaluate(m)).sort(comparePlacements);
  // The two leading row arrangements are then tried along the other overhead lines.
  pool = pool.concat(pool.slice(0, 2).flatMap((c) => refine(c.moves)).map((m) => evaluate(m)));
  // For three new overhead rows also try the widest fore/aft separation
  // along the other permitted lines. The two score leaders can be clustered.
  const balance = ({moves:m}) => {
    const front = m.TFL?.y, middle = m.TML?.y, rear = (m.TRL || m.TBL)?.y;
    if (![front, middle, rear].every(Number.isFinite)) return null;
    return Math.min(middle-front, rear-middle) / Math.max(0.001, rear-front);
  };
  if (pool.length && balance(pool[0]) !== null) {
    const spread = pool.filter(c => balance(c) !== null).sort((a,b) => a.moves.TFL.y - b.moves.TFL.y).slice(0, 8);
    pool = pool.concat(spread.flatMap(c => refine(c.moves)).map(m => evaluate(m)));
  }
  if (baseline.blocked.size) {
    // Each obstructed speaker may also move alone, one after another, with the
    // rest left at their existing start.
    const options = pool.map((c) => c.moves);
    let held = {};
    for (const role of baseline.blocked) {
      const alone = independentMoves(options, [role]).map((m) => evaluate({ ...held, ...m }, true)).sort(comparePlacements);
      pool = pool.concat(alone);
      held = alone[0]?.moves ?? held;
    }
  }
  pool = pool.filter((c) => isMaterialImprovement(c.score, baseline.score)).sort(comparePlacements);
  if (!pool.length) return keep();

  // Practical preference, not an RP22 limit. Avoid one gap less than half the
  // other only when no additional target is lost or shortfall introduced.
  const { score: best, result: preferred } = pool[0];
  const protectedRow = (before, after) => Object.entries(before).every(([key, grade]) =>
    grade < PLACEMENT_TARGET_LEVEL || after?.[key] >= PLACEMENT_TARGET_LEVEL);
  const retainsTargets = result => protectedRow(preferred.room, result.room) &&
    Object.entries(preferred.seats).every(([seat, row]) => protectedRow(row, result.seats[seat]));
  if (balance(pool[0]) !== null && !baseline.blocked.size) {
    const balanced = pool.filter(c => balance(c) >= 1/3 && c.score.conflicts <= best.conflicts &&
      c.score.losses <= best.losses && c.score.primaryShort <= best.primaryShort &&
      c.score.secondaryShort <= best.secondaryShort && c.score.steep <= best.steep && retainsTargets(c.result));
    if (balanced.length) pool = balanced;
  }
  // Among equally good results, take the least movement that survives fitting tolerance.
  const travel = (c) => speakers.reduce((sum, s) => {
    const m = c.moves[getCanonicalRole(s.role)];
    return m ? sum + Math.hypot(m.x - s.position.x, m.y - s.position.y) : sum;
  }, 0);
  const equal = pool.filter((c) => comparePlacements(c, pool[0]) === 0).sort((a, b) => travel(a) - travel(b)).slice(0, SHORTLIST);
  let chosen = equal[0];
  let fewest = Infinity;
  for (const c of equal) {
    const failures = FITTING_SHIFTS.filter(([dx, dy]) => {
      const near = evaluate(shiftMoves(c.moves, dx, dy), c.independent).score;
      return near.conflicts > c.score.conflicts || near.losses > c.score.losses || near.primaryShort > c.score.primaryShort
        || near.secondaryShort > c.score.secondaryShort;
    }).length;
    if (failures < fewest) { fewest = failures; chosen = c; }
    if (!failures) break;
  }
  // A gain that ordinary fitting would undo is not worth moving a sound start for.
  const essential = chosen.score.conflicts < baseline.score.conflicts || chosen.score.primaryShort < baseline.score.primaryShort;
  if (fewest && !essential) return keep();
  return { moves: chosen.moves, evaluated, baseline, chosen, toleranceFailures: fewest };
}