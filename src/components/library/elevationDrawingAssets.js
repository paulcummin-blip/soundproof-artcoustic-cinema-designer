/**
 * elevationDrawingAssets.js
 * -------------------------
 * REPORT-08C.1. Generation-scoped preparation of the three detailed elevation
 * drawings (front, left, right).
 *
 * What was wrong, and why this is a local decision:
 *
 *   The report capture cloned the WHOLE composition, expanding the browser's
 *   computed style onto every SVG descendant of every drawing, and only then
 *   serialised the three elevation drawings into images. Each elevation drawing
 *   was therefore walked, style-expanded, serialised, decoded, drawn and encoded
 *   as part of one enormous pass — the 44 s style copy, the 51 s drawing
 *   rasterisation and the 51 s foreground gap in the Production benchmark.
 *
 *   The drawings do not depend on the rest of the document. Each is a
 *   self-contained SVG whose artwork, fonts, transforms, definitions and
 *   clipping are all its own. So each one is prepared ONCE, here, from its clean
 *   approved representation — before the generic document clone exists — and
 *   placed back into the sheet as a completed image of exactly the same layout
 *   box. The generic capture then treats it as an image: it never traverses its
 *   internal artwork, never expands its styles again and never rasterises it a
 *   second time.
 *
 * What is preserved, deliberately and without exception:
 *
 *   · the approved capture resolution — the drawing sheet's own scale (3×),
 *     bounded by the shared drawing pixel budget;
 *   · the exact layout box the drawing occupied, verified after replacement;
 *   · nested `<svg>` artwork, embedded `<image>` bytes, `<defs>`, `<clipPath>`,
 *     transforms, stroke widths and every drawn dimension;
 *   · the report's own embedded font, so dimension text is rasterised with the
 *     same face the page prints;
 *   · the authored-geometry correction that stops WebKit's zoom-dependent
 *     computed lengths from overriding a drawing's real geometry.
 *
 * What is avoided: copying every computed CSS property onto every descendant.
 * Only the properties that actually paint SVG are resolved (see
 * ELEVATION_PRESENTATION_PROPERTIES), which keeps the serialised drawing a small
 * fraction of its former size and keeps the browser responsive.
 *
 * A drawing that cannot be prepared is left exactly as it was, so the
 * established in-capture rasterisation still sharpens that sheet. A report is
 * never issued with a missing, partial or degraded drawing.
 *
 * Pure DOM module: no React, no storage, no engineering calculation, no second
 * drawing system. The source document the designer sees is never touched — only
 * the disposable capture document it is given.
 */

import {
  HIGH_RESOLUTION_PAGE_IDS,
  drawingRasterPixels,
} from './reportCaptureResolution.js';
import { pageCaptureScale } from './compositionPageRaster.js';
import { reportFontCSS } from './reportCaptureFont.js';
import { restoreReportDrawingStyles } from './reportRasterFidelity.js';
import { MACROTASK_EVERY_MS, yieldToBrowser } from './browserYield.js';
import { diag } from './exportDiagnostics.js';
import { ARTWORK_PUBLICATION_VERSION } from './elevationArtworkPlan.js';
import {
  artworkPublicationEnabled,
  createArtworkLoader,
  splitElevationDrawing,
  summariseArtwork,
} from './elevationArtworkPublication.js';

/**
 * The properties that paint an SVG. Everything a drawing needs — fills, strokes,
 * line weights and joins, opacity, fonts, text placement, transforms, clipping,
 * masks, filters, markers and paint order — is here. Deliberately NOT the whole
 * computed style: a browser reports ~340 properties per element, and copying the
 * layout and box-model properties a drawing never uses is what made the
 * serialised markup enormous and the pass slow.
 */
