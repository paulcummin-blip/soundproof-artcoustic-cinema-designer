/**
 * reportContinuationComposer.js
 * -----------------------------
 * REPORT-05B. Moves COMPLETE sections of an overfull report page onto a
 * continuation page, so no table, pill, line of text, illustration or card is ever
 * cut through, and nothing is shrunk to hide the overflow.
 *
 * A page opts in by marking its content in the print layout:
 *
 *   data-print-flow               the container whose direct children are the page's sections
 *   data-print-heading            the section heading, repeated on a continuation page
 *   data-print-heading-title      the title inside it, which gains "— Continued"
 *   data-print-heading-subtitle   dropped on the continuation page
 *   data-print-keep-with-next     a section that never ends a page (a caption, a column heading)
 *   data-print-group / data-print-head
 *                                 a table's column-heading section, restated when the
 *                                 table's rows continue on the next page
 *
 * The composer runs in the capture document, after fonts and images have loaded,
 * so every decision is made from the real rendered geometry. It only MOVES the
 * sections the measurement says do not fit; it never restyles, resizes, recounts
 * or reorders anything, and a page that fits is left exactly as it was.
 */

import { CSS_PX_PER_MM, PAGE_FOOT_CLEARANCE_MM, planContinuation } from '@/components/library/reportPageIntegrity';
import { splitParameterPage } from '@/components/library/technicalParameterContinuation';

// The Technical Report's own pages opt in the same way: its summary-style pages
// (overview, performance summary, design rating) through data-print-flow, and its
// parameter pages through their cards (see technicalParameterContinuation).
const FRAME = '.client-report-page, .rp22-report .report-page-block--summary, .rp22-report .tech-param-page';
const FLOW = '[data-print-flow]';
const MAX_CONTINUATIONS_PER_PAGE = 6;
const CONTINUED = 'Continued';

// A translated report (ADI-INT-02) states its own approved word; English never does.
function continuationHeading(heading, label) {
  if (!heading) return;
  const title = heading.querySelector('[data-print-heading-title]');
  if (title && !(title.textContent || '').toLowerCase().includes(label.toLowerCase())) title.textContent = `${title.textContent} \u2014 ${label}`;
  heading.querySelector('[data-print-heading-subtitle]')?.remove();
}

function buildContinuation(frame, flow, moved, head) {
  const copy = frame.cloneNode(true);
  copy.classList.remove('client-report-page--first');
  copy.querySelector('.client-report-page__header')?.remove();
  // The screen visual is hidden in the print layout; it is not carried to a second page.
  copy.querySelector('.client-report-page__screen-visual')?.remove();
  copy.setAttribute('data-page-id', `${frame.getAttribute('data-page-id') || 'page'}-continued`);
  copy.setAttribute('data-section-first', 'false');
  copy.setAttribute('data-section-continued', 'true');
  copy.setAttribute('data-report-continuation', 'true');
  const block = copy.getAttribute('data-report-block');
  if (block) copy.setAttribute('data-report-block', `${block}-continued`);

  // Elements that introduce the page once (a logo, a rule) are not repeated on a continuation.
  copy.querySelectorAll('[data-print-first-only]').forEach((element) => element.remove());

  const copyFlow = copy.querySelector(FLOW);
  const copyHeading = copyFlow.querySelector('[data-print-heading]');
  Array.from(copyFlow.children).forEach((child) => { if (child !== copyHeading) child.remove(); });
  // A page whose title sits outside the flow (the About page) carries it into the clone: it gains "Continued" there.
  continuationHeading(copyHeading || copy, frame.closest('[data-continued-label]')?.getAttribute('data-continued-label') || CONTINUED);
  if (head) copyFlow.appendChild(head.cloneNode(true));
  moved.forEach((unit) => copyFlow.appendChild(unit));
  frame.after(copy);
  return copy;
}

/** The page's column-heading section for the table its first moved row belongs to, if it was not itself moved. */
function headFor(units, moved) {
  const group = moved[0]?.getAttribute('data-print-group');
  if (!group || moved[0].hasAttribute('data-print-head')) return null;
  return units.find((unit) => unit.getAttribute('data-print-head') === group && !moved.includes(unit)) || null;
}

function splitPage(frame) {
  if (frame.matches('.tech-param-page')) return splitParameterPage(frame);
  const flow = frame.querySelector(FLOW);
  if (!flow) return null;
  const children = Array.from(flow.children);
  const units = children.filter((child) => !child.hasAttribute('data-print-heading'));
  const limit = frame.getBoundingClientRect().bottom - PAGE_FOOT_CLEARANCE_MM * CSS_PX_PER_MM;
  const start = planContinuation(
    units.map((unit) => ({
      bottom: unit.getBoundingClientRect().bottom,
      sectionHeading: /^H[1-6]$/.test(String(unit.tagName || '')),
      paragraph: unit.tagName === 'P',
      keepWithNext: unit.hasAttribute('data-print-keep-with-next'),
    })),
    limit,
  );
  if (start < 0) return null;
  const moved = units.slice(start);
  return buildContinuation(frame, flow, moved, headFor(units, moved));
}

/**
 * @param {Document} doc the capture document
 * @returns {number} how many continuation pages were created
 */
export function composeReportContinuations(doc) {
  const frames = Array.from(doc.querySelectorAll(FRAME))
    .filter((frame) => !frame.classList.contains('client-report-page--no-print'));
  let created = 0;
  for (const original of frames) {
    let frame = original;
    for (let step = 0; step < MAX_CONTINUATIONS_PER_PAGE; step += 1) {
      const next = splitPage(frame);
      if (!next) break;
      created += 1;
      frame = next;
    }
  }
  return created;
}

export default composeReportContinuations;