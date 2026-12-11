/**
 * artcousticFallbackAuthority.js
 * ------------------------------
 * The one rule for the approved Artcoustic imagery a Client Proposal may draw on
 * when the project's own Library images do not cover every image placement.
 *
 *   - Project-specific images always come first: Artcoustic imagery is appended
 *     AFTER them, so the planner (which takes unused sources in order) gives every
 *     early placement to the project's own images.
 *   - Artcoustic imagery only fills the landscape feature placements (design
 *     overview, the three sound structures, the closing page). It is never used
 *     for the cover, the narrative flow, the gallery, a seating page or a
 *     comparison page — the planner enforces that through `is_artcoustic_fallback`.
 *   - Images vary: one image from each category in turn before any category
 *     repeats, and no image is ever listed twice, so nothing repeats unless the
 *     administrator has uploaded too few images.
 *   - It is never presented as the client's cinema: every fallback image carries
 *     the caption below, which the printed pack and the editor preview show.
 *   - With no approved image uploaded, nothing is added and the proposal composes
 *     exactly as it always did.
 *
 * Pure functions: no fetching, no writing.
 */

import { isUsableInProposal } from './proposalImagePlacementAuthority.js';

export const ARTCOUSTIC_IMAGE_CATEGORY = Object.freeze({
  CINEMA: 'cinema',
  MEDIA_ROOM: 'media_room',
  PRODUCT: 'product',
  DETAIL: 'detail',
  LIFESTYLE: 'lifestyle',
});

/** Category labels as the administrator sees them, in the order they are offered. */
export const ARTCOUSTIC_IMAGE_CATEGORY_LABELS = Object.freeze({
  [ARTCOUSTIC_IMAGE_CATEGORY.CINEMA]: 'Cinema',
  [ARTCOUSTIC_IMAGE_CATEGORY.MEDIA_ROOM]: 'Media room',
  [ARTCOUSTIC_IMAGE_CATEGORY.PRODUCT]: 'Product',
  [ARTCOUSTIC_IMAGE_CATEGORY.DETAIL]: 'Detail',
  [ARTCOUSTIC_IMAGE_CATEGORY.LIFESTYLE]: 'Lifestyle',
});

export const ARTCOUSTIC_IMAGE_CATEGORIES = Object.freeze(Object.keys(ARTCOUSTIC_IMAGE_CATEGORY_LABELS));

/** The order the first image of each category is drawn: scenes before close-ups. */
const DRAW_ORDER = Object.freeze([
  ARTCOUSTIC_IMAGE_CATEGORY.CINEMA,
  ARTCOUSTIC_IMAGE_CATEGORY.MEDIA_ROOM,
  ARTCOUSTIC_IMAGE_CATEGORY.LIFESTYLE,
  ARTCOUSTIC_IMAGE_CATEGORY.PRODUCT,
  ARTCOUSTIC_IMAGE_CATEGORY.DETAIL,
]);

/** The landscape placements Artcoustic imagery may fill: overview, three structures, closing. */
export const ARTCOUSTIC_FALLBACK_LIMIT = 5;

/** The caption every Artcoustic image carries, so it is never read as the client's room. */
export const ARTCOUSTIC_IMAGE_CAPTION = 'Artcoustic imagery (illustrative)';

/** Whether an image is approved Artcoustic imagery rather than a project image. */
export function isArtcousticFallback(asset) {
  return asset?.is_artcoustic_fallback === true;
}

/** Whether the project's own images include at least one the proposal can use. */
export function hasProjectSpecificImagery(assets = []) {
  return (Array.isArray(assets) ? assets : []).some(
    (asset) => !isArtcousticFallback(asset) && isUsableInProposal(asset),
  );
}

function hashOf(text) {
  let hash = 0;
  const value = String(text ?? '');
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash * 31) + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

const byUploadOrder = (a, b) => {
  const left = String(a.created_date || '');
  const right = String(b.created_date || '');
  if (left !== right) return left < right ? -1 : 1;
  return String(a.id || '') < String(b.id || '') ? -1 : 1;
};

/**
 * The Artcoustic images one proposal draws on, as proposal image records.
 *
 * `seed` (the proposal id) rotates where each category starts, so two proposals
 * do not all open on the same photograph, while one proposal always reads the
 * same images in the preview, the PDF and the Library.
 */
export function selectArtcousticFallbackImages({ records = [], seed = '', limit = ARTCOUSTIC_FALLBACK_LIMIT } = {}) {
  const usable = (Array.isArray(records) ? records : [])
    .filter((record) => record && record.file_url && ARTCOUSTIC_IMAGE_CATEGORIES.includes(record.category));

  const queues = DRAW_ORDER.map((category) => {
    const list = usable.filter((record) => record.category === category).sort(byUploadOrder);
    if (list.length < 2) return list;
    const start = hashOf(`${seed}:${category}`) % list.length;
    return [...list.slice(start), ...list.slice(0, start)];
  });

  const picked = [];
  const seen = new Set();
  for (let round = 0; picked.length < limit; round += 1) {
    let drew = false;
    for (const queue of queues) {
      const record = queue[round];
      if (!record) continue;
      drew = true;
      if (seen.has(record.file_url) || picked.length >= limit) continue;
      seen.add(record.file_url);
      picked.push(record);
    }
    if (!drew) break;
  }

  return picked.map((record) => ({
    id: `artcoustic-image-${record.id || record.file_url}`,
    file_url: record.file_url,
    caption: ARTCOUSTIC_IMAGE_CAPTION,
    usage: 'gallery',
    is_artcoustic_fallback: true,
    artcoustic_category: record.category,
  }));
}

/**
 * The images a proposal composes with: the project's own images first, then the
 * approved Artcoustic imagery to fill what remains. Unchanged when no approved
 * image exists.
 */
export function withArtcousticFallback({ projectImages = [], fallbackRecords = [], seed = '' } = {}) {
  const project = Array.isArray(projectImages) ? projectImages : [];
  const fallback = selectArtcousticFallbackImages({ records: fallbackRecords, seed });
  return fallback.length > 0 ? [...project, ...fallback] : project;
}