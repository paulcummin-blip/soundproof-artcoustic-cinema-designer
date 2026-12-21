/**
 * systemProductsIntroduction.js
 * -----------------------------
 * REPORT-07D.2 — the short commercial explanation printed on the System &
 * Products page, directly above the specification schedule.
 *
 * The schedule already states what is included, so this block does what the
 * schedule cannot: it explains why the specified products and the way they are
 * deployed are worth having, using only the roles the design's own schedule
 * records and the bass deployment it records.
 *
 * It states no performance level, no parameter code, no figure and no invented
 * product characteristic, and it never compares a model with an alternative the
 * design does not assess. Roles are read from the design's own schedule; the
 * subwoofer deployment is read from the schedule's own front/rear wording.
 *
 * Pure: no React, no DOM, no side effects.
 */

import { buildSpecificationConnections } from './adiDesignHighlights';

/** "A, B and C" — the sentence's own list style. */
function joinList(items) {
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  if (list.length <= 1) return list[0] || '';
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/** Where the design's own schedule says its subwoofers sit. */
function subwooferSides(productsSelected) {
  const row = (productsSelected?.rows || []).find((entry) => entry?.key === 'subwoofers');
  const value = String(row?.value || '');
  return { front: /\(front\)/i.test(value), rear: /\(rear\)/i.test(value) };
}

/**
 * The System & Products introduction, or null when the design states no products.
 *
 * @param {Object} input
 * @param {Object|null} [input.productsSelected] — the report's own product schedule
 * @returns {string|null}
 */
export function buildSystemProductsIntroduction({ productsSelected = null } = {}) {
  const { counts } = buildSpecificationConnections({ productsSelected });
  const roles = [
    counts.lcr > 0 && 'screen loudspeakers for dialogue and on-screen effects',
    counts.surrounds > 0 && 'surrounds that carry the action beyond the picture',
    counts.overheads > 0 && 'overheads that place effects above the audience',
    counts.subwoofers > 0 && 'subwoofers that give the low end a system of its own',
  ].filter(Boolean);

  if (roles.length === 0) return null;

  const sentences = [`Each model is chosen for the job it does here: ${joinList(roles)}.`];

  // Where the schedule covers every layer, the value of a fully dedicated
  // Artcoustic system is stated from the schedule itself: each channel has its
  // own loudspeaker rather than sharing one. No performance is claimed for it.
  if (counts.lcr > 0 && counts.surrounds > 0 && counts.overheads > 0 && counts.subwoofers > 0) {
    sentences.push('Every channel in the room is served by its own dedicated Artcoustic loudspeaker, so a '
      + 'soundtrack is reproduced across the whole space rather than concentrated at the screen.');
  }

  const sides = subwooferSides(productsSelected);
  if (counts.subwoofers > 0 && sides.front && sides.rear) {
    sentences.push('Distributing the subwoofers between the front and the rear is a recognised way to address the room\'s own low-frequency behaviour rather than relying on one position.');
  }

  return sentences.join(' ');
}

export default buildSystemProductsIntroduction;