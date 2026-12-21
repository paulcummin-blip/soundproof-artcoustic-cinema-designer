/**
 * drawingCaptureRaster.js
 * -----------------------
 * REPORT-07B.2. The targeted capture correction for the three detailed drawing
 * sheets (front, left and right elevations).
 *
 * The renderer used for the report raster serialises every inline `<svg>` into an
 * image at the element's LAYOUT size, then draws that bitmap into the page canvas
 * at the capture scale. The drawing's line work is therefore rasterised once at
 * layout resolution and then enlarged, which is why raising the page's capture
 * scale alone never added drawing detail: it enlarged the same layout-resolution
 * bitmap. (See html2canvas SVGElementContainer, which sets the cloned SVG's width
 * and height to the element's layout bounds before serialising it.)
 *
 * The correction is local to the capture clone and to those three pages:
 *
 *   · the drawing's own inline SVG is rasterised here at the capture scale, using
 *     the technique the plan capture has always used (serialise → blob → image →
 *     canvas), so the drawing itself carries the extra pixels;
 *   · it is then put back into the clone as an image of exactly the same layout
 *     box, which the renderer draws one-to-one instead of enlarging it.
 *
 * Nothing about the drawing changes: the same SVG, the same geometry, the same
 * installed dimensions, the same artwork, the same annotations and the same page
 * layout are captured. Every other sheet of the report, and the whole document
 * outside the capture clone, are untouched. A drawing that cannot be rasterised
 * is left exactly as it was, so the established capture path always still runs.
 *
 * Pure DOM module: no React, no document writes outside the clone it is given.
 */

import {
  drawingRasterPixels,
  isHighResolutionPage,
  HIGH_RESOLUTION_CAPTURE_SCALE,
} from './reportCaptureResolution.js';

/** The SVG drawn at the given pixel size, as a PNG data URL. */
async function rasteriseSvgToDataUrl(svg, widthPx, heightPx) {
  const clone = svg.cloneNode(true);
  clone.setAttribute('width', String(widthPx));
  clone.setAttribute('height', String(heightPx));
  if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const markup = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Drawing could not be rasterised.'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Drawing raster canvas unavailable.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, widthPx, heightPx);
    context.drawImage(image, 0, 0, widthPx, heightPx);
    const dataUrl = canvas.toDataURL('image/png');
    canvas.width = 0;
    canvas.height = 0;
    return dataUrl;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Rasterise one drawing page inside the capture clone.
 *
 * @param {Element} sourcePage  the live page, measured for each drawing's box
 * @param {Element} clonedPage  the same page inside the capture clone
 * @param {number} [scale]      the page's capture scale
 * @returns {Promise<number>}   how many drawings were replaced
 */
export async function rasteriseDrawingPage(sourcePage, clonedPage, scale = HIGH_RESOLUTION_CAPTURE_SCALE) {
  if (!sourcePage || !clonedPage) return 0;
  if (!isHighResolutionPage(sourcePage)) return 0;
  const sourceDrawings = Array.from(sourcePage.querySelectorAll('svg'));
  const clonedDrawings = Array.from(clonedPage.querySelectorAll('svg'));
  if (sourceDrawings.length === 0 || sourceDrawings.length !== clonedDrawings.length) return 0;

  const factor = Number(scale) > 1 ? Number(scale) : HIGH_RESOLUTION_CAPTURE_SCALE;
  const doc = clonedPage.ownerDocument;

  /** Replace one drawing with an image of its own raster, in the same box. */
  async function replaceDrawing(source, clone) {
    if (!source || !clone || clone.isConnected === false) return false;
    const box = source.getBoundingClientRect();
    const width = Math.round(box.width);
    const height = Math.round(box.height);
    // REPORT-08C.1: the raster size comes from the shared resolution authority, so
    // a drawing prepared ahead of the page capture and one rasterised here are
    // always drawn at exactly the same pixel size.
    const raster = drawingRasterPixels({ widthPx: width, heightPx: height }, factor);
    if (!raster) return false;
    try {
      const dataUrl = await rasteriseSvgToDataUrl(clone, raster.width, raster.height);
      const image = doc.createElement('img');
      image.setAttribute('src', dataUrl);
      const className = clone.getAttribute('class');
      if (className) image.setAttribute('class', className);
      image.setAttribute('width', String(width));
      image.setAttribute('height', String(height));
      // The same box the drawing occupied, so the page layout cannot move.
      image.style.width = `${width}px`;
      image.style.height = `${height}px`;
      image.style.maxWidth = 'none';
      clone.replaceWith(image);
      return true;
    } catch {
      // The drawing keeps its original inline SVG, so the established capture
      // path still produces the sheet exactly as it does today.
      return false;
    }
  }

  // REPORT-08A. A drawing sheet is ONE drawing: the elevation `<svg>`, with the
  // speaker faces drawn inside it as nested `<svg>` artwork. Rasterising a nested
  // drawing on its own produced an image that was discarded the moment its parent
  // was replaced — the node was already detached, so `replaceWith` did nothing —
  // yet the serialise, decode, canvas and PNG-encode cost was paid in full for
  // every one of them. Only the outermost drawings are rasterised now. The pixels
  // are identical: the outer drawing already contains everything inside it.
  const roots = [];
  const nested = [];
  for (let index = 0; index < sourceDrawings.length; index += 1) {
    const source = sourceDrawings[index];
    const clone = clonedDrawings[index];
    if (!source || !clone) continue;
    (source.ownerSVGElement || clone.ownerSVGElement ? nested : roots).push([source, clone]);
  }

  let replaced = 0;
  let rootFailed = false;
  for (const [source, clone] of roots) {
    if (await replaceDrawing(source, clone)) replaced += 1;
    else rootFailed = true;
  }
  // Only when an outer drawing could not be rasterised does the established
  // fallback need its nested artwork: the outer SVG is still in the clone, so
  // replacing the drawings inside it still sharpens the sheet.
  if (rootFailed) {
    for (const [source, clone] of nested) {
      if (await replaceDrawing(source, clone)) replaced += 1;
    }
  }
  return replaced;
}

export default rasteriseDrawingPage;