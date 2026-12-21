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

import { buildSpecificationConnections, productEntries } from './adiDesignHighlights';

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
  const model = key => {
    const names = [...new Set(productEntries(productsSelected, key).map(e => e.name))];
    return names.length === 1 && names[0] ? names[0] + ' ' : '';
  };
  const sentences = [];
  if (counts.lcr === 3 && model('lcr')) {
    sentences.push(`We’ve chosen the ${model('lcr')}for all three screen channels so that a voice travelling across the picture is reproduced by the same loudspeaker design from left to right.`);
  } else if (counts.lcr) sentences.push('The screen loudspeakers anchor dialogue to the picture.');
  if (counts.surrounds && counts.overheads) {
    sentences.push(`The ${model('surrounds')}surrounds and ${model('overheads')}overheads give a film two distinct layers of sound. In a rainstorm, for instance, you can hear the rain overhead and the splash of water all around you.`);
  } else if (counts.surrounds) sentences.push(`The ${model('surrounds')}surrounds bring the atmosphere of a scene out into the room.`);
  else if (counts.overheads) sentences.push(`The ${model('overheads')}overheads let you hear effects above you, from falling rain to a passing aircraft.`);
  const sides = subwooferSides(productsSelected);
  if (counts.subwoofers && sides.front && sides.rear) {
    sentences.push(`Dividing the ${model('subwoofers')}subwoofers between the front and the rear gives us more scope to even out the bass across the seating.`);
  } else if (counts.subwoofers) sentences.push(`The ${model('subwoofers')}${counts.subwoofers === 1 ? 'subwoofer handles' : 'subwoofers handle'} the deep bass that gives a film score its weight.`);
  return sentences.join(' ') || null;
}

export default buildSystemProductsIntroduction;
