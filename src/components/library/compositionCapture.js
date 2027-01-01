import { reportFontCSS, reportFontSource } from './reportCaptureFont.js';
import { checkReportFrame, setReportPaper, preserveReportDrawingStyles, prepareReportClone, fitReportPlans } from './reportRasterFidelity.js';
import { beginReportRetry } from './reportRetry.js';
import { startReportAssembly } from './reportAssembly.js';
import { assembleReportPages } from './assembleReportPages.js';
/**
 * compositionCapture.js
 * ---------------------
 * Turns a mounted print composition into a stored PDF that is page-for-page the
 * document the export prints.
 *
 * How it stays faithful:
 *   - the SAME node the export prints is cloned (the caller clones it at click
 *     time, before any export state is cleared)
 *   - the SAME application stylesheets are copied into an isolated capture
 *     document, with print-media rules applied to the screen so the page frames
 *     lay out at their printed size, and screen-media rules suppressed
 *   - the capture document is exactly the A4 content width (210mm − 2 × 12mm),
 *     so a full-width print container measures as it does on paper
 *   - each page frame becomes exactly one A4 page, placed inside the same 12mm
 *     page margin the print stylesheet declares
 *
 * If a page frame does not fit the printable area, the capture FAILS rather than
 * storing a document that differs from what was printed. A failed capture never
 * creates a Library asset.
 *
 * Only already-installed tooling is used: html2canvas for the page raster and
 * jsPDF to assemble the pages.
 */

import { jsPDF } from 'jspdf';
import { inlineSvgCaptureImages } from './inlineSvgCaptureImages';
import { prepareBalancedArtworkPages } from '../report/elevation/balancedArtwork.js';
import { centreCapturedRp22Labels } from './centreCapturedRp22Labels';
import { waitForCapturePaint, withCaptureDeadline, reportGrace } from './captureTiming';
import {
  captureViewport,
  pageCaptureScale,
  rasteriseCompositionPages,
  rasterisePage,
} from './compositionPageRaster';
import { collectPageRasters } from './libraryCaptureResilience';
import { rasteriseDrawingPage } from './drawingCaptureRaster';
import { prepareElevationDrawings } from './elevationDrawingAssets';
import { pageArtwork, restoreCompleteDrawings } from './elevationArtworkPublication';
import { renderTextPagesToPdf } from './compositionTextPdf';
import { PDF_RENDERING, assertPdfArtifact } from './pdfArtifactAuthority';
import { frameProposalPhotos } from '../proposal/export/photoGeometry.js';
import { installCanvasGradientGuard, neutraliseDegenerateGradients } from './canvasGradientGuard';
import { resolvePageComposer } from '@/components/library/issuedDocument/issuedDocumentPageComposers';
import { pageFitRecords } from '@/components/library/issuedDocument/capturePageFitDiagnostics';
import { assertReportPagesFit } from '@/components/library/reportPageIntegrity';
import { pageMeasurement } from '@/components/proposal/export/composition/proposalPageGeometry';
import { proposalPageInventory, sameProposalBoundaries } from '@/components/proposal/export/composition/proposalCompositionInventory';
import { elementLabel, elementIdentifier, unitIdentityOf } from '@/components/proposal/export/composition/paginationFailureDiagnostics';
import { applyPrintHeaderLogoSizing } from '@/components/report/printHeaderLogoSizing';
import { diag } from './exportDiagnostics';
import {
  PRESENTATION_RESET_CSS,
  captureGeometryRecord,
  measurePageLayoutMm,
  normaliseCapturePresentation,
  pageFitFailures,
} from './captureGeometry';

const MM_PER_INCH = 25.4;
const CSS_PX_PER_INCH = 96;
const MM_TO_PX = CSS_PX_PER_INCH / MM_PER_INCH;

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
/** The page margin the report print stylesheets declare. */
export const PAGE_MARGIN_MM = 12;
const CONTENT_WIDTH_MM = A4_WIDTH_MM - PAGE_MARGIN_MM * 2;
const CONTENT_HEIGHT_MM = A4_HEIGHT_MM - PAGE_MARGIN_MM * 2;
/** Sub-millimetre rounding is not a fidelity failure. */
const FIT_TOLERANCE_MM = 2;

/**
 * The paper a composition prints on when it does not declare its own.
 *
 * A report page frame is the printable CONTENT area: the capture document is
 * exactly A4 less the 12mm page margin the report stylesheets declare, and the
 * frame is placed back inside that margin. This is the paper every stored
 * report PDF has always used — it is the default so a report is unchanged.
 *
 * A proposal pack paints the whole A4 sheet itself (its print stylesheet sets
 * `@page { margin: 0 }` and the cover bleeds to the paper edge), so it declares
 * a full-bleed A4 frame and is measured, and stored, at 210 × 297mm.
 */
