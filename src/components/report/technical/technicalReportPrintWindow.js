/**
 * technicalReportPrintWindow
 * --------------------------
 * Prints the Technical Report from a top-level window the app owns, so the saved
 * PDF is named by the report —
 * "Sound Proof Technical Report - [Project] - [Version]" —
 * rather than by the host tab the app happens to be running in.
 *
 * Printing in place cannot name the file: the browser derives the saved filename
 * from the title of the TOP-LEVEL document, and while the app runs inside a host
 * page (the workspace preview, a portal page) that document belongs to the host
 * and its title is not writable. A document the app owns is the only place a
 * filename can be written.
 *
 * The mechanism is shared with every other report export — see
 * `@/components/report/reportPrintWindow`. This module supplies only the
 * Technical Report's print composition: the `.print-only` layout block the
 * report mounts, which carries the whole PDF, and its print rules.
 *
 * The wrapper is printed rather than `.print-root` alone, because the report's
 * print stylesheet is written against `.print-only …` descendants — copying the
 * wrapper keeps every one of those rules matching.
 */

import {
  findReportPrintNode,
  openReportPrintWindow,
  printReportInWindow,
  closeReportPrintWindow,
} from '@/components/report/reportPrintWindow';
import { preparePrintDocument } from '@/components/report/printReadiness';
import { applyPrintHeaderLogoSizing } from '@/components/report/printHeaderLogoSizing';
import { prepareBalancedArtworkPages } from '@/components/report/elevation/balancedArtwork';
import { PAGE_MARGIN_MM } from '@/components/library/compositionCapture';

const PAPER = { widthMm: 210 - 2 * PAGE_MARGIN_MM, heightMm: 297 - 2 * PAGE_MARGIN_MM };
const artworkImages = (root) => [...root.querySelectorAll('image[data-balanced-artwork]')];

// Browser printing is the fallback to the normal stored PDF, so it must use
// the same approved artwork even when the mounted print-only tree is hidden.
async function preparePrintArtwork(root) {
  if (!root) return;
  const originals = artworkImages(root);
  if (!originals.length) return;
  const hidden = root.getBoundingClientRect().width === 0;
  const composition = hidden ? root.cloneNode(true) : root;
  if (hidden) {
    composition.style.setProperty('display', 'block', 'important');
    composition.style.setProperty('position', 'fixed', 'important');
    composition.style.setProperty('left', '-100000px', 'important');
    composition.style.setProperty('width', PAPER.widthMm + 'mm', 'important');
    root.parentElement.appendChild(composition);
  }
  try {
    await prepareBalancedArtworkPages([...composition.querySelectorAll('.standard-drawing-page')], PAPER);
    const treated = artworkImages(composition);
    if (treated.length !== originals.length || treated.some(image => image.getAttribute('data-artwork-treatment') !== 'D')) {
      throw new Error('Approved artwork did not prepare for printing.');
    }
    if (hidden) {
      originals.forEach((image, index) => {
        image.setAttribute('href', treated[index].getAttribute('href'));
        image.removeAttribute('filter');
        image.style.removeProperty('filter');
        image.setAttribute('data-artwork-treatment', 'D');
      });
    }
  } finally { if (hidden) composition.remove(); }
}

/** The status the report states when preparation did not complete. */
export const TECHNICAL_PRINT_NOT_READY_STATUS = 'Print preparation failed — nothing was printed.';

/** The mounted print-only layout — the report's entire PDF composition. */
export const TECHNICAL_PRINT_NODE_SELECTOR = '.print-only.print-keep-layout';

/** The wrapper is hidden on screen in the app; in its own window it is the page. */
const PRINT_WINDOW_CSS = '@media screen {\n    .print-only.print-keep-layout { display: block !important; }\n  }';

/** The mounted Technical Report print layout, or null when it is not rendered. */
export function findTechnicalReportPrintNode(root) {
  return findReportPrintNode(TECHNICAL_PRINT_NODE_SELECTOR, root);
}

/**
 * Open the app-owned print window. MUST be called synchronously from the export
 * click, while the browser still treats the action as a user gesture.
 *
 * @param {string} title - the report's own filename (no .pdf extension)
 * @returns {Window|null} the window, or null when it could not be opened
 */
export function openTechnicalReportPrintWindow(title) {
  return openReportPrintWindow(title);
}

/** Close the print window, tolerating a window the browser already closed. */
export function closeTechnicalReportPrintWindow(win) {
  closeReportPrintWindow(win);
}

/**
 * Write the report into the print window, print it, and close the window when
 * the print dialog finishes.
 *
 * @param {Window|null} win - from openTechnicalReportPrintWindow
 * @param {{title: string, node: Element, onDone?: Function}} options
 * @returns {Promise<boolean>} true when the print dialog was opened
 */
export async function printTechnicalReportInWindow(win, { title, node, onDone } = {}) {
  // Size the Sound Proof logo to the ADI strapline in the print window's own
  // document, after fonts have loaded and the layout is stable, so the logo
  // and strapline are 1:1 in the exported PDF. Runs before win.print().
  try { return await printReportInWindow(win, {
    title,
    node,
    extraCss: PRINT_WINDOW_CSS,
    prepareComposition: async doc => {
      applyPrintHeaderLogoSizing(doc);
      await preparePrintArtwork(doc.body);
    },
    onDone,
  }); } catch { return { printed: false, reason: 'artwork_not_ready', message: TECHNICAL_PRINT_NOT_READY_STATUS }; }
}

/**
 * Whether a print-window outcome means the report was NOT ready.
 *
 * Only `window_unavailable` may be fallen back from — the window could not be
 * used at all. Any other failure means nothing was printed, so the in-place path
 * must not be attempted either.
 */
export function isTechnicalPrintNotReady(result) {
  return Boolean(result && result.printed !== true && result.reason && result.reason !== 'window_unavailable');
}

/**
 * Print the report in place, through the SAME shared readiness authority.
 *
 * The report's stylesheets, fonts, images and layout are prepared before the
 * print dialogue opens, so an in-place export cannot print an unprepared report
 * either — the two paths cannot diverge.
 *
 * @param {{title: string, node: Element, applyTitle?: Function, onBeforePrint?: Function}} options
 * @returns {Promise<boolean>} true when the print dialogue was opened
 */
export async function printTechnicalReportInPlace({ title, node, applyTitle, onBeforePrint } = {}) {
  if (typeof applyTitle === 'function') applyTitle(title);
  const readiness = await preparePrintDocument({ doc: document, root: node });
  if (!readiness.ready) return false;
  // Size the logo to the strapline in this document (the print-only block is
  // display:none on screen, so the helper measures an off-screen clone) so the
  // in-place PDF matches the window path.
  applyPrintHeaderLogoSizing(document);
  try { await preparePrintArtwork(node); } catch { return false; }
  if (typeof onBeforePrint === 'function') onBeforePrint();
  window.print();
  return true;
}