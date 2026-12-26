/**
 * artcousticFallbackAuthority.js
 * ------------------------------
 * The rules for Artcoustic Image Library imagery in a Client Proposal.
 *
 *   - Automatic fallback: approved Artcoustic imagery is offered ONLY when the
 *     project has no usable image of its own. Once the designer has any usable
 *     project image (uploaded, or chosen by hand from the Artcoustic Library),
 *     nothing is added automatically and unused placements stay empty.
 *   - When offered, it only fills the landscape feature placements (design
 *     overview, the three sound structures, the closing page). It is never used
 *     for the cover, the narrative flow, the gallery, a seating page or a
 *     comparison page — the planner enforces that through `is_artcoustic_fallback`.
 *   - Images vary: one image from each category in turn before any category
 *     repeats, and no image is ever listed twice.
 *   - Archived library images are never offered.
 *   - It is never presented as the client's cinema: every fallback image carries
 *     the caption below, which the printed pack and the editor preview show.
 *   - Images the designer chooses by hand are ordinary project images, identified
 *     with artcousticImageLabel.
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

/** The identification shown with installation imagery chosen from the library. */
export const ARTCOUSTIC_INSTALLATION_LABEL = 'Illustrative installation image, not this client\u2019s room';

/** Whether a library category shows an Artcoustic installation rather than a product. */
export function isInstallationCategory(category) {
  return [
    ARTCOUSTIC_IMAGE_CATEGORY.CINEMA,
    ARTCOUSTIC_IMAGE_CATEGORY.MEDIA_ROOM,
    ARTCOUSTIC_IMAGE_CATEGORY.LIFESTYLE,
  ].includes(category);
}

/**
 * The identification that always travels with an image chosen from the library:
 * installation imagery says it is not the client's room; product photography
 * names the model when one is recorded.
 */
export function artcousticImageLabel({ category, product_model: productModel } = {}) {
  if (isInstallationCategory(category)) return ARTCOUSTIC_INSTALLATION_LABEL;
  if (category === ARTCOUSTIC_IMAGE_CATEGORY.DETAIL) return 'Artcoustic detail photography';
  const model = String(productModel || '').trim();
  return model ? `Artcoustic ${model}` : 'Artcoustic product photography';
}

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
    .filter((record) => record && record.file_url && record.archived !== true
      && ARTCOUSTIC_IMAGE_CATEGORIES.includes(record.category));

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
    editorialSubject: [record.product_model,record.name].filter(Boolean).join(' '),
  }));
}

/**
 * The images a proposal composes with: the project's own images and, only when
 * it has no usable image of its own, the approved Artcoustic imagery. A project
 * with any usable image is returned unchanged.
 */
export function withArtcousticFallback({ projectImages = [], fallbackRecords = [], seed = '' } = {}) {
  const project = Array.isArray(projectImages) ? projectImages : [];
  // Reserve different installation views for the two ends of a stock photography
  // sequence. Private photographs, dedicated placements and drawings keep priority.
  const selected = project.filter(isUsableInProposal);
  const stock = selected.filter(a => a.usage !== 'cover');
  const libraryOnly = stock.every(a => (a.artcoustic_library_id || a.artcoustic_label)
    && !a.section_target && (!a.image_purpose || a.image_purpose==='other') && !a.comparison_group && !a.seating_style
    && (!a.image_presentation || ['full_width','full-width'].includes(a.image_presentation)));
  if (libraryOnly && (!selected.length || stock.length)) {
    const approved = (fallbackRecords || []).filter(r => r.file_url && !r.archived);
    const rooms = approved.filter(r => ['cinema','media_room'].includes(r.category) &&
      !r.product_model && !/spitfire|sub\s*\d|loudspeaker|evolve|detail|equipment/i.test(r.name||''))
      .sort((a,b)=>String(a.file_name||a.name).localeCompare(String(b.file_name||b.name),'en',{numeric:true}));
    const used = new Set(project.map(a=>a.file_url));
    const extras = [];
    for (const r of rooms) {
      if(used.has(r.file_url))continue;
      const stem = String(r.file_name||r.id).replace(/\s*\(\d+\)(?=\.)/,'');
      if(used.has(stem))continue;
      used.add(stem);used.add(r.file_url);
      extras.push({id:'artcoustic-image-'+r.id,file_url:r.file_url,usage:'gallery',
        is_artcoustic_fallback:true,artcoustic_category:r.category,caption:ARTCOUSTIC_IMAGE_CAPTION,
        roomRole:extras.length?'opening':'closing'});
      if(extras.length===2)break;
    }
    if(extras.length){
      const enriched = project.map(a=>{
        const record=approved.find(r=>r.id===a.artcoustic_library_id||r.file_url===a.file_url);
        return {...a, editorialSubject:[record?.product_model,record?.name,a.artcoustic_label].filter(Boolean).join(' ')};
      });
      const pool = approved.filter(r=>!used.has(r.file_url));
      const others = [];
      if(!selected.length){
        for(const subject of [/architect|overhead|ceiling|surround|evolve/i,/sub\s*\d|subwoofer/i,/spitfire|\bq\s*\d/i]){
          const choice=pool.find(r=>!used.has(r.file_url)&&subject.test([r.product_model,r.name].join(' ')));
          if(choice){used.add(choice.file_url);others.push(...selectArtcousticFallbackImages({records:[choice],seed,limit:1}));}
        }
        if(others.length<3)others.push(...selectArtcousticFallbackImages({records:pool.filter(r=>!used.has(r.file_url)),seed,limit:3-others.length}));
      }
      return [...enriched,...extras,...others];
    }
  }
  if (hasProjectSpecificImagery(project)) return project;
  const fallback = selectArtcousticFallbackImages({ records: fallbackRecords, seed });
  return fallback.length > 0 ? [...project, ...fallback] : project;
}