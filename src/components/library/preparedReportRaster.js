// Keep the html2canvas 1.4.1 internals behind a lazy, optional adapter.
// One detached print frame owns this clone and its image and font caches.
// Nothing survives frame disposal or crosses generation boundaries.
import { Context } from 'html2canvas/dist/lib/core/context.js';
import { CacheStorage } from 'html2canvas/dist/lib/core/cache-storage.js';
import { Bounds, parseBounds } from 'html2canvas/dist/lib/css/layout/bounds.js';
// Initialise the node parser before CanvasRenderer, matching the library entry point (circular CommonJS dependency).
import { parseTree, isSVGElementNode } from 'html2canvas/dist/lib/dom/node-parser.js';
import { CanvasRenderer } from 'html2canvas/dist/lib/render/canvas/canvas-renderer.js';
import { DocumentCloner, copyCSSStyles } from 'html2canvas/dist/lib/dom/document-cloner.js';
import { FontMetrics } from 'html2canvas/dist/lib/render/font-metrics.js';
import { diag } from './exportDiagnostics.js';
import { rasteriseDrawingPage } from './drawingCaptureRaster.js';

// REPORT-05C. html2canvas copies the full computed style of every SVG element
// onto its clone in one uninterrupted pass: with a few thousand drawing elements
// that freezes the browser (Safari for tens of seconds). The copy below is the
// same copy, made by the same html2canvas function, from the same live computed
// style of the same unchanged source document, onto the same clone: only its
// timing changes. It runs in short measured slices so the page keeps painting
// and the elapsed timer keeps counting.
const SLICE_MS = 8;
/**
 * REPORT-08A. How much copying may run between two painted frames.
 *
 * The page must keep painting so the generation screen and its elapsed timer stay
 * live — that is what the slicing exists for. But a painted frame costs about
 * 17 ms in Safari, and asking for one every 40 ms spent more time waiting than
 * copying. 100 ms keeps the page at roughly 10 fps, far inside the 250 ms frame
 * gap that counts as a freeze (FRAME_GAP_MS in exportDiagnostics.js), and hands
 * most of the copy back to the work itself instead of to the waiting.
 */
const MACROTASK_EVERY_MS = 100;

const clock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

let copyState = null;

class DeferredSvgStyleCloner extends DocumentCloner {
  createElementClone(node) {
    const clone = super.createElementClone(node);
    if (copyState && isSVGElementNode(node)) copyState.clones.set(node, clone);
    return clone;
  }
}

// While the clone is constructed, an SVG element's computed style reports no
// properties to the library's copy (length 0); the live style is queued instead.
function deferSvgStyleCopy(view, state) {
  const original = view.getComputedStyle;
  view.getComputedStyle = function deferredComputedStyle(element, pseudo) {
    const style = original.call(view, element, pseudo);
    if (pseudo || !element || !isSVGElementNode(element)) return style;
    const clone = state.clones.get(element);
    if (!clone) return style;
    state.jobs.push([style, clone]);
    return new Proxy(style, {
      get(target, property) {
        if (property === 'length') return 0;
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
  return () => { view.getComputedStyle = original; };
}

// A MessageChannel task lets the script continue but does NOT give the browser a
// frame. On Safari the whole copy therefore ran without the page painting, so the
// generation screen and its elapsed timer stood still for the length of the copy.
// The periodic yield goes through a frame instead, which guarantees a paint (and
// its timers) at a fixed cadence while the copy continues in short slices.
function handTurnBack() {
  if (typeof MessageChannel === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => { channel.port1.close(); resolve(); };
    channel.port2.postMessage(0);
  });
}

function yieldToBrowser(macrotask) {
  // REPORT-08A. A hidden tab cannot paint, so waiting for a frame there is pure
  // loss: the frame never arrives, the fallback timeout below is paid on every
  // slice, and the SAME document copied several times slower than it does in a
  // visible tab. That is the whole difference between one export's copy taking a
  // few seconds and another taking tens of seconds on the same design. A tab that
  // is not painting gets the turn back without waiting for a frame.
  const canPaint = typeof document === 'undefined' || document.visibilityState !== 'hidden';
  if (!macrotask || !canPaint) return handTurnBack();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => { if (!settled) { settled = true; resolve(); } };
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
    if (raf) raf(() => setTimeout(done, 0));
    // Safari can also stop delivering frames to a window it is not compositing
    // even while the document reports itself visible: the copy always continues.
    setTimeout(done, 50);
  });
}

async function copyStylesInSlices(jobs) {
  let index = 0;
  let longest = 0;
  let lastMacrotask = clock();
  while (index < jobs.length) {
    const start = clock();
    do {
      const [style, clone] = jobs[index];
      jobs[index] = null;
      copyCSSStyles(style, clone);
      index += 1;
    } while (index < jobs.length && clock() - start < SLICE_MS);
    longest = Math.max(longest, clock() - start);
    if (index < jobs.length) {
      const macrotask = clock() - lastMacrotask >= MACROTASK_EVERY_MS;
      await yieldToBrowser(macrotask);
      if (macrotask) lastMacrotask = clock();
    }
  }
  return { longestSliceMs: Math.round(longest) };
}

export async function prepareReportPages(scope, pages, viewport, prepareClone, checkFrame) {
  CacheStorage.setContext(window);
  const bounds = new Bounds(0, 0, viewport.width, viewport.height);
  const context = new Context({ logging: false, allowTaint: false, useCORS: true, imageTimeout: 15000 }, bounds);
  let cloner;
  try {
    pages.forEach((page, i) => page.setAttribute('data-raster-sheet', String(i)));
    const state = { clones: new WeakMap(), jobs: [] };
    const restoreStyles = deferSvgStyleCopy(scope.defaultView, state);
    copyState = state;
    try {
      cloner = diag.spanSync('clone_construct', () => new DeferredSvgStyleCloner(context, scope.body, { allowTaint: false, inlineImages: false, copyStyles: false }));
    } finally {
      copyState = null;
      restoreStyles();
    }
    // The source document is unchanged while its queued styles are read.
    await diag.span('clone_style_copy', () => copyStylesInSlices(state.jobs));
  } finally {
    pages.forEach(page => page.removeAttribute('data-raster-sheet'));
  }
  const frame = await diag.span('clone_frame', () => cloner.toIFrame(scope, bounds));
  const doc = frame.contentDocument;
  let metrics;
  const sheets = diag.spanSync('clone_layout', () => {
    prepareClone?.(doc);
    metrics = new FontMetrics(doc);
    return pages.map((page, index) => {
      const copy = doc.querySelector(`[data-raster-sheet="${index}"]`);
      if (!copy || copy.offsetWidth !== page.offsetWidth || copy.offsetHeight !== page.offsetHeight) {
        throw new Error('Report clone dimensions changed');
      }
      checkFrame?.(copy, page);
      return copy;
    });
  });
  // REPORT-07B.2: the three detailed drawing sheets carry their own rasterised
  // line work into the renderer, so their detail is resolved at the capture
  // scale instead of being enlarged from a layout-resolution bitmap. Every other
  // sheet, and the source document, are untouched.
  await diag.span('drawing_raster', async () => {
    for (let index = 0; index < sheets.length; index += 1) {
      const replaced = await rasteriseDrawingPage(pages[index], sheets[index]);
      if (replaced > 0 && checkFrame) checkFrame(sheets[index], pages[index]);
    }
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