/**
 * parameterPageBudget.js
 * ----------------------
 * REPORT-04. The space budget that keeps every Technical Report parameter page
 * self-contained once product justifications are added.
 *
 * A parameter page is a fixed A4 frame (272 mm) carrying up to three cards. The
 * justification is strictly additive, so the page must be able to hold it WITHOUT
 * moving anything, shrinking body text or cutting existing content. The budget
 * therefore estimates the page's existing content, from the same measures the
 * print styles use, and gives the narrative only the room that is left:
 *
 *   full    products line + the 40 to 60 word justification
 *   compact products line + its first sentence
 *   brief   products line + one short line stating the published result
 *   none    only for a card with no justification to carry (no valid result, or
 *           the design has no product the parameter depends on)
 *
 * REPORT-04.1: a card that HAS a justification always carries one. The planner
 * shortens the wording, down to the brief line, and never reduces a justification
 * to the product name or removes it. If even the brief line is beyond the page
 * estimate, the plan states it (fits: false) instead of dropping the wording.
 *
 * The estimate is deliberately conservative (it assumes fewer characters per
 * line than the face fits and generous seat-row heights), so a page can be given
 * a shorter justification than it could physically carry, never a longer one.
 * Pure and deterministic: the same page always receives the same tiers.
 */

export const PAGE_FRAME_MM = 272;
export const PAGE_SAFETY_MM = 6;

const PAGE_PADDING_MM = 0.8;
const FIRST_PAGE_HEADING_MM = 16;
const BANNER_MM = 8;
const SEGMENT_GAP_MM = 2;
const CARD_GAP_MM = 3;
const CARD_CHROME_MM = 4.5;
const CARD_HEADER_MM = 10.5;
const CARD_RESULT_MM = 12;
const CARD_META_MM = 4.2;
const CARD_THRESHOLD_MM = 6.5;
const CARD_ASDR_FOOTER_MM = 5.5;
const INNER_GAP_MM = 0.8;
// REPORT-07: stated for the card's 11 pt body at 1.4 leading (15.4 pt ≈ 5.4 mm).
// The card prints at the approved body size and this budget states the same
// measure, so a page still holds what it is given. A page that no longer fits
// its justification carries a shorter tier or a continuation page — the body
// size is never reduced to make content fit.
export const BODY_LINE_MM = 5.4;
const SEAT_ROW_MM = 12;
const ASSUMPTION_CONTROL_MM = 8;
const P8_NOTE_MM = 4.5;

/** Conservative characters per printed line at 11 pt inside a card. */
export const CHARS_PER_LINE = 78;

const lines = (text, perLine = CHARS_PER_LINE) => (text ? Math.max(1, Math.ceil(String(text).length / perLine)) : 0);

/** The height a parameter card already needs, before any justification. */
export function estimateCardMm({
  paramId,
  short = '',
  seatRowCount = 0,
  statusNote = null,
  targetBasisNote = null,
  hasAsdrFooter = false,
}) {
  let height = CARD_CHROME_MM + CARD_HEADER_MM + CARD_RESULT_MM + CARD_THRESHOLD_MM;
  let items = 4;
  if (Number(paramId) === 8) { height += P8_NOTE_MM; items += 1; }
  height += lines(short) * BODY_LINE_MM; items += 1;
  if (statusNote) { height += lines(statusNote) * BODY_LINE_MM; items += 1; }
  height += CARD_META_MM + (lines(targetBasisNote, 90) > 1 ? (lines(targetBasisNote, 90) - 1) * 3 : 0); items += 1;
  if (seatRowCount > 0) { height += seatRowCount * SEAT_ROW_MM + 0.4; items += 1; }
  if (hasAsdrFooter) { height += CARD_ASDR_FOOTER_MM; items += 1; }
  height += (items - 1) * INNER_GAP_MM;
  if (Number(paramId) === 15 || Number(paramId) === 21) height += ASSUMPTION_CONTROL_MM;
  return height;
}

/** The height a justification tier adds to its card. */
export function narrativeExtraMm(narrative, tier) {
  if (!narrative || tier === 'none') return 0;
  // The brief tier prints the products and the one-line result together in a
  // single wrapped block, so it is measured as one block of text.
  if (tier === 'brief') {
    const combined = [narrative.productsLine, narrative.brief].filter(Boolean).join(' ');
    return INNER_GAP_MM + lines(combined, 100) * (BODY_LINE_MM + 0.2);
  }
  const productsHeight = narrative.productsLine ? INNER_GAP_MM + lines(narrative.productsLine, 100) * (BODY_LINE_MM + 0.2) : 0;
  const text = tier === 'brief' ? narrative.brief : tier === 'compact' ? narrative.compact : narrative.full;
  return productsHeight + INNER_GAP_MM + lines(text) * BODY_LINE_MM;
}

const TIER_ORDER = ['full', 'compact', 'brief'];

/** The tiers a card can offer, richest first. A card with a justification never has 'none'. */
const availableTiers = (narrative) => (narrative ? TIER_ORDER : ['none']);

/**
 * The tier each card on one page receives.
 *
 * @param {Object} page
 * @param {boolean} page.isFirst — the page carries the RP22 PARAMETERS heading
 * @param {number} page.segmentCount — category banners on the page
 * @param {Array<{ baseMm: number, narrative: object|null }>} page.cards
 * @returns {string[]} one tier per card
 */
export function planPageTiersDetailed({ isFirst = false, segmentCount = 1, cards = [] }) {
  const base = PAGE_PADDING_MM
    + (isFirst ? FIRST_PAGE_HEADING_MM : 0)
    + segmentCount * (BANNER_MM + INNER_GAP_MM)
    + Math.max(0, segmentCount - 1) * SEGMENT_GAP_MM
    + cards.reduce((sum, card) => sum + card.baseMm, 0)
    + Math.max(0, cards.length - 1) * CARD_GAP_MM;
  const spare = PAGE_FRAME_MM - PAGE_SAFETY_MM - base;

  const options = cards.map((card) => availableTiers(card.narrative));
  const choice = options.map(() => 0);
  const extra = () => cards.reduce(
    (sum, card, index) => sum + narrativeExtraMm(card.narrative, options[index][choice[index]]),
    0,
  );

  // Give the page the richest narrative that fits: step the card carrying the
  // most added height down one tier at a time (the later card on a tie).
  while (extra() > spare) {
    let target = -1;
    let targetExtra = -1;
    cards.forEach((card, index) => {
      if (choice[index] >= options[index].length - 1) return;
      const current = narrativeExtraMm(card.narrative, options[index][choice[index]]);
      if (current >= targetExtra) { target = index; targetExtra = current; }
    });
    if (target < 0) break;
    choice[target] += 1;
  }
  const finalExtra = extra();
  return {
    tiers: options.map((list, index) => list[choice[index]]),
    fits: finalExtra <= spare,
    spareMm: spare,
    extraMm: finalExtra,
  };
}

/** The tier each card on one page receives (see planPageTiersDetailed). */
export function planPageTiers(page) {
  return planPageTiersDetailed(page).tiers;
}