export const ELEVATION_PRESENTATION_PROPERTIES = Object.freeze([
  'fill', 'fill-opacity', 'fill-rule',
  'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
  'stroke-dasharray', 'stroke-dashoffset', 'stroke-miterlimit',
  'opacity', 'display', 'visibility', 'overflow', 'color',
  'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant',
  'font-stretch', 'font-size-adjust', 'font-feature-settings', 'line-height',
  'letter-spacing', 'word-spacing', 'kerning', 'text-anchor', 'dominant-baseline',
  'alignment-baseline', 'baseline-shift', 'text-decoration', 'text-transform',
  'text-rendering', 'white-space', 'direction', 'writing-mode', 'unicode-bidi',
  'paint-order', 'vector-effect', 'shape-rendering', 'clip-path', 'clip-rule',
  'mask', 'filter', 'mix-blend-mode', 'isolation',
  'marker-start', 'marker-mid', 'marker-end', 'stop-color', 'stop-opacity',
  'transform', 'transform-origin', 'transform-box',
]);

/** Where the engineering-mode switch for this path is kept (A/B comparison). */
export const ELEVATION_PREPARE_STORAGE_KEY = 'sp_elevation_prepare';

/** How long one style-resolution slice may run before the browser gets a turn. */
const STYLE_SLICE_MS = 8;

/** A drawing smaller than this paints nothing worth rasterising. */
const MIN_DRAWING_PX = 8;

/** Prepared drawings kept for reuse across a retry of the same export. */
const MAX_CACHED_DRAWINGS = 6;

/** A page box may differ by subpixel rounding, never by a layout change. */
const LAYOUT_TOLERANCE_PX = 1.5;

const clock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const round = (value) => Math.max(0, Math.round(Number(value) || 0));

/**
 * Whether preparation is enabled. On by default; `sp_elevation_prepare = 'off'`
 * restores the previous in-capture path so the two can be compared on the same
 * document without changing any other code.
 */
