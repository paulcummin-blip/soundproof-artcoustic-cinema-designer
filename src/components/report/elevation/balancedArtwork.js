/** ELEVATION-02: the approved native-pixel D treatment, shared by live and capture
 * drawings. Only affected raster faces opt in; the original assets never change.
 */
import { ELEVATION_ART_AUTHORITY } from './elevationArtAuthority.js';
import { analyseArtwork, treatArtwork, BALANCED_ARTWORK_TREATMENT } from './artworkTreatment.js';
import { applyArtworkFilter } from '../../library/artworkFilterPixels.js';

export const WHITE_PAGE_KNOCKOUT = [
  "1 0 0 0 0", "0 1 0 0 0", "0 0 1 0 0", "-0.333 -0.333 -0.333 1 0",
].join("   ");

const affected = new Set(['q43','q45','q63','q85','evolve_2_1','evolve_3_1','evolve_4_2','evolve_6_3','evolve_8_4']);
export const usesBalancedArtwork = key => affected.has(key);

/** Measure the visible source exactly as the approved proof did: the
 * native image fitted into the existing physical cabinet viewport. The
 * small letterbox from a non-stretched aspect fit is part of that viewport.
 * In particular the Q8-5's outer vertical lines must not be cropped again.
 */
export function artworkVisibleCrop(box, native, width, height) {
  const scale = Math.min(width / box.width, height / box.height);
  const halfW = width / scale / 2, halfH = height / scale / 2;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const x = Math.max(0, Math.floor(cx - halfW + 1e-8));
  const y = Math.max(0, Math.floor(cy - halfH + 1e-8));
  return { x, y,
    width: Math.min(native.width, Math.ceil(cx + halfW - 1e-8)) - x,
    height: Math.min(native.height, Math.ceil(cy + halfH - 1e-8)) - y,
  };
}

/** The same reproduction scale used by the proof and appendReportPage.
 * Read the authored nested SVG dimensions: print styles can temporarily
 * override its CSS width, which the report preparation later restores.
 */
export function artworkView(image, key, page, paper) {
  const viewport = image.ownerSVGElement;
  const matrix = viewport?.parentNode?.getScreenCTM?.();
  const { box, native } = ELEVATION_ART_AUTHORITY[key];
  const width = Number(viewport?.getAttribute('width')), height = Number(viewport?.getAttribute('height'));
  if (!matrix || !(width > 0 && height > 0)) return null;
  const frame = page?.getBoundingClientRect();
  const mmPerCssPx = paper && frame?.width > 0 && frame?.height > 0
    ? Math.min(paper.widthMm / frame.width, paper.heightMm / frame.height) : 25.4 / 96;
  const scale = Math.min(width / box.width, height / box.height);
  return { crop: artworkVisibleCrop(box, native, width, height),
    mmPerPx: Math.hypot(matrix.a, matrix.b) * scale * mmPerCssPx };
}

export function knockoutArtwork(data) {
  return applyArtworkFilter(new Uint8ClampedArray(data), [{
    op: 'matrix', matrix: WHITE_PAGE_KNOCKOUT.trim().split(/\s+/).map(Number),
  }]);
}

export function balancedArtworkPixels(original, native, crop, mmPerPx, analysis = analyseArtwork(original, native.width, crop)) {
  return treatArtwork(original, native.width, analysis, BALANCED_ARTWORK_TREATMENT, mmPerPx);
}

const originals = new Map(), analyses = new Map(), outputs = new Map();
function cached(map, key, limit, make) {
  if (map.has(key)) {
    const value = map.get(key);
    map.delete(key); map.set(key, value);
    return value;
  }
  const pending = Promise.resolve().then(make);
  map.set(key, pending);
  pending.catch(() => { if (map.get(key) === pending) map.delete(key); });
  while (map.size > limit) map.delete(map.keys().next().value);
  return pending;
}
const yieldPaint = () => new Promise(resolve => setTimeout(resolve, 0));

async function readOriginal(key) {
  const { href, native } = ELEVATION_ART_AUTHORITY[key];
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = href;
  await image.decode();
  if (image.naturalWidth !== native.width || image.naturalHeight !== native.height) {
    throw new Error('Elevation source dimensions differ from the approved artwork: ' + key);
  }
  const canvas = document.createElement('canvas');
  canvas.width = native.width; canvas.height = native.height;
  try {
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const raw = context.getImageData(0, 0, native.width, native.height);
    raw.data.set(knockoutArtwork(raw.data));
    // The proof analysed the native image after the same knockout.
    context.putImageData(raw, 0, 0);
    const original = context.getImageData(0, 0, native.width, native.height).data;
    return original;
  } finally { canvas.width = 0; canvas.height = 0; }
}

/** Same source and reproduction scale = one image however often it is placed. */
export function getBalancedArtwork(key, view) {
  const { crop, mmPerPx } = view || {};
  if (!usesBalancedArtwork(key) || !crop || !(mmPerPx > 0) || !Number.isFinite(mmPerPx)) {
    return Promise.reject(new Error('Unverified artwork or drawing scale'));
  }
  const scale = mmPerPx.toFixed(6); // existing proof's scale identity
  const { native } = ELEVATION_ART_AUTHORITY[key];
  const cropKey = key + '@' + [crop.x, crop.y, crop.width, crop.height].join('.');
  return cached(outputs, cropKey + '@' + scale, 24, async () => {
    const original = await cached(originals, key, 9, () => readOriginal(key));
    const analysis = await cached(analyses, cropKey, 5, async () => {
      await yieldPaint();
      return analyseArtwork(original, native.width, crop);
    });
    await yieldPaint();
    const pixels = balancedArtworkPixels(original, native, crop, mmPerPx, analysis);
    const canvas = document.createElement('canvas');
    canvas.width = native.width; canvas.height = native.height;
    try {
      canvas.getContext('2d').putImageData(new ImageData(pixels, native.width, native.height), 0, 0);
      const blob = await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Artwork encoding failed')), 'image/png'));
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } finally { canvas.width = 0; canvas.height = 0; }
  });
}

/** Resolve D at final paper scale before either PDF path reads the drawing.
 * A failed treatment must not silently publish degraded artwork.
 */
export async function prepareBalancedArtworkPages(pages, paper, signal) {
  for (const page of pages) {
    const images = [...page.querySelectorAll('image[data-balanced-artwork]')];
    await Promise.all(images.map(async image => {
      signal?.throwIfAborted();
      const key = image.getAttribute('data-balanced-artwork');
      const href = await getBalancedArtwork(key, artworkView(image, key, page, paper));
      signal?.throwIfAborted();
      image.setAttribute('href', href);
      if (image.hasAttribute('xlink:href')) image.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', href);
      image.removeAttribute('filter');
      image.style.removeProperty('filter');
      image.setAttribute('data-artwork-treatment', 'D');
    }));
  }
}
