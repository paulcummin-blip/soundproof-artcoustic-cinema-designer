/**
 * artcousticLibraryFilter.js
 * --------------------------
 * Pure helpers shared by the administrator's library and the designer's picker:
 * how an image is named, which product models exist, and how the collection is
 * narrowed by category, search text and product model.
 */

export const ALL_CATEGORIES = 'all';

/** The name shown for an image: its own name, else its file name without extension. */
export function imageDisplayName(image) {
  const name = String(image?.name || '').trim();
  if (name) return name;
  const file = String(image?.file_name || '').replace(/\.[^.]+$/, '').trim();
  return file || 'Untitled image';
}

/** The distinct product models recorded across the collection, in order. */
export function productModelsOf(images = []) {
  const models = new Set();
  (Array.isArray(images) ? images : []).forEach((image) => {
    const model = String(image?.product_model || '').trim();
    if (model) models.add(model);
  });
  return [...models].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** Narrow the collection by category, free-text search (name, model, file) and product model. */
export function filterLibraryImages(images = [], { category = ALL_CATEGORIES, query = '', model = '' } = {}) {
  const needle = String(query || '').trim().toLowerCase();
  return (Array.isArray(images) ? images : []).filter((image) => {
    if (category !== ALL_CATEGORIES && image.category !== category) return false;
    if (model && String(image.product_model || '').trim() !== model) return false;
    if (!needle) return true;
    const haystack = [imageDisplayName(image), image.product_model, image.file_name].join(' ').toLowerCase();
    return haystack.includes(needle);
  });
}