/**
 * elevationArtworkPublication.js
 * ------------------------------
 * REPORT-09B. Splits one prepared elevation drawing into its three published
 * parts: base drawing, original-resolution artwork, foreground.
 *
 * The parts are made in the same single preparation as the drawing itself, from
 * the same resolved markup that is rasterised. Placement is measured on that
 * markup inside a shadow root, because the report's print rules resize nested
 * SVGs in the capture document but never reach the rasterised drawing: measuring
 * the live page would place artwork where the drawing does not.
 *
 * Any doubt returns no publication, and the drawing is prepared complete.
 */

import { applyArtworkFilter } from './artworkFilterPixels.js';
import { ARTWORK_PUBLICATION_VERSION, planElevationArtwork } from './elevationArtworkPlan.js';

export const ARTWORK_PUBLICATION_STORAGE_KEY = 'sp_elevation_artwork';
const PART = 'data-publication-part';

/** On by default; 'off' restores the flattened sheet for a like-for-like comparison. */
export function artworkPublicationEnabled(storage = null) {
  try {
    const target = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    return target?.getItem(ARTWORK_PUBLICATION_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

function identityOf(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}-${text.length}`;
}

/**
 * Loads each distinct artwork once per generation, at its native pixel size, with
 * the drawing's own filter applied. Nothing is resized.
 */
export function createArtworkLoader(encodeCanvas) {
  const pending = new Map();
  const load = async (href, filters, key) => {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('Artwork could not be decoded'));
      image.src = href;
    });
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!(width > 0 && height > 0)) throw new Error('Artwork has no intrinsic size');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    try {
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, width, height);
      applyArtworkFilter(pixels.data, filters);
      context.putImageData(pixels, 0, 0);
      return { key, dataUrl: await encodeCanvas(canvas), width, height };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  };
  return (href, filters) => {
    const key = identityOf(`${JSON.stringify(filters)}|${href}`);
    if (!pending.has(key)) pending.set(key, load(href, filters, key));
    return pending.get(key);
  };
}

/** The part of the drawing the foreground covers, in raster pixels. */
function foregroundCrop(boxes, box, raster) {
  const sx = raster.width / box.width;
  const sy = raster.height / box.height;
  const x = Math.max(0, Math.floor(Math.min(...boxes.map((b) => b.left)) * sx) - 2);
  const y = Math.max(0, Math.floor(Math.min(...boxes.map((b) => b.top)) * sy) - 2);
  const right = Math.min(raster.width, Math.ceil(Math.max(...boxes.map((b) => b.right)) * sx) + 2);
  const bottom = Math.min(raster.height, Math.ceil(Math.max(...boxes.map((b) => b.bottom)) * sy) + 2);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

/**
 * Split a resolved drawing. `drawing` becomes the base (artwork and foreground
 * removed) only once every part is known; otherwise it is returned untouched.
 */
export async function splitElevationDrawing(drawing, { doc, box, raster, readStyle, loadArtwork }) {
  const host = doc.createElement('div');
  host.setAttribute('style', 'all:initial;position:fixed;left:0;top:0;opacity:0;pointer-events:none');
  let plan;
  let foreground = null;
  try {
    drawing.setAttribute('width', String(box.width));
    drawing.setAttribute('height', String(box.height));
    host.attachShadow({ mode: 'open' }).appendChild(drawing);
    doc.body.appendChild(host);
    const frame = drawing.getBoundingClientRect();
    if (Math.abs(frame.width - box.width) > 0.5 || Math.abs(frame.height - box.height) > 0.5) {
      return { placements: [], refusals: ['layout_mismatch'] };
    }
    plan = await planElevationArtwork(drawing, readStyle, loadArtwork);
    if (!plan.placements.length) return plan;
    if (plan.foreground.length) {
      const boxes = plan.foreground.map((node) => {
        const r = node.getBoundingClientRect();
        return { left: r.left - frame.left, top: r.top - frame.top, right: r.right - frame.left, bottom: r.bottom - frame.top };
      });
      foreground = { crop: foregroundCrop(boxes, box, raster) };
      if (!foreground.crop) return { placements: [], refusals: ['foreground_unmeasured'] };
    }
  } finally {
    host.remove();
    drawing.remove();
  }

  plan.background.forEach((node) => node.setAttribute(PART, 'base'));
  plan.foreground.forEach((node) => node.setAttribute(PART, 'front'));
  plan.removed.forEach((node) => node.remove());
  if (foreground) {
    foreground.drawing = drawing.cloneNode(true);
    foreground.drawing.querySelectorAll(`[${PART}="base"]`).forEach((node) => node.remove());
    plan.foreground.forEach((node) => node.remove());
  }
  return { ...plan, foreground };
}

/** The coordinated artwork instructions for one page image, or null when it has none. */
export function pageArtwork(sheets, page, raster) {
  const entries = sheets?.get(page?.id);
  if (!entries?.length) return null;
  const frame = page.getBoundingClientRect();
  const layer = {
    version: ARTWORK_PUBLICATION_VERSION,
    pageWidthPx: raster.scale > 0 ? raster.width / raster.scale : frame.width,
    placements: [], resources: {}, overlays: [], count: 0,
  };
  for (const { image, asset } of entries) {
    const at = image.getBoundingClientRect();
    const dx = at.left - frame.left;
    const dy = at.top - frame.top;
    const move = (points) => points.map(([x, y]) => [x + dx, y + dy]);
    for (const placement of asset.artwork.placements) {
      layer.placements.push({ key: placement.key, quad: move(placement.quad), clips: placement.clips.map(move) });
    }
    Object.assign(layer.resources, asset.artwork.resources);
    const overlay = asset.artwork.overlay;
    if (overlay) layer.overlays.push({ ...overlay, x: overlay.x + dx, y: overlay.y + dy });
    layer.count += asset.artwork.placements.length;
  }
  return layer;
}

/** Put the complete original drawing back, so the sheet can be captured whole. */
export function restoreCompleteDrawings(sheets, page) {
  const entries = sheets?.get(page?.id) || [];
  entries.forEach(({ image, root }) => image.replaceWith(root));
  sheets?.delete(page?.id);
  return entries.length;
}

/** Bounded evidence for System Health: counts, sizes and fixed reason codes only. */
export function summariseArtwork(sheets, refusals, eligible, prepareMs) {
  const placements = [];
  const resources = {};
  for (const entries of sheets.values()) {
    for (const { asset } of entries) {
      placements.push(...asset.artwork.placements);
      Object.assign(resources, asset.artwork.resources);
    }
  }
  const sources = Object.values(resources);
  const why = {};
  refusals.forEach((reason) => { why[reason] = (why[reason] || 0) + 1; });
  return {
    v: ARTWORK_PUBLICATION_VERSION,
    el: eligible,
    ok: sheets.size,
    pl: placements.length,
    im: sources.length,
    re: placements.length - sources.length,
    w: Math.max(0, ...sources.map((s) => s.width)),
    h: Math.max(0, ...sources.map((s) => s.height)),
    fb: refusals.length,
    why,
    prep: Math.round(prepareMs),
  };
}