const DEFAULT_PAGE_FRAME = Object.freeze({
  widthMm: CONTENT_WIDTH_MM,
  heightMm: CONTENT_HEIGHT_MM,
  marginMm: PAGE_MARGIN_MM,
});

function resolvePageFrame(pageFrame) {
  return {
    widthMm: Number(pageFrame?.widthMm) > 0 ? Number(pageFrame.widthMm) : DEFAULT_PAGE_FRAME.widthMm,
    heightMm: Number(pageFrame?.heightMm) > 0 ? Number(pageFrame.heightMm) : DEFAULT_PAGE_FRAME.heightMm,
    marginMm: Number.isFinite(Number(pageFrame?.marginMm)) ? Number(pageFrame.marginMm) : DEFAULT_PAGE_FRAME.marginMm,
  };
}
const RENDER_SCALE = 2;
const CAPTURE_VIEWPORT_HEIGHT_PX = 4000;

function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Print rules apply on screen inside the capture document; screen rules (which
 * hide the print-only compositions) are made inert. Both transforms are global
 * string replacements so a nested media block is handled too.
 */
function transformStylesForCapture(css) {
  return String(css || '')
    .replace(/@media\s+print/gi, '@media all')
    .replace(/@media\s+screen/gi, '@media not all');
}

/** One @import statement, matched so it can be moved to the head of the sheet. */
const IMPORT_STATEMENT = /@import[^;]*;/gi;

/** Every stylesheet the app is rendering right now, captured for the clone. */
export function captureStylesMarkup(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc?.querySelectorAll) return '';
  const blocks = Array.from(doc.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((el) => {
      if (el.tagName === 'STYLE') return transformStylesForCapture(el.textContent || '');
      const href = el.getAttribute('href');
      return href ? `@import url("${escapeHtml(href)}");` : '';
    })
    .filter(Boolean);
  // An @import rule is honoured only while it is among the FIRST rules of the
  // stylesheet it is written in. Joined after another sheet's rules — which is
  // what concatenating every captured stylesheet into one sheet does — the
  // parser drops it, so the fonts and base layers the printed document actually
  // used would never take effect in the capture document and the pack would be
  // measured in a fallback face. The imports are therefore gathered to the head
  // of the captured sheet, in the order they were found; every other rule keeps
  // its own text and its own place.
  const imports = [];
  const rules = [];
  for (const block of blocks) {
    const found = block.match(IMPORT_STATEMENT) || [];
    imports.push(...found.map((statement) => statement.trim()));
    const remainder = block.replace(IMPORT_STATEMENT, '').trim();
    if (remainder) rules.push(remainder);
  }
  return [...imports, ...rules].join('\n');
}

/**
 * The print-only compositions are hidden on screen; in the capture document
 * they are the page, so they are shown explicitly.
 */
const CAPTURE_OVERRIDES = `
  html, body { margin: 0; padding: 0; background: #FFFFFF; }
  .print-only, .client-report-print-only, .proposal-print-portal, .client-report-print-root { display: block !important; }
  .client-report-screen-only, .screen-only, .no-print { display: none !important; }
  /* html2canvas mounts its clone iframe as a body child. The proposal print
     rule hides body children; hiding this iframe collapses every page to zero. */
  body.proposal-export-mode > iframe.html2canvas-container { display: block !important; }
  ${PRESENTATION_RESET_CSS}
`;

function createCaptureFrame(documentHtml, frameWidthMm = CONTENT_WIDTH_MM) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('title', 'Issued document capture');
  // This offscreen render workspace is not a user interaction. Recording every
  // html2canvas clone duplicates the whole report into session replay per page.
  // Keep the visible progress UI and operation telemetry recorded normally.
  frame.classList.add('rr-block');
  frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${frameWidthMm}mm;height:${CAPTURE_VIEWPORT_HEIGHT_PX}px;border:0;background:#FFFFFF;`;
  document.body.appendChild(frame);

  const frameDocument = frame.contentDocument;
  frameDocument.open();
  frameDocument.write(documentHtml);
  frameDocument.close();
  return frame;
}

