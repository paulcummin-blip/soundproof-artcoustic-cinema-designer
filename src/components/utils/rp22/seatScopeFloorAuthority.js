/**
 * seatScopeFloorAuthority.js
 * -------------------------
 * ASDR-01.1 — the ONE reduction for "the lowest assessed level this parameter
 * reaches across a set of seats".
 *
 * Two different metrics are easy to confuse here and must never be substituted
 * for one another:
 *
 *   • MINIMUM RP22 PERFORMANCE — the worst assessed seat level in a seating
 *     category. This is a floor: it states a performance guarantee ("no seat in
 *     this group is below L2"). It is what the RP22 Performance Overview, the
 *     report category floors and the per-parameter scoped summaries state.
 *
 *   • WEIGHTED ASDR SCORING — the rating core's per-parameter scoring
 *     aggregation (best seat for every parameter except P17) and the additive
 *     points that follow from it. This is a score, not a floor.
 *
 * A floor statement must therefore be reduced from the per-seat authority, not
 * read off a scoring aggregate. This module is that reduction, and every
 * summary that states a floor consumes it, so equivalent summaries cannot
 * disagree.
 *
 * Pure: no React, no side effects, no calculation beyond picking the lowest
 * already-assessed level.
 */

import { canonicalBassLevel, lowestBassLevel } from "./bassGradingAuthority";

/**
 * The lowest assessed level for a seat-scoped parameter.
 *
 * @param {Object} parameter — one entry of the design rating parameter authority
 * @param {string[]|null} seatIds — the seats in scope; null means every seat
 * @returns {string|null} the lowest level present, or null when nothing in the
 *   scope has been assessed (a scope with no assessed seat states no floor)
 */
export function seatScopeFloorLevel(parameter, seatIds = null) {
  if (!parameter || parameter.scope !== "seat") return null;
  const includedSeatIds = Array.isArray(seatIds) ? new Set(seatIds.map(String)) : null;
  const levels = Object.entries(parameter.seats || {})
    .filter(([seatId, seat]) => (!includedSeatIds || includedSeatIds.has(String(seatId))) && seat?.state === "scored")
    .map(([, seat]) => canonicalBassLevel(seat?.level))
    .filter(Boolean);
  if (levels.length === 0) return null;
  return lowestBassLevel(levels);
}

/**
 * The same floor for a whole parameter: a room-scoped parameter has no seats,
 * so its own assessed level is already the floor. Null when the parameter has
 * not been assessed.
 */
export function parameterFloorLevel(parameter, seatIds = null) {
  if (!parameter || parameter.state !== "scored") return null;
  if (parameter.scope !== "seat") return canonicalBassLevel(parameter.level);
  return seatScopeFloorLevel(parameter, seatIds);
}