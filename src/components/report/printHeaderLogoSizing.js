/**
 * applyPrintHeaderLogoSizing
 * --------------------------
 * Sizes the Sound Proof logo in every report print header so its rendered width
 * exactly matches the FIRST strapline ("Professional Home Cinema Engineering")
 * — preserving the logo's fixed aspect ratio — measured in the document that
 * will actually be printed.
 *
 * Why this exists: the on-screen hook (`useStraplineLogoWidth`) measures the
 * strapline in the APP document and bakes a pixel width into the logo's inline
 * style, which must then survive the `outerHTML` clone into the print document
 * and still match that document's own render. That chain is fragile: the print
 * masthead is `display: none` on screen, so the hook measures an off-screen
 * clone, and a measurement taken before the masthead's own stylesheet applies
 * reads the document's default type size instead of the strapline's — baking a
 * logo noticeably wider than the line it is meant to match.
 *
 * This runs at print time, in the print document's own document (or, for the
 * in-place path, the app document), AFTER the shared print-readiness authority
 * has loaded the web fonts and measured a stable layout. It measures the exact
 * strapline `<span>` that will be printed and sets the logo to that width, so
 * the logo and strapline are 1:1 in the PDF by construction, and a stale baked
 * width from the app document can never reach the output.
 *
 * Every print header in the document is sized: a composition can hold more than
 * one (a report and an appended document), and sizing only the first would
 * leave the header that is actually printed untouched.
 *
 * Pure DOM helper: no React, no state, no calculations. Presentation only.
 */
import { REPORT_PRINT_HEADER } from './reportPrintHeader';

/**
 * Measure an element's true LAYOUT width. `offsetWidth` is used first because it
 * is the width the document lays the element out at, whatever presentation
 * scaling (a preview transform, a zoom) is applied to an ancestor — the print
 * document lays the strapline out at its canonical width. When the element (or
 * an ancestor) is `display: none`, both readings are 0, so an off-screen clone
 * whose computed font metrics are copied from the original is measured instead.
 */
function measureElementWidth(doc, el) {
  if (!el) return 0;
  if (el.offsetWidth > 0) return el.offsetWidth;
  const rect = el.getBoundingClientRect();
  if (rect.width > 0) return rect.width;
  if (!doc.body || !doc.defaultView) return 0;
  const view = doc.defaultView;
  const cs = view.getComputedStyle(el);
  const clone = el.cloneNode(true);
  const s = clone.style;
  s.fontFamily = cs.fontFamily;
  s.fontSize = cs.fontSize;
  s.fontWeight = cs.fontWeight;
  s.letterSpacing = cs.letterSpacing;
  s.textTransform = cs.textTransform;
  s.whiteSpace = cs.whiteSpace || 'nowrap';
  s.display = 'inline-block';
  s.position = 'absolute';
  s.left = '-9999px';
  s.top = '0';
  s.visibility = 'hidden';
  doc.body.appendChild(clone);
  const w = clone.offsetWidth;
  doc.body.removeChild(clone);
  return w > 0 ? w : 0;
}

/**
 * Measure each print header's first strapline in `doc` and set its logo to that
 * width exactly (height kept proportional via the logo's fixed aspect ratio).
 * Returns true when at least one logo was sized.
 *
 * @param {Document} doc - the document that will be printed (the print window's
 *   own document for the window path, or the app document for the in-place
 *   path)
 */
export function applyPrintHeaderLogoSizing(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return false;
  const headers = Array.from(doc.querySelectorAll('.sound-proof-print-header'));
  if (headers.length === 0) return false;

  const aspect = REPORT_PRINT_HEADER.logoAspectRatio || (1024 / 480);
  let sized = false;

  for (const header of headers) {
    const logo = Array.from(header.children).find((c) => c.tagName === 'IMG');
    if (!logo) continue;

    // The FIRST strapline ("Professional Home Cinema Engineering") is the
    // branding block's width authority and the line the logo must match; the
    // second line sits smaller beneath it. Its inline `<span>` is
    // `display: inline-block; white-space: nowrap`, so it shrink-wraps to the
    // text — that span's width is the target. `querySelector` returns the first
    // strapline in document order, which is the first line.
    const firstLine = header.querySelector('.sound-proof-print-header__strapline');
    const span = firstLine ? firstLine.querySelector('span') : null;
    const width = measureElementWidth(doc, span);
    if (!width || !Number.isFinite(width) || width <= 0) continue;

    // This document's own layout replaces any width baked by the app document.
    logo.style.width = `${width}px`;
    logo.style.height = `${width / aspect}px`;
    logo.style.maxWidth = 'none';
    sized = true;
  }

  return sized;
}