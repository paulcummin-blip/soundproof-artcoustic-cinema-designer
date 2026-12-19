/**
 * reportPageIntegrity.js
 * ----------------------
 * REPORT-05B. A report page must never be issued with content cut through.
 *
 * A report page frame is a fixed A4 box that hides whatever runs past its foot,
 * so an overfull page used to export silently clipped: the frame itself always
 * measured exactly one page, and the page-size check could not see the cut. This
 * module measures the ACTUAL RENDERED CONTENT against the frame's printable area:
 * every visible text, image and drawing element is read through its real layout
 * rectangle, clamped by any container that deliberately crops it, and compared
 * with the frame's own edge.
 *
 * Two uses, one measurement:
 *   - planContinuation()  decides, from measured unit bottoms, which COMPLETE
 *                         sections move to a continuation page (no content is
 *                         ever split, shrunk or re-sized to make it fit);
 *   - assertReportPagesFit() refuses to issue a document in which any page still
 *                         carries content past its printable area.
 *
 * The measurement reads standard element properties only, so it runs against any
 * element-like object. Pure apart from those reads: nothing is modified.
 */

export const CSS_PX_PER_MM = 96 / 25.4;

/** Sub-millimetre layout rounding is not a cut; anything beyond it is. */
export const CLIP_TOLERANCE_MM = 0.8;

/** Clearance kept between the last section and the foot of a page. */
export const PAGE_FOOT_CLEARANCE_MM = 2;

const LEAF_TAGS = new Set(['img', 'svg', 'canvas', 'video']);

function round1(value) {
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

/**
 * The first unit that must move to a continuation page, or -1 when the page
 * holds everything (or cannot be divided).
 *
 * A unit moves only whole. A unit marked keep-with-next never ends a page (its
 * heading travels with what it introduces), and the first unit of a page is never
 * moved away from the page's own heading: a single section taller than a page
 * cannot be divided, so it is left for the integrity check to refuse.
 *
 * @param {Array<{bottom: number, keepWithNext?: boolean}>} units measured, in order
 * @param {number} limit the lowest permitted bottom, in the same units
 */
export function planContinuation(units, limit) {
  const list = Array.isArray(units) ? units : [];
  let first = list.findIndex((unit) => Number(unit?.bottom) > limit);
  if (first <= 0) return -1;
  while (first > 0 && list[first - 1]?.keepWithNext) first -= 1;
  return first <= 0 ? -1 : first;
}

/** The pages (1-based) whose content runs past the printable area, from measured overflow. */
export function clippedPages(measurements, toleranceMm = CLIP_TOLERANCE_MM) {
  return (Array.isArray(measurements) ? measurements : [])
    .map((entry, index) => ({ page: index + 1, ...entry }))
    .filter((entry) => Number(entry.overflowMm) > toleranceMm || Number(entry.overflowRightMm) > toleranceMm);
}

function styleOf(element, win, cache) {
  if (cache.has(element)) return cache.get(element);
  let style = null;
  try { style = win?.getComputedStyle?.(element) || null; } catch { style = null; }
  cache.set(element, style);
  return style;
}

const clips = (style) => {
  if (!style) return false;
  return [style.overflow, style.overflowX, style.overflowY]
    .some((value) => value && value !== 'visible');
};

function hasOwnText(element) {
  return Array.from(element.childNodes || []).some((node) => node.nodeType === 3 && String(node.textContent || '').trim());
}

/** The rectangle of an element that is actually painted: its own box cropped by every cropping container up to the frame. */
function paintedRect(element, frame, win, cache) {
  const own = element.getBoundingClientRect();
  let { top, bottom, left, right } = own;
  for (let node = element.parentElement; node && node !== frame; node = node.parentElement) {
    if (!clips(styleOf(node, win, cache))) continue;
    const box = node.getBoundingClientRect();
    top = Math.max(top, box.top);
    bottom = Math.min(bottom, box.bottom);
    left = Math.max(left, box.left);
    right = Math.min(right, box.right);
  }
  return bottom - top > 0.5 && right - left > 0.5 ? { top, bottom, left, right } : null;
}

/**
 * How far one page's rendered content runs past its printable area.
 *
 * @param {Element} frame the page frame
 * @returns {{overflowMm: number, overflowRightMm: number, element: string|null}}
 */
export function measurePageContent(frame) {
  const win = frame?.ownerDocument?.defaultView || null;
  const cache = new Map();
  const edge = frame.getBoundingClientRect();
  let overflow = 0;
  let overflowRight = 0;
  let culprit = null;

  for (const element of Array.from(frame.querySelectorAll('*'))) {
    const tag = String(element.tagName || '').toLowerCase();
    if (element.closest?.('svg') && tag !== 'svg') continue;
    const leaf = LEAF_TAGS.has(tag) || element.childElementCount === 0 || hasOwnText(element);
    if (!leaf) continue;
    const style = styleOf(element, win, cache);
    if (style && style.visibility === 'hidden') continue;
    const rect = paintedRect(element, frame, win, cache);
    if (!rect) continue;
    const below = rect.bottom - edge.bottom;
    const beyond = rect.right - edge.right;
    if (below > overflow) {
      overflow = below;
      culprit = element;
    }
    if (beyond > overflowRight) overflowRight = beyond;
  }

  return {
    overflowMm: round1(Math.max(0, overflow) / CSS_PX_PER_MM) || 0,
    overflowRightMm: round1(Math.max(0, overflowRight) / CSS_PX_PER_MM) || 0,
    element: culprit
      ? `${String(culprit.tagName || '').toLowerCase()}${typeof culprit.className === 'string' && culprit.className.trim() ? `.${culprit.className.trim().split(/\s+/)[0]}` : ''}`
      : null,
  };
}

/**
 * Refuses to issue a document in which any page is clipped. The thrown error
 * names the page and how far its content ran over, and carries the same
 * diagnostics record the capture's other page-fit refusals carry.
 *
 * @param {Element[]} pages the page frames of the composition, in order
 */
export function assertReportPagesFit(pages, { toleranceMm = CLIP_TOLERANCE_MM } = {}) {
  const measured = (pages || []).map((page) => measurePageContent(page));
  const clipped = clippedPages(measured, toleranceMm);
  if (clipped.length === 0) return { pages: measured.length };
  const first = clipped[0];
  const error = new Error(
    `Page ${first.page} of the report does not fit its printed page area (content runs ${first.overflowMm} mm past the foot of the page). The report was not issued.`,
  );
  error.captureDiagnostics = {
    operation: 'report_page_clipped',
    pageCount: measured.length,
    clippedPages: clipped.slice(0, 8).map(({ page, overflowMm, overflowRightMm, element }) => ({ page, overflowMm, overflowRightMm, element })),
  };
  throw error;
}

export default assertReportPagesFit;