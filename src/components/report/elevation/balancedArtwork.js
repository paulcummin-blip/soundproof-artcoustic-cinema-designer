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

/** The same reproduction scale used by the proof and appendReportPage. */
export function artworkMmPerPixel(image, page, paper) {
  const matrix = image.getScreenCTM();
  if (!matrix) return 0;
  const box = page?.getBoundingClientRect();
  const mmPerCssPx = paper && box?.width > 0 && box?.height > 0
    ? Math.min(paper.widthMm / box.width, paper.heightMm / box.height) : 25.4 / 96;
  return Math.hypot(matrix.a, matrix.b) * mmPerCssPx;
}

export function knockoutArtwork(data) {
  return applyArtworkFilter(new Uint8ClampedArray(data), [{
    op: 'matrix', matrix: WHITE_PAGE_KNOCKOUT.trim().split(/\s+/).map(Number),
  }]);
}

export function balancedArtworkPixels(original, native, crop, mmPerPx, analysis = analyseArtwork(original, native.width, crop)) {
  const pixels = treatArtwork(original, native.width, analysis, BALANCED_ARTWORK_TREATMENT, mmPerPx);
  // A letterbox cannot expose page pixels outside the measured cabinet crop.
  for (let y = 0; y < native.height; y++) {
    for (let x = 0; x < native.width; x++) {
      if (x < crop.x || x >= crop.x + crop.width || y < crop.y || y >= crop.y + crop.height) {
        pixels[(y * native.width + x) * 4 + 3] = 0;
      }
    }
  }
  return pixels;
}

const analyses = new Map(), outputs = new Map();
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
  const { href, native, box } = ELEVATION_ART_AUTHORITY[key];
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
    await yieldPaint();
    return { original, analysis: analyseArtwork(original, native.width, box) };
  } finally { canvas.width = 0; canvas.height = 0; }
}

/** Same source and reproduction scale = one image however often it is placed. */
export function getBalancedArtwork(key, mmPerPx) {
  if (!usesBalancedArtwork(key) || !(mmPerPx > 0) || !Number.isFinite(mmPerPx)) {
    return Promise.reject(new Error('Unverified artwork or drawing scale'));
  }
  const scale = mmPerPx.toFixed(6); // existing proof's scale identity
  const { native, box } = ELEVATION_ART_AUTHORITY[key];
  return cached(outputs, key + '@' + scale, 24, async () => {
    const { original, analysis } = await cached(analyses, key, 5, () => readOriginal(key));
    await yieldPaint();
    const pixels = balancedArtworkPixels(original, native, box, mmPerPx, analysis);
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
      const href = await getBalancedArtwork(key, artworkMmPerPixel(image, page, paper));
      signal?.throwIfAborted();
      image.setAttribute('href', href);
      if (image.hasAttribute('xlink:href')) image.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', href);
      image.removeAttribute('filter');
      image.style.removeProperty('filter');
      image.setAttribute('data-artwork-treatment', 'D');
    }));
  }
}
