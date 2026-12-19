/**
 * technicalParameterContinuation.js
 * ---------------------------------
 * REPORT-05B. A Technical Report parameter page carries up to three complete
 * parameter cards in a fixed A4 frame. A card with a large seating plan (many
 * seat rows) can be taller than the budget the page was planned with, and the
 * frame would then cut the foot of its last card.
 *
 * This moves WHOLE cards, measured from the real rendered layout, onto a
 * continuation page that repeats the card's category banner. No card is divided,
 * shrunk, re-worded or re-graded, and a page whose cards fit is left untouched.
 *
 * Pure DOM: it only moves nodes the measurement says do not fit.
 */

import { CSS_PX_PER_MM, planContinuation } from '@/components/library/reportPageIntegrity';

const CARDS = '.tech-param-page__cards > div';
const SEGMENT = '.tech-param-segment';
/** Rounding is not an overflow; anything more than this inside the foot is. */
const FOOT_CLEARANCE_MM = 0.5;

function keepCards(root, keep) {
  Array.from(root.querySelectorAll(CARDS)).forEach((card, index) => { if (!keep(index)) card.remove(); });
  // A category banner never stays behind without its cards.
  root.querySelectorAll(SEGMENT).forEach((segment) => { if (!segment.querySelector(CARDS)) segment.remove(); });
}

/**
 * @param {Element} frame a `.tech-param-page`
 * @returns {Element|null} the continuation page created after it, or null when every card fits
 */
export function splitParameterPage(frame) {
  const cards = Array.from(frame.querySelectorAll(CARDS));
  const limit = frame.getBoundingClientRect().bottom - FOOT_CLEARANCE_MM * CSS_PX_PER_MM;
  const start = planContinuation(cards.map((card) => ({ bottom: card.getBoundingClientRect().bottom })), limit);
  if (start < 0) return null;

  const copy = frame.cloneNode(true);
  copy.classList.remove('tech-param-page--first');
  copy.querySelector('.tech-param-report-heading')?.remove();
  const block = copy.getAttribute('data-report-block');
  if (block) copy.setAttribute('data-report-block', `${block}-continued`);
  copy.setAttribute('data-report-continuation', 'true');

  keepCards(copy, (index) => index >= start);
  keepCards(frame, (index) => index < start);
  frame.after(copy);
  return copy;
}

export default splitParameterPage;