export function elevationDrawingPreparationEnabled(storage = null) {
  try {
    const target = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    return target?.getItem(ELEVATION_PREPARE_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

/* ── Measurement ──────────────────────────────────────────────────────────── */

function boxOf(element) {
  const box = element?.getBoundingClientRect?.();
  return { width: Number(box?.width) || 0, height: Number(box?.height) || 0 };
}

function sameLayout(before, after) {
  return Math.abs(before.width - after.width) <= LAYOUT_TOLERANCE_PX
    && Math.abs(before.height - after.height) <= LAYOUT_TOLERANCE_PX;
}

/** The outer drawings of one sheet, in document order. Nested artwork is inside them. */
function drawingRoots(page) {
  const svgs = Array.from(page?.querySelectorAll?.('svg') || []);
  return svgs.filter((svg) => !svg.ownerSVGElement);
}

/* ── Encoding ─────────────────────────────────────────────────────────────── */

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') { resolve(null); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Drawing could not be encoded.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Encode the drawing canvas. `toBlob` encodes off the main thread where the
 * browser offers it, so the elapsed timer and the generation messages keep
 * running; the pixels are identical because PNG is lossless. A browser without
 * it falls back to the synchronous encoding, which is still correct.
 */
async function encodeCanvasPng(canvas) {
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise((resolve) => {
      try { canvas.toBlob(resolve, 'image/png'); } catch { resolve(null); }
    });
    if (blob) {
      const dataUrl = await blobToDataUrl(blob);
      if (dataUrl) return dataUrl;
    }
  }
  return canvas.toDataURL('image/png');
}

/** The serialised drawing, decoded and painted at exactly the approved raster size. */
async function rasteriseMarkup(markup, raster, crop = null) {
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const decodeStart = clock();
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Drawing could not be rasterised.'));
      image.src = url;
    });
    const decodeMs = clock() - decodeStart;

    const canvas = document.createElement('canvas');
    canvas.width = crop ? crop.width : raster.width;
    canvas.height = crop ? crop.height : raster.height;
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Drawing raster canvas unavailable.');
      const canvasStart = clock();
      // A cropped raster is the drawing's foreground: it stays transparent.
      if (!crop) {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, raster.width, raster.height);
      }
      context.drawImage(image, crop ? -crop.x : 0, crop ? -crop.y : 0, raster.width, raster.height);
      const canvasMs = clock() - canvasStart;
      const encodeStart = clock();
      const dataUrl = await encodeCanvasPng(canvas);
      return { dataUrl, decodeMs, canvasMs, encodeMs: clock() - encodeStart };
    } finally {
      // Release the bitmap allocation as soon as the pixels are encoded.
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ── Style resolution ─────────────────────────────────────────────────────── */

/**
 * Resolve a drawing's presentation onto its own clone, in measured slices, so the
 * page keeps painting. Nothing outside the drawing is read or written.
 */
async function resolveDrawing(root, { authored, readStyle, now, yieldTo, signal }) {
  const clone = root.cloneNode(true);
  const sources = [root, ...Array.from(root.querySelectorAll('*'))];
  const copies = [clone, ...Array.from(clone.querySelectorAll('*'))];

  let writes = 0;
  let longestSliceMs = 0;
  let index = 0;
  let lastMacrotask = now();
  while (index < copies.length) {
    const sliceStart = now();
    do {
      const copy = copies[index];
      const style = readStyle(sources[index]);
      for (const property of ELEVATION_PRESENTATION_PROPERTIES) {
        const value = style?.getPropertyValue?.(property);
        if (value) { copy.style.setProperty(property, value); writes += 1; }
      }
      // The accepted authored-geometry correction: a WebKit computed length must
      // never override the drawing's own real geometry.
      if (authored) restoreReportDrawingStyles(copy, authored);
      index += 1;
    } while (index < copies.length && now() - sliceStart < STYLE_SLICE_MS);
    longestSliceMs = Math.max(longestSliceMs, now() - sliceStart);
    signal?.throwIfAborted?.();
    if (index < copies.length) {
      const macrotask = now() - lastMacrotask >= MACROTASK_EVERY_MS;
      await yieldTo(macrotask);
      if (macrotask) lastMacrotask = now();
    }
  }

  return { clone, writes, longestSliceMs, elements: copies.length };
}

/**
 * The drawing's own embedded font. A drawing rasterised as an image cannot reach
 * the page's web fonts, so the same face the printed sheet uses is carried inside
 * the drawing — exactly as the established clone preparation does.
 */
function embedDrawingFont(doc, clone) {
  if (!clone.querySelector('text')) return;
  const face = doc.createElementNS('http://www.w3.org/2000/svg', 'style');
  face.textContent = reportFontCSS;
  clone.insertBefore(face, clone.firstChild);
}

/* ── Preparation ──────────────────────────────────────────────────────────── */

function serialiseDrawing(doc, drawing, raster) {
  embedDrawingFont(doc, drawing);
  drawing.setAttribute('width', String(raster.width));
  drawing.setAttribute('height', String(raster.height));
  if (!drawing.getAttribute('xmlns')) drawing.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(drawing);
}

/** The drawing's foreground, painted after the artwork: transparent, same scale. */
async function rasteriseForeground(doc, foreground, box, raster) {
  if (!foreground) return null;
  const { crop, drawing } = foreground;
  const { dataUrl } = await rasteriseMarkup(serialiseDrawing(doc, drawing, raster), raster, crop);
  const sx = box.width / raster.width;
  const sy = box.height / raster.height;
  return { dataUrl, x: crop.x * sx, y: crop.y * sy, width: crop.width * sx, height: crop.height * sy };
}

async function buildAsset({ root, authored, readStyle, raster, box, artwork, now, yieldTo, signal }) {
  const doc = root.ownerDocument;
  const cloneStart = now();
  const resolved = await resolveDrawing(root, { authored, readStyle, now, yieldTo, signal });
  const cloneMs = now() - cloneStart;

  // REPORT-09B: the original artwork leaves the drawing here, before its one
  // rasterisation, and only when it can return exactly as an independent image.
  let drawing = resolved.clone;
  let published = null;
  let refusals = [];
  if (artwork) {
    const splitStart = now();
    try {
      drawing = resolved.clone.cloneNode(true);
      const split = await splitElevationDrawing(drawing, { doc, box, raster, readStyle, loadArtwork: artwork.load });
      refusals = split.refusals;
      if (split.placements.length) {
        published = {
          placements: split.placements,
          resources: split.resources,
          overlay: await rasteriseForeground(doc, split.foreground, box, raster),
        };
      }
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      published = null;
      refusals = ['split_failed'];
    }
    if (!published) drawing = resolved.clone;
    artwork.ms += now() - splitStart;
  }
  signal?.throwIfAborted?.();

  const serialiseStart = now();
  const markup = serialiseDrawing(doc, drawing, raster);
  const serialiseMs = now() - serialiseStart;

  const png = await rasteriseMarkup(markup, raster);
  return {
    dataUrl: png.dataUrl,
    artwork: published,
    refusals,
    elements: resolved.elements,
    writes: resolved.writes,
    markupBytes: new Blob([markup]).size,
    cloneMs,
    serialiseMs,
    decodeMs: png.decodeMs,
    canvasMs: png.canvasMs,
    encodeMs: png.encodeMs,
    gapMs: Math.max(cloneMs, serialiseMs, png.decodeMs, png.canvasMs, png.encodeMs, resolved.longestSliceMs),
  };
}

/**
 * Place the prepared drawing into the sheet as a completed image of exactly the
 * box the drawing occupied. If the sheet's own layout moved, the drawing is put
 * back and the sheet keeps the established path.
 */
function installDrawing(page, root, asset) {
  const doc = root.ownerDocument;
  const before = boxOf(page);
  const originalBox = boxOf(root);
  const image = doc.createElement('img');
  image.setAttribute('src', asset.dataUrl);
  const className = root.getAttribute('class');
  if (className) image.setAttribute('class', className);
  image.setAttribute('width', String(asset.boxWidth));
  image.setAttribute('height', String(asset.boxHeight));
  image.style.width = `${asset.boxWidth}px`;
  image.style.height = `${asset.boxHeight}px`;
  image.style.maxWidth = 'none';
  image.setAttribute('data-prepared-drawing', asset.slot);
  // Marks a base drawing that is only complete together with its artwork.
  if (asset.artwork) image.setAttribute('data-publication-artwork', `${ARTWORK_PUBLICATION_VERSION}:${asset.artwork.placements.length}`);
  root.replaceWith(image);
  if (!sameLayout(before, boxOf(page)) || !sameLayout(originalBox, boxOf(image))) {
    image.replaceWith(root);
    return null;
  }
  return image;
}

async function prepareDrawing({ assets, artwork, sheets, page, pageId, index, root, authored, readStyle, now, yieldTo, signal }) {
  const box = boxOf(root);
  if (!(Math.round(box.width) > MIN_DRAWING_PX && Math.round(box.height) > MIN_DRAWING_PX)) return null;
  const raster = drawingRasterPixels({ widthPx: box.width, heightPx: box.height }, pageCaptureScale(page));
  if (!raster) return null;

  const slot = `${pageId}#${index}`;
  const identity = `${root.outerHTML}|${box.width}x${box.height}|${raster.width}x${raster.height}|artwork:${artwork ? ARTWORK_PUBLICATION_VERSION : 'off'}`;
  const started = now();
  const cached = assets.get(slot);
  const reused = cached && cached.identity === identity;
  let asset = reused ? cached : null;

  if (!asset) {
    const built = await buildAsset({ root, authored, readStyle, raster, box, artwork, now, yieldTo, signal });
    if (!built?.dataUrl) return null;
    asset = {
      identity,
      slot,
      pageId,
      boxWidth: box.width,
      boxHeight: box.height,
      ...built,
    };
    if (assets.size >= MAX_CACHED_DRAWINGS && !assets.has(slot)) {
      assets.delete(assets.keys().next().value);
    }

  }

  signal?.throwIfAborted?.();
  const installStart = now();
  const image = installDrawing(page, root, asset);
  if (!image) return null;
  assets.set(slot, asset);
  if (asset.artwork) sheets.set(pageId, [...(sheets.get(pageId) || []), { image, root, asset }]);
  artwork?.refusals.push(...asset.refusals);
  const installMs = now() - installStart;

  return {
    id: pageId,
    i: index,
    src: reused ? 'cached' : 'prepared',
    el: asset.elements,
    wr: asset.writes,
    kb: Math.round(asset.markupBytes / 1024),
    rw: raster.width,
    rh: raster.height,
    clone: round(asset.cloneMs),
    ser: round(asset.serialiseMs),
    dec: round(asset.decodeMs),
    cv: round(asset.canvasMs),
    enc: round(asset.encodeMs),
    inst: round(installMs),
    gap: round(asset.gapMs),
    ms: round(now() - started),
  };
}

/**
 * Prepare the detailed elevation drawings of a capture composition.
 *
 * Called on the disposable capture document, after the composition has been
 * measured and validated and before the generic document clone exists. Each
 * drawing is prepared once; a drawing prepared by an earlier run of the same
 * export is reused only when its own content is identical.
 *
 * @param {Document} scope the capture document
 * @param {Object}   [options]
 * @param {Array}    [options.authored] the authored-geometry map for the capture
 * @param {AbortSignal} [options.signal]
 * @param {Object}   [options.storage]  storage surface for the engineering switch
 * @param {Function} [options.now]      clock (verification only)
 * @param {Function} [options.yieldTo]  yield policy (verification only)
 * @param {boolean} [options.publishArtwork] keep original artwork as independent PDF images
 * @returns {Promise<{prepared:number,reused:number,failed:number,drawings:Array,sheets:Map}>}
 *   sheets: page id → the artwork that must accompany that page's image
 */
export async function prepareElevationDrawings(scope, {
  assets = new Map(),
  authored = null,
  signal = null,
  storage = null,
  now = clock,
  yieldTo = yieldToBrowser,
  publishArtwork = artworkPublicationEnabled(storage),
} = {}) {
  const result = { prepared: 0, reused: 0, failed: 0, drawings: [], sheets: new Map() };
  if (!scope || typeof scope.getElementById !== 'function') return result;
  if (!elevationDrawingPreparationEnabled(storage)) return result;

  const readStyle = scope.defaultView?.getComputedStyle
    ? (element) => scope.defaultView.getComputedStyle(element)
    : null;
  if (!readStyle) return result;

  const artwork = publishArtwork ? { load: createArtworkLoader(encodeCanvasPng), refusals: [], ms: 0 } : null;
  let eligible = 0;
  for (const pageId of HIGH_RESOLUTION_PAGE_IDS) {
    const page = scope.getElementById(pageId);
    if (!page) continue;
    if (page.querySelectorAll('svg image').length) eligible += 1;
    const roots = drawingRoots(page);
    for (let index = 0; index < roots.length; index += 1) {
      signal?.throwIfAborted?.();
      let record = null;
      try {
        record = await prepareDrawing({ assets, artwork, sheets: result.sheets, page, pageId, index, root: roots[index], authored, readStyle, now, yieldTo, signal });
      } catch (error) {
        // The drawing keeps its inline SVG, so the established in-capture path
        // still rasterises that sheet. A failure is never a degraded drawing.
        if (error?.name === 'AbortError') throw error;
        record = null;
      }
      if (record) {
        result.drawings.push(record);
        if (record.src === 'cached') result.reused += 1;
        else result.prepared += 1;
      } else {
        result.failed += 1;
        artwork?.refusals.push('sheet_not_prepared');
      }
    }
  }

  if (result.drawings.length) diag.note('drawings', result.drawings);
  if (artwork) {
    result.artwork = summariseArtwork(result.sheets, artwork.refusals, eligible, artwork.ms);
    diag.note('artwork', result.artwork);
  }
  return result;
}

export default prepareElevationDrawings;