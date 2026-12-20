/**
 * asdrContributionPresentation.js
 * ------------------------------
 * ASDR-01.1 — the ONE presentation authority for a single ASDR contribution.
 *
 * The ASDR score for a parameter is additive:
 *
 *   contribution = multiplier × weight
 *                + continuous coverage credit   (P17 only)
 *                + aiming credit                (P17 only)
 *
 * The discrete maximum (12 × weight) is the ceiling of the MULTIPLIER term
 * alone. An earned/maximum pair therefore compares two different scoring bases,
 * and the accepted methodology explicitly permits additive credits beyond that
 * maximum. Such a pair must never be presented as a like-for-like score, so the
 * contribution is stated in earned points, with the additive credits named on a
 * second line only when they actually apply.
 *
 * Every figure here is ROUNDED FOR DISPLAY ONLY. The full-precision values in
 * the rating envelope remain the sole authority for scoring, ranking,
 * qualification and the Design Performance Index; nothing in this module feeds
 * a calculation.
 */

/** Rounded display points, or null when the value is not a finite number. */
export function formatAsdrPoints(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? String(Math.round(numeric)) : null;
}

/**
 * The display lines for one contribution.
 *
 * @param {Object} contribution — one entry from a rating's `contributions`
 * @returns {string[]|null} line 1 always states the earned contribution;
 *   line 2 states the additive-credit basis, present only when a credit applies
 */
export function asdrContributionLines(contribution) {
  if (!contribution) return null;
  const earned = Number(contribution.earnedPoints);
  if (!Number.isFinite(earned)) return null;

  // A seat-scope contribution is the room-wide aggregate across the seating
  // group, not a single seat's score, so it says so.
  const scopeLabel = contribution.scope === "seat" ? "Room contribution" : "Contribution";
  const head = [
    "ASDR",
    contribution.mode === "recommended" ? "Recommended" : null,
    Number.isFinite(Number(contribution.effectiveWeight))
      ? `Weight ${formatAsdrPoints(contribution.effectiveWeight)}`
      : null,
    `${scopeLabel} ${formatAsdrPoints(earned)} points`,
  ].filter(Boolean).join(" · ");

  const base = Number(contribution.multiplier) * Number(contribution.effectiveWeight);
  const coverage = Number(contribution.continuousPoints) || 0;
  const aiming = Number(contribution.aimingPoints) || 0;

  const lines = [head];
  if ((coverage > 0 || aiming > 0) && Number.isFinite(base)) {
    const parts = [`Base score ${formatAsdrPoints(base)}`];
    if (coverage > 0) parts.push(`Coverage credit +${formatAsdrPoints(coverage)}`);
    if (aiming > 0) parts.push(`Aiming credit +${formatAsdrPoints(aiming)}`);
    lines.push(parts.join(" · "));
  }
  return lines;
}

/**
 * The same presentation for a scorecard row, where the column is already
 * labelled and only the earned points are wanted. Never a ratio: the discrete
 * maximum is not the ceiling of the additive contribution.
 */
export function formatAsdrScorecardPoints(contribution) {
  if (!contribution) return "—";
  const points = formatAsdrPoints(contribution.earnedPoints);
  return points == null ? "—" : points;
}