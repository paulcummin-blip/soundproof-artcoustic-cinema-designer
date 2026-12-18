// Keep the html2canvas 1.4.1 internals behind a lazy, optional adapter.
// One detached print frame owns this clone and its image and font caches.
// Nothing survives frame disposal or crosses generation boundaries.
import { Context } from 'html2canvas/dist/lib/core/context.js';
import { CacheStorage } from 'html2canvas/dist/lib/core/cache-storage.js';
import { Bounds, parseBounds } from 'html2canvas/dist/lib/css/layout/bounds.js';
// Initialise the node parser before CanvasRenderer, matching the library entry point (circular CommonJS dependency).
import { parseTree } from 'html2canvas/dist/lib/dom/node-parser.js';
import { CanvasRenderer } from 'html2canvas/dist/lib/render/canvas/canvas-renderer.js';
import { DocumentCloner } from 'html2canvas/dist/lib/dom/document-cloner.js';
import { FontMetrics } from 'html2canvas/dist/lib/render/font-metrics.js';

export async function prepareReportPages(scope, pages, viewport, prepareClone, checkFrame) {
  CacheStorage.setContext(window);
  const bounds = new Bounds(0, 0, viewport.width, viewport.height);
  const context = new Context({ logging: false, allowTaint: false, useCORS: true, imageTimeout: 15000 }, bounds);
  let cloner;
  try {
    pages.forEach((page, i) => page.setAttribute('data-raster-sheet', String(i)));
    cloner = new DocumentCloner(context, scope.body, { allowTaint: false, inlineImages: false, copyStyles: false });
  } finally {
    pages.forEach(page => page.removeAttribute('data-raster-sheet'));
  }
  const frame = await cloner.toIFrame(scope, bounds);
  const doc = frame.contentDocument;
  prepareClone?.(doc);
  const metrics = new FontMetrics(doc);
  const sheets = pages.map((page, index) => {
    const copy = doc.querySelector(`[data-raster-sheet="${index}"]`);
    if (!copy || copy.offsetWidth !== page.offsetWidth || copy.offsetHeight !== page.offsetHeight) {
      throw new Error('Report clone dimensions changed');
    }
    checkFrame?.(copy, page);
    return copy;
  });
  const used = new Set();
  return async (pageNumber, scale) => {
    // Parsing can split text nodes. Retry on an independent copy.
    if (used.has(pageNumber)) return null;
    used.add(pageNumber);
    const page = sheets[pageNumber - 1];
    const { width, height, left, top } = parseBounds(context, page);
    const tree = parseTree(context, page);
    const renderer = new CanvasRenderer(context, {
      backgroundColor: 0xffffffff, scale, x: left, y: top, width: Math.ceil(width), height: Math.ceil(height),
    });
    renderer.fontMetrics = metrics;
    return renderer.render(tree);
  };
}