export function captureDocumentHtml({ nodeHtml, bodyClass, styles }) {
  const baseHref = typeof document !== 'undefined' ? document.baseURI : '';
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<base href="${escapeHtml(baseHref)}">
<style>${styles}</style>
<style>${CAPTURE_OVERRIDES}</style>
</head>
<body class="${escapeHtml(bodyClass)}">${nodeHtml}</body>
</html>`;
}

/** A bounded wait for the frame's own fonts to be ready, whether or not any exist. */
function waitForFrameFonts(win) {
  return new Promise((done) => {
    const ready = win.document?.fonts?.ready;
    if (!ready?.then) {
      done();
      return;
    }
    const timer = setTimeout(done, 4000);
    ready.then(() => {
      clearTimeout(timer);
      done();
    }).catch(() => {
      clearTimeout(timer);
      done();
    });
  });
}

/**
 * The faces the composed pages actually render with, requested explicitly.
 *
 * The capture document is WRITTEN, not navigated, and its stylesheets arrive as
 * one captured sheet whose @import rules the parser must still fetch: the
 * document's own font stylesheet can therefore be in flight when `fonts.ready`
 * first resolves, so nothing is pending, readiness resolves at once, and the
 * pack is measured in a fallback face the designer never printed — and a
 * different face on one row is a different height. The families the pages
 * themselves use are read from those pages and loaded before the fonts are
 * awaited again: the same font-readiness contract the browser composition
 * enforces before it measures. No family is invented, no layout is changed and
 * the wait is bounded.
 */
function loadFrameFaces(win) {
  const scope = win.document;
  const fonts = scope?.fonts;
  const view = scope?.defaultView;
  if (!fonts?.load || !scope?.querySelectorAll || !view?.getComputedStyle) return Promise.resolve();
  const families = new Set();
  const nodes = [
    scope.body,
    ...scope.querySelectorAll('.pp-page h1, .pp-page h2, .pp-page h3, .pp-page p, .pp-page td, .pp-page th, .pp-page figcaption, .pp-page .pp-body'),
  ];
  for (const node of nodes) {
    if (!node) continue;
    const family = view.getComputedStyle(node).fontFamily;
    if (family) families.add(family);
  }
  if (families.size === 0) return Promise.resolve();
  return Promise.all(Array.from(families).map((family) => fonts.load(`16px ${family}`).catch(() => null)));
}

function waitForFrameAssets(frame, ds = 'primary') {
  return new Promise((resolve) => {
    let win = null;
    try {
      win = frame.contentWindow;
    } catch {
      resolve();
      return;
    }

    // The capture document is WRITTEN, not navigated: when this runs, its
    // stylesheets are still parsing, so the @font-face rules they carry do not
    // exist yet and `fonts.ready` resolves at once — measuring the pack in a
    // fallback face the designer never printed, and letting the real face swap in
    // afterwards. The settled document is awaited first, the faces the pages use
    // are then loaded explicitly, and the fonts are awaited again. Every wait is
    // bounded, so a document that never settles falls through to the measurement
    // this capture has always taken.
    const settled = win.document?.readyState === 'complete' || typeof win.addEventListener !== 'function'
      ? Promise.resolve()
      : diag.span('frame_load', () => new Promise((done) => {
        const timer = setTimeout(done, 4000);
        win.addEventListener('load', () => {
          clearTimeout(timer);
          done();
        }, { once: true });
      }), ds);

    settled
      .then(() => diag.span('fonts', async () => {
        await waitForFrameFonts(win);
        await loadFrameFaces(win);
        await waitForFrameFonts(win);
      }, ds))
      .then(() => diag.span('images_load', () => {
        const images = Array.from(win.document?.images || []);
        const pending = images.filter((img) => !img.complete);
        if (pending.length === 0) return Promise.resolve();
        return new Promise((done) => {
          let remaining = pending.length;
          const timer = setTimeout(done, 6000);
          const finish = () => {
            remaining -= 1;
            if (remaining <= 0) {
              clearTimeout(timer);
              done();
            }
          };
          pending.forEach((img) => {
            img.addEventListener('load', finish, { once: true });
            img.addEventListener('error', finish, { once: true });
          });
        });
      }, ds))
      .then(() => {
        // Offscreen iframe animation can be suspended in the Build preview.
        // Assets have settled; layout reads below force the final measurement.
        return diag.span('paint_wait', () => waitForCapturePaint(win), ds).then(resolve);
      })
      .catch(() => resolve());
  });
}

/**
 * The outermost page frames, in document order. A frame nested inside another
 * frame is part of it, not a page of its own; a frame with no rendered size is
 * not a printed page.
 */
function collectPageFrames(scope, pageSelector) {
  const candidates = Array.from(scope.querySelectorAll(pageSelector));
  return candidates.filter((element) => {
    if (candidates.some((other) => other !== element && other.contains(element))) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 1 && rect.height > 1;
  });
}

function round1(value) {
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

/**
 * The element that overran the printable area of one sheet, named the way the
 * export names an element: tag and classes, the origin the compositor stamped on
 * it, and the section it belongs to. Measured here, at the moment of the stop,
 * from the same live page the capture measures — no copy, no caption and no file
 * URL is read into it.
 *
 * @param {Element} page — the sheet that overflowed
 * @param {number} availableMm — the printable height the overflow was measured against
 */
function overflowElementOf(page, availableMm) {
  if (!page?.querySelectorAll) return null;
  const view = page.ownerDocument?.defaultView;
  if (!view) return null;
  const css = view.getComputedStyle(page);
  const number = (value) => parseFloat(value) || 0;
  const rect = page.getBoundingClientRect();
  const contentTop = rect.top + number(css.paddingTop) + number(css.borderTopWidth);
  const limit = contentTop + (Number(availableMm) || 0) * MM_TO_PX;

  let worst = null;
  let bottom = limit;
  for (const node of page.querySelectorAll('*')) {
    if (node.tagName === 'STYLE') continue;
    const nodeBottom = node.getBoundingClientRect().bottom;
    if (nodeBottom > bottom) {
      bottom = nodeBottom;
      worst = node;
    }
  }
  if (!worst) return null;

  const identity = unitIdentityOf(worst);
  return {
    label: elementLabel(worst),
    identifier: elementIdentifier(worst),
    section: identity.sectionType ? { type: identity.sectionType, name: identity.sectionName } : null,
    block: identity.block,
    // How far this element reached past the printable area, and how tall it is.
    overMm: round1((bottom - limit) / MM_TO_PX),
    heightMm: round1((bottom - contentTop) / MM_TO_PX),
  };
}

/**
 * Capture a composition into a PDF blob.
 *
 * @param {Object} params
 * @param {string} params.nodeHtml  the cloned print composition
 * @param {string} params.pageSelector the page frames inside it
 * @param {string} params.bodyClass  the export body class
 * @param {{widthMm: number, heightMm: number, marginMm: number}} [params.pageFrame]
 *   the paper the composition prints on; omitted, the report content-area
 *   default is used, so a report is captured exactly as it always was
 * @param {string} [params.styles] — styles frozen from the document actually printed.
 * @param {Array} [params.compositionInventory] — completed proposal page boundaries;
 *   capture validates them and never makes new page-allocation decisions.
 * @returns {Promise<{blob: Blob, pageCount: number}>}
 */
export function captureCompositionToPdf(input) {
  return withCaptureDeadline((signal, notePage) => captureComposition(input, signal, notePage), 120000, reportGrace(input.bodyClass));
}

async function captureComposition({ retrySnapshot, nodeHtml, pageSelector, bodyClass = '', pageFrame = null, pageComposer = null, styles: completedStyles = null, compositionInventory = null, onProgress = () => {}, captureMode = 'batched', telemetry = null, publishArtwork, onPagesPrepared = null }, signal, notePage) {
  if (!nodeHtml || !pageSelector) {
    throw new Error('The print composition could not be captured.');
  }

  const paper = resolvePageFrame(pageFrame);
  // REPORT-04B: only the Technical Report is summarised in detail; the companion
  // schedule contributes its coarse stages. Diagnostics never change what is captured.
  const ds = bodyClass === 'client-report-printing' ? 'primary' : 'companion';
  const styles = completedStyles ?? diag.spanSync('styles_collect', () => captureStylesMarkup(), ds);
  // The frame is laid out at the paper width the composition prints at, so a
  // frame measures as it does on paper instead of reflowing to a narrower box.
  const isReport = bodyClass === 'client-report-printing';
  const isSchedule = bodyClass === 'speaker-design-export-mode';
  const protectPrintLayout = isReport || isSchedule;
  const frame = diag.spanSync('frame_create', () => createCaptureFrame(captureDocumentHtml({
    nodeHtml, bodyClass, styles: protectPrintLayout ? styles + '\n' + reportFontCSS : styles,
  }), paper.widthMm), ds);
  let localFace;

  // Installed for the duration of this capture only, and always restored.
  let gradientGuard = null;
  let assembly = null;
  let hostProbe;
  const cleanup = () => {
    gradientGuard?.restore();
    gradientGuard = null;
    frame.remove();
  };
  signal.addEventListener('abort', cleanup, { once: true });

  try {
    if (protectPrintLayout) {
      setReportPaper(frame.contentDocument, paper.widthMm);
      // html2canvas paints text on a host canvas, outside the print frame.
      if (typeof FontFace !== 'undefined' && document.fonts) {
        localFace = await diag.span('font_local_face', () => new FontFace('Didact Gothic', reportFontSource).load(), ds);
        document.fonts.add(localFace);
      }
    }
    onProgress({ stage: 'readiness', message: 'Waiting for report fonts and images…' });
    await diag.span('frame_assets', () => waitForFrameAssets(frame, ds), ds, { checkpoint: true });
    onProgress({ stage: 'readiness', message: 'Report fonts and images ready.' });
    signal.throwIfAborted();

    const scope = frame.contentDocument;

    // A report is captured at its canonical, unscaled print geometry. Screen
    // presentation scaling (zoom, a preview transform) on the document, body or
    // report wrappers is cleared in this capture document only, before anything is
    // measured, so a correctly composed page is never read as oversized. Page
    // frames and their contents are never touched. Proposal packs are unchanged.
    const presentationToken = diag.begin('style.presentation', ds);
    const presentation = scope.querySelector('.proposal-print-portal')
      ? null
      : normaliseCapturePresentation(scope, pageSelector);
    diag.end(presentationToken);
    if (!scope.querySelector('.proposal-print-portal')) {
      diag.spanSync('style.rp22_labels', () => centreCapturedRp22Labels(scope), ds);
    }
    if (bodyClass === 'client-report-printing') {
      await diag.span('image_inline', () => inlineSvgCaptureImages(scope, signal, { includeHtmlImages: true }), ds, { checkpoint: true });
    }
    onProgress({ stage: 'readiness', message: 'Capture image references ready.' });

    // Size the Sound Proof logo to the ADI strapline in the CAPTURE document
    // itself — the document html2canvas rasterises — after the frame's fonts
    // and assets have loaded, so the logo and strapline are 1:1 in the stored
    // PDF by construction. Runs before the composer paginates, so page 1 holds
    // the correct header height. No-op when the composition has no print header.
    diag.spanSync('logo_sizing', () => applyPrintHeaderLogoSizing(scope), ds);

    // A content-driven composition pages itself with the SAME composer the
    // printed document used, so the stored copy holds the pages that were
    // printed — one page when the content fits, further pages when it is longer.
    if (isReport) fitReportPlans(scope);
    const composer = resolvePageComposer(pageComposer);
    if (composer) await diag.span('pagination', () => composer(scope, { contentHeightMm: paper.heightMm }), ds, { checkpoint: true });

    // The masthead is stated again from the final laid-out pages: the sizing
    // above runs before pagination so page 1 carries the correct header height,
    // and this pass makes the logo 1:1 with the strapline as those pages are
    // finally laid out. No-op when they already agree.
    diag.spanSync('logo_sizing_final', () => applyPrintHeaderLogoSizing(scope), ds);

    onProgress({ stage: 'readiness', message: 'Report pagination complete.' });
    const collected = await diag.span('geometry_collect', () => collectPageFrames(scope, pageSelector), ds, { checkpoint: true });
    diag.note('pages', collected.length, ds);
    if (collected.length === 0) {
      throw new Error('The print composition carried no printable pages.');
    }

    // Capture is a consumer, never an allocator: these are the actual browser-composed sheets.
    const proposalRoot = scope.querySelector('.proposal-print-portal');
    let pageFit = null;
    if (proposalRoot) {
      if (proposalRoot.dataset.browserComposed !== 'true' || !compositionInventory) {
        throw new Error('Project Library requires the completed browser proposal pages, not an independently paginated copy.');
      }
      const actual = proposalPageInventory(proposalRoot, pageMeasurement);
      if (!sameProposalBoundaries(compositionInventory, actual)) throw new Error('Browser and Library proposal page boundaries or image inventories differ. Storage stopped.');
      // Each sheet is measured here exactly as it was measured when it was composed,
      // with the browser composition's own measurement of the same page read back
      // beside it. Sub-millimetre rounding between two documents is NOT a fidelity
      // failure — the same tolerance this capture already applies to the paper — so a
      // sheet inside it is stored with the overflow recorded, never silently
      // accepted. Past the tolerance, storage stops and the record names the page,
      // the element, the content height, the printable height and the overflow.
      pageFit = pageFitRecords(actual, {
        toleranceMm: FIT_TOLERANCE_MM,
        browserPages: compositionInventory,
      });
      // Compare all original photos and rows before adding PDF-only glyph overlays.
      diag.spanSync('style.rp22_labels', () => centreCapturedRp22Labels(scope), ds);
      await Promise.all([...proposalRoot.querySelectorAll('img[data-rp22-label-image]')].map(img => img.decode()));
      const failed = pageFit.failed[0] || null;
      if (failed) {
        const error = new Error('A completed browser proposal sheet overflowed during Library capture.');
        error.captureDiagnostics = {
          operation: 'proposal_page_overflow',
          paper: `${paper.widthMm}×${paper.heightMm}mm`,
          pageCount: collected.length,
          // The failed sheet first, then every other sheet that measured over, so
          // one reading of the disclosure answers the whole question.
          pageFit: {
            ...pageFit,
            failedPage: {
              ...failed,
              element: overflowElementOf(collected[failed.page - 1], failed.availableMm),
            },
          },
        };
        throw error;
      }
    }
    if(proposalRoot)frameProposalPhotos(proposalRoot);
    const pages = collected;
    // ELEVATION-02: resolve the approved treatment at the final paper scale,
    // including captures before hidden drawings' React effects run.
    await diag.span('artwork_balanced', () => prepareBalancedArtworkPages(pages, paper, signal), ds, { checkpoint: true });

    // REPORT-05B: a report page is never issued with content cut through. The
    // rendered content of every page is measured against its own printable area;
    // a clipped page stops the capture, so no clipped PDF is ever stored.
    if (!proposalRoot && !isSchedule) {
      diag.spanSync('page_integrity', () => {
        try {
          return assertReportPagesFit(pages);
        } catch (error) {
          // The refusal's measurement travels with the export diagnostics to System Health.
          diag.note('fit', error?.captureDiagnostics?.clippedPages, ds);
          throw error;
        }
      }, ds);
    }

    // Judged by the page's LAYOUT size at the unchanged tolerance: genuinely
    // oversized content is still rejected, unintended scaling never is.
    const pageSizes = diag.spanSync('geometry_measure', () => pages.map((page, index) => ({ page: index + 1, ...measurePageLayoutMm(page) })), ds);
    const oversized = pageFitFailures(pageSizes, paper, FIT_TOLERANCE_MM)[0] || null;
    if (oversized) {
      const error = new Error(
        `Page ${oversized.page} does not fit the printed page area (measured ${Math.round(oversized.widthMm)}×${Math.round(oversized.heightMm)}mm on a ${paper.widthMm}×${paper.heightMm}mm sheet).`,
      );
      error.captureDiagnostics = {
        operation: 'page_size_overflow',
        geometry: captureGeometryRecord({ normalisation: presentation, sizes: pageSizes, paper }),
      };
      throw error;
    }

    // A gradient painted on a box that measures nothing has a zero-length
    // gradient line, which html2canvas turns into a non-finite colour stop and
    // the browser throws on — aborting the capture and costing the designer
    // their Project Library copy. Such a box paints nothing, so the degenerate
    // gradient is removed from the capture clone (the document is unchanged),
    // and the guard keeps any other non-finite stop from aborting the capture.
    const degenerateGradients = diag.spanSync('style.gradients', () => neutraliseDegenerateGradients(scope), ds);
    gradientGuard = installCanvasGradientGuard();

    let pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

    // Rasterising the pages, with the three rules that keep a page from costing
    // the designer their Library copy (see compositionPageRaster.js):
    //   - the viewport handed to html2canvas covers the WHOLE composition, never
    //     the hidden capture frame's fixed height, so a page is never cloned into
    //     a viewport shorter than itself;
    //   - each page's render scale is clamped to a pixel budget, so an unusually
    //     tall or wide page is rasterised at a lower but still legible scale
    //     instead of a canvas the browser silently refuses to allocate;
    //   - a page whose own capture still returns no PNG data (`data:,`) is
    //     recovered from ONE raster of the whole composition, cut out at that
    //     page's own measured rectangle — the stored copy stays page-for-page.
    // A page that measures nothing paints nothing, so it is left out.
    const pageContainer = proposalRoot || pages[0]?.parentElement || scope.body || null;
    const viewport = diag.spanSync('geometry_viewport', () => captureViewport(frame, pages), ds);
    const authored = isReport ? diag.spanSync('style.drawings', () => preserveReportDrawingStyles(scope), ds) : null;
    // REPORT-08C.1: the three detailed elevation drawings are prepared ONCE, here,
    // from their own clean approved representation — before the generic document
    // clone exists. Each becomes a completed image in exactly the box it occupied,
    // so the clone below treats it as an image: it never expands its internal SVG
    // styles, never serialises its artwork again and never rasterises it a second
    // time. The drawings are unchanged: same artwork, same dimensions, same
    // annotations, same 3× resolution. A drawing that cannot be prepared keeps its
    // inline SVG and the established in-capture path still sharpens that sheet.
    // A fresh export starts with nothing held; a storage retry of the same export
    // reuses the drawings it already prepared.
    const retry = beginReportRetry(retrySnapshot, pages, signal);
    // REPORT-09B: each sheet's original speaker artwork is kept apart from the page
    // image, so it stays an independent full-resolution image in the PDF.
    let artworkSheets = new Map();
    if (isReport && pages.length >= 3) {
      const prepared = await diag.span('drawing_prepare', () => prepareElevationDrawings(scope, { authored, signal, assets: retry?.drawings, publishArtwork }), ds, { checkpoint: true });
      artworkSheets = prepared.sheets;
    }
    // html2canvas creates a second document. Screen styles can become active
    // again at its viewport size. Clear wrapper scaling again before the
    // renderer reads word positions and draws them with the original fonts.
    const prepareClone = protectPrintLayout ? (doc) => {
      normaliseCapturePresentation(doc, pageSelector);
      if (isReport) prepareReportClone(doc, paper.widthMm, authored);
      else setReportPaper(doc, paper.widthMm);
    } : null;
    if (protectPrintLayout) {
      viewport.width = Math.round(paper.widthMm * MM_TO_PX);
      diag.spanSync('geometry_check', () => { for (const page of pages) checkReportFrame(page); }, ds);
    }
    let preparedPage;
    if (proposalRoot || bodyClass === 'client-report-printing') {
      // html2canvas measures text with an inline baseline probe. Exclude just
      // that probe from the image reset, including on independent retries.
      const probe = scope.createElement('style');
      probe.textContent = 'body > div[style*="visibility: hidden"] > img[width="1"][height="1"] {display:inline !important;max-width:none !important}';
      scope.head.appendChild(probe);
      // Independent html2canvas retries measure in the host document.
      hostProbe = probe.cloneNode(true);
      document.head.appendChild(hostProbe);
      if (!proposalRoot && pages.length >= 3) {
        try {
          preparedPage = await diag.span('clone_prepare', async () => {
            const { prepareReportPages } = await import('./preparedReportRaster.js');
            return prepareReportPages(scope, pages, viewport, prepareClone, checkReportFrame);
          }, ds, { checkpoint: true });
        } catch (error) {
          console.warn('Using independent report page capture', error.message);
        }
      }
    }
    // REPORT-06.2: the three detailed drawing sheets (front, left and right
    // elevations) are captured at a higher scale, because they are the only
    // sheets carrying fine technical line work at true installed dimensions.
    // Every other sheet keeps the report's base scale. The higher scale still
    // passes through the pixel budget below.
    const scaleOf = (element) => pageCaptureScale(element, RENDER_SCALE);
    if (bodyClass === 'client-report-printing' && pages.length >= 3 && typeof Worker !== 'undefined') {
      assembly = startReportAssembly(paper, signal);
    }

    telemetry?.beginCapture();
    const { rasters: pageRasters, diagnostics: resilience } = await collectPageRasters({
      pages,
      signal,
      batchSize: captureMode === 'sequential' ? 1 : 2,
      rasterPage: async (page, index) => {
        // The first page is where an unusually long pause is most informative, so its
        // start is sent (once, bounded) before the heavy clone and raster work begins.
        const rasterToken = index === 0 ? await diag.checkpoint('raster_first', ds) : diag.begin('raster_next', ds);
        try {
        onProgress({ stage: 'capture', message: `Capturing report page ${index + 1} of ${pages.length}…` });
        const pageStart = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const scale = scaleOf(page);
        const signature = retry ? [scale, page.offsetWidth, page.offsetHeight, page.outerHTML].join('|') : null;
        const previous = retry?.get(index, signature);
        if (previous) {
          assembly?.push(index, previous);
          notePage(pages.length);
          telemetry?.recordPage(index + 1, 0);
          return previous;
        }
        const { canvas, dataUrl } = await rasterisePage(page, {
          pageNumber: index + 1,
          pageSelector,
          preparedPage,
          onclone: prepareClone ? async (doc, copy) => {
            prepareClone(doc);
            // REPORT-07B.2: a drawing sheet is captured from its own rasterised
            // line work at this page's scale; every other sheet is unchanged.
            await rasteriseDrawingPage(page, copy, scale);
            checkReportFrame(copy, page);
          } : undefined,
          scale,
          windowWidth: viewport.width,
          windowHeight: viewport.height,
        });
        const raster = { dataUrl, width: canvas.width, height: canvas.height, scale };
        raster.artwork = pageArtwork(artworkSheets, page, raster);
        // The encoded PNG is retained; release its GPU/bitmap allocation now.
        canvas.width = 0;
        canvas.height = 0;
        const pageEnd = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        telemetry?.recordPage(index + 1, pageEnd - pageStart);
        diag.pageDone(index + 1, pageEnd - pageStart, ds);
        notePage(pages.length);
        retry?.put(index, signature, raster);
        assembly?.push(index, raster);
        if (index === 0) diag.progress('first_raster_done', ds);
        return raster;
        } finally {
          diag.end(rasterToken);
        }
      },
      rasterAll: (unresolvedIndices) => rasteriseCompositionPages(pageContainer, pages, {
        unresolvedIndices,
        onclone: prepareClone ? (doc) => {
          prepareClone(doc);
          const copies = collectPageFrames(doc, pageSelector);
          if (copies.length !== pages.length) throw new Error('Report recovery page count changed');
          copies.forEach((copy, index) => checkReportFrame(copy, pages[index]));
        } : undefined,
        scale: scaleOf(pageContainer || pages[0]),
        windowWidth: viewport.width,
        windowHeight: viewport.height,
      }),
    });
    telemetry?.endCapture();

    signal.throwIfAborted();
    if ((proposalRoot || protectPrintLayout) && pageRasters.some((raster) => !raster)) {
      const failure = new Error('The PDF could not be captured page-for-page. No incomplete copy was stored.');
      failure.captureDiagnostics = { operation: proposalRoot ? 'proposal_incomplete_capture' : isSchedule ? 'speaker_design_incomplete_capture' : 'report_incomplete_capture', resilience };
      throw failure;
    }
    // A page recovered from the whole-composition raster carries its artwork too.
    pageRasters.forEach((raster, index) => {
      if (raster && !raster.artwork) raster.artwork = pageArtwork(artworkSheets, pages[index], raster);
    });
    // REPORT-09B.2: read-only copy for the elevation proof. No report passes it.
    onPagesPrepared?.(pageRasters.slice(), paper);
    onProgress({ stage: 'assemble', message: `Assembling PDF (${pageRasters.length} pages)…` });
    telemetry?.beginAssembly();
    const assemblyStart = performance.now();
    const assembled = await assembly?.finish(pageRasters);
    signal.throwIfAborted();
    let pageCount = assembled ? pageRasters.length : 0;
    let artworkMs = assembly?.artworkMs() ?? null;
    if (!assembled) {
      let local;
      try {
        local = await assembleReportPages(pdf, pageRasters, paper, signal);
      } catch (error) {
        if (!error?.reportArtwork) throw error;
        // The artwork could not be embedded. Every affected sheet is prepared again
        // as one complete drawing, so a cabinet is never missing.
        const affected = pages.map((page, index) => index)
          .filter((index) => pageRasters[index]?.artwork && restoreCompleteDrawings(artworkSheets, pages[index]));
        const restored = affected.length;
        await prepareElevationDrawings(scope, { authored, signal, publishArtwork: false });
        for (const index of affected) {
          const page = pages[index];
          const scale = scaleOf(page);
          const { canvas, dataUrl } = await rasterisePage(page, {
            pageNumber: index + 1,
            pageSelector,
            onclone: async (doc, copy) => {
              prepareClone(doc);
              await rasteriseDrawingPage(page, copy, scale);
              checkReportFrame(copy, page);
            },
            scale,
            windowWidth: viewport.width,
            windowHeight: viewport.height,
          });
          pageRasters[index] = { dataUrl, width: canvas.width, height: canvas.height, scale };
          canvas.width = 0;
          canvas.height = 0;
        }
        signal.throwIfAborted();
        diag.note('artwork', { ok: artworkSheets.size, sfb: restored, why: { embed_failed: restored } }, ds);
        pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
        local = await assembleReportPages(pdf, pageRasters, paper, signal);
      }
      pageCount = local.pageCount;
      artworkMs = local.artworkMs;
    }
    if (isReport) diag.note('artwork', { emb: artworkMs, asm: performance.now() - assemblyStart }, ds);

    // THE DOCUMENT IS THE PDF; the page images above are how its sheets are
    // painted. A composition whose every sheet failed to paint is therefore NOT a
    // missing document: the SAME composed pages are rendered as text — no raster,
    // no invented sheet, the document's own wording on its own sheets — and named
    // as a copy without page images. Storage is never refused for want of a
    // preview, and the preview is never allowed to decide whether a document
    // exists.
    const rendering = pageCount === 0 ? PDF_RENDERING.TEXT_VECTOR : PDF_RENDERING.PAGE_IMAGE;
    let textRender = null;
    if (rendering === PDF_RENDERING.TEXT_VECTOR) {
      textRender = renderTextPagesToPdf(pdf, pages, paper);
      pageCount = textRender.pageCount;
    }

    // THE BYTES ARE THE DOCUMENT, and they are verified here — before anything is
    // uploaded or recorded. The check is only what makes a file a document: the
    // value exists, its byte length is greater than zero, and it is a PDF. A
    // preview, a thumbnail, a canvas dimension, a page screenshot and a page
    // count are NOT part of this check and never block storage.
    const blob = assembled || pdf.output('blob');
    telemetry?.endAssembly();
    const artifact = await assertPdfArtifact(blob);
    if (isReport) diag.note('artwork', { kb: artifact.byteLength / 1024 }, ds);
    retry?.complete();

    return {
      blob,
      pageCount,
      // How this copy's pages were rendered, what its page preview is, and the
      // verified size of the stored document.
      rendering,
      previewStatus: resilience?.previewStatus || null,
      artifactBytes: artifact.byteLength,
      // What the capture had to sanitise, so a storage failure can name it.
      captureDiagnostics: {
        assemblyMethod: assembled ? 'worker' : 'local',
        degenerateGradients,
        rendering,
        previewStatus: resilience?.previewStatus || null,
        artifactBytes: artifact.byteLength,
        // What the text render produced, where it was the only path available.
        textRender,
        // How the pages were rasterised: what was recovered from the whole-
        // composition fallback, what measured nothing, the scale each page used.
        resilience,
        sanitisedStops: gradientGuard ? gradientGuard.sanitisedStops() : [],
        // Continuation pages created for content taller than one sheet.
        continuations: pages.filter((page) => page.classList.contains('pp-page--continuation')).length,
        // A sheet that measured over its printable area by no more than the
        // tolerance the paper itself is judged by: stored, and said so.
        pageFit: pageFit && pageFit.tolerated.length > 0
          ? { toleranceMm: pageFit.toleranceMm, tolerated: pageFit.tolerated }
          : null,
        // Present only when screen scaling had to be cleared from the capture document.
        geometry: presentation && presentation.cleared > 0
          ? captureGeometryRecord({ normalisation: presentation, sizes: pageSizes, paper })
          : null,
      },
    };
  } finally {
    if (localFace) document.fonts.delete(localFace);
    hostProbe?.remove();
    assembly?.cancel();
    signal.removeEventListener('abort', cleanup);
    if (gradientGuard) {
      try {
        gradientGuard.restore();
      } catch {
        // The canvas API is already unguarded.
      }
    }
    try {
      frame.remove();
    } catch {
      // The frame is already gone.
    }
  }
}

export default captureCompositionToPdf;