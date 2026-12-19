/**
 * pageFitEvidence.js
 * ------------------
 * REPORT-05B.1. The page-fit measurement of a refused export, in the compact,
 * content-free form System Health stores: the page, the direction, how far the
 * content ran over (in tenths of a millimetre), and the NAMES of the elements
 * involved (tag and first classes only, never any report copy).
 *
 *   compactFit(clippedPages)  the whitelisted summary sent with the export diagnostics
 *   describeFit(fit)          the one-sentence statement kept on the operation record
 *
 * Pure: no DOM, no network.
 */

const tenths = (mm) => Math.round((Number(mm) || 0) * 10);
const name = (value) => String(value || '').slice(0, 80);

/** @param {Array} clipped the clippedPages of a refused assertReportPagesFit */
export function compactFit(clipped) {
  return (Array.isArray(clipped) ? clipped : []).slice(0, 3).map((entry) => ({
    pg: Math.round(Number(entry?.page) || 0),
    dir: String(entry?.direction || '').slice(0, 12),
    v10: tenths(entry?.overflowMm),
    h10: tenths(entry?.overflowRightMm),
    el: name(entry?.element),
    rel: name(entry?.rightElement),
    blk: name(entry?.block),
    rblk: name(entry?.rightBlock),
    re10: tenths(entry?.rightEdgeMm),
    fw10: tenths(entry?.frameWidthMm),
    fh10: tenths(entry?.frameHeightMm),
  })).filter((entry) => entry.pg > 0);
}

const mm = (value10) => `${(Number(value10) / 10).toFixed(1)} mm`;

/** One sentence for the first one or two refused pages, or '' when there is none. */
export function describeFit(fit) {
  const entries = (Array.isArray(fit) ? fit : []).slice(0, 2);
  return entries.map((entry) => {
    const foot = Number(entry.v10) > 0 ? `${mm(entry.v10)} past the foot` : null;
    const edge = Number(entry.h10) > 0 ? `${mm(entry.h10)} past the right edge` : null;
    const measured = [foot, edge].filter(Boolean).join(' and ');
    return measured ? `Page ${entry.pg} content ran ${measured}.` : `Page ${entry.pg} did not fit its page area.`;
  }).join(' ');
}