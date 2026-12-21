/**
 * reportCaptureResolution.js
 * --------------------------
 * REPORT-06.2. The capture resolution of the report's DETAILED DRAWING pages.
 *
 * What is being corrected, and why it is a local decision:
 *
 *   Every sheet of a report is rasterised once, at the composition's preferred
 *   scale (2×), and that raster is the PDF page. For a page of text and tables
 *   that is comfortably enough. For the front, left and right elevations it is
 *   not: those three pages are the only sheets that carry a fine-lined technical
 *   drawing — cabinet outlines, driver circles, bolts, dimension lines and
 *   leader annotations — drawn as inline SVG at true installed dimensions. A
 *   stroke that is a fraction of a millimetre wide, and a speaker face that
 *   occupies a few millimetres of the sheet, are the smallest marks in the whole
 *   document, so they are the first to soften at a given raster resolution.
 *
 *   The renderer draws that inline SVG into the page canvas through the canvas
 *   transform, so the drawing is rasterised at the page's own scale: raising the
 *   scale raises the real detail in the drawing rather than enlarging a
 *   pre-rasterised copy of it. The embedded speaker artwork is sampled from the
 *   original full-resolution product file at that same size.
 *
 * So exactly these three sheets are captured at a higher scale, and every other
 * sheet of the report keeps the scale it has always had. Nothing about the
 * drawing changes: the same geometry, the same installed dimensions, the same
 * cabinet orientation, the same speaker positions, the same annotations and the
 * same page layout are captured — only at more pixels.
 *
 * The scale is still passed through the capture's own pixel budget (see
 * compositionPageRaster.js), so an unusually large sheet can never ask for a
 * canvas the browser refuses to allocate. Pure module: no React, no DOM writes.
 */

/** The detailed drawing sheets, by the page ids the report composition gives them. */
export const HIGH_RESOLUTION_PAGE_IDS = Object.freeze([
  'pdf-elevation-front',
  'pdf-elevation-left',
  'pdf-elevation-right',
]);

/**
 * The scale those sheets are captured at. 3× is the smallest step above the
 * report's 2× base that resolves the drawings' fine line work at reading size,
 * and it keeps an A4 sheet inside the capture pixel budget.
 */
export const HIGH_RESOLUTION_CAPTURE_SCALE = 3;

/**
 * A single drawing's raster is never larger than this on its longer edge, whatever
 * the sheet's capture scale asks for. It is the drawing's own pixel budget, and it
 * is shared by every path that rasterises a detailed drawing.
 */
export const MAX_DRAWING_RASTER_PX = 3200;

/**
 * Whether this composition page is one of the detailed drawing sheets. Matched
 * on the page's own id, which the report composition sets, so the decision can
 * never be made by a stylesheet class that another page happens to share.
 */
export function isHighResolutionPage(element) {
  const id = element?.id || '';
  return HIGH_RESOLUTION_PAGE_IDS.includes(id);
}

/**
 * REPORT-08C.1. A single drawing's raster size, at the drawing sheet's capture
 * scale. This is the ONE place that decides how many pixels a detailed elevation
 * is drawn at, so a drawing prepared ahead of the page capture and a drawing
 * rasterised inside it can never disagree about resolution.
 *
 * The layout box is the drawing's own rendered size, and the scale is bounded so
 * an unusually large sheet can never ask for a canvas the browser refuses.
 * Returns null when the box measures nothing (nothing to draw) or when the bound
 * would leave the drawing at or below layout resolution.
 */
export function drawingRasterPixels({ widthPx = 0, heightPx = 0 } = {}, scale = HIGH_RESOLUTION_CAPTURE_SCALE) {
  const width = Math.round(Number(widthPx) || 0);
  const height = Math.round(Number(heightPx) || 0);
  if (!(width > 8 && height > 8)) return null;
  const factor = Number(scale) > 1 ? Number(scale) : HIGH_RESOLUTION_CAPTURE_SCALE;
  const bounded = Math.min(factor, MAX_DRAWING_RASTER_PX / Math.max(width, height));
  if (!(bounded > 1)) return null;
  return { width: Math.round(width * bounded), height: Math.round(height * bounded), scale: bounded };
}

/** The capture scale for one page: the higher scale on a drawing sheet, the base scale everywhere else. */
export function captureScaleForPage(element, baseScale) {
  const base = Number(baseScale) > 0 ? Number(baseScale) : 2;
  return isHighResolutionPage(element)
    ? Math.max(base, HIGH_RESOLUTION_CAPTURE_SCALE)
    : base;
}

export default captureScaleForPage;