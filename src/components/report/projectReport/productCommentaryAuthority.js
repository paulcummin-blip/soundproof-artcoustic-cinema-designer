/**
 * productCommentaryAuthority.js
 * -----------------------------
 * ADI-WRITER-03B. Which accepted product explanations THIS report may show.
 *
 * Reading only: nothing here writes or calls a provider. An explanation is shown while
 * the saved report still stands on the evidence it was written from and the schedule
 * still states the same models, quantities, roles and positions. Otherwise the report
 * uses its own wording. The keys, layers, limits and signature mirror
 * base44/shared/reportDesignIntent/productCommentarySubjects.js, which the browser
 * cannot import; the parity test compares them.
 */
import { presentWholeDecibelFigures } from '@/components/report/reportNumberPresentation';

export const PRODUCT_COMMENTARY_CATALOGUE = Object.freeze([
  { key: 'p2-system-architecture', label: 'Speaker layout', layers: ['lcr', 'surrounds', 'overheads'], max: 230 },
  { key: 'p5', label: 'Surround spacing', layers: ['surrounds'], max: 190 },
  { key: 'p9', label: 'Overhead spacing', layers: ['overheads'], max: 190 },
  { key: 'best-listening-area', label: 'Level matching', layers: ['lcr', 'surrounds', 'overheads'], max: 150 },
  { key: 'front-soundstage-dynamic-range', label: 'Screen output', layers: ['lcr'], max: 230 },
  { key: 'non-screen-dynamic-range', label: 'Surround and overhead output', layers: ['surrounds', 'overheads'], max: 230 },
  { key: 'timbre-consistency', label: 'Surround tone', layers: ['surrounds', 'overheads'], max: 230 },
  { key: 'screen-coverage', label: 'Screen tone', layers: ['lcr'], max: 220 },
  { key: 'bass-extension', label: 'Bass extension', layers: ['subwoofers'], max: 220 },
  { key: 'p19-rsp', label: 'Bass at the reference seat', layers: ['subwoofers'], max: 190 },
  { key: 'bass-consistency', label: 'Bass between seats', layers: ['subwoofers'], max: 220 },
]);

/** The parameters explained on their own card: no illustrated page has room for them. */
export const CARD_COMMENTARY = Object.freeze({ 16: 'screen-coverage', 18: 'bass-extension', 20: 'bass-consistency' });

/** The illustrated page that explains a parameter, so its card need not explain it again. */
export const PAGE_COMMENTARY = Object.freeze({
  2: 'p2-system-architecture', 4: 'best-listening-area', 5: 'p5', 6: 'best-listening-area', 9: 'p9', 10: 'best-listening-area',
  12: 'front-soundstage-dynamic-range', 13: 'non-screen-dynamic-range', 17: 'timbre-consistency', 19: 'p19-rsp',
});

function entrySignature(text) {
  const value = String(text || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!value || value === 'NONE SPECIFIED') return null;
  const side = value.match(/\((FRONT|REAR)\)/)?.[1] || '';
  const bare = value.replace(/\([^)]*\)/g, '').replace(/CENTRE CABINETS/g, '').trim();
  const [, name, count] = bare.match(/^(.*?)(?:\s*[×X]\s*(\d+))?$/);
  return `${name.trim()}*${Number(count) || 1}${side ? `@${side}` : ''}`;
}

export function productSignature(products, layers) {
  return layers.map((layer) => {
    // The parameter pages name the same schedule layer `subs`.
    const values = [products?.[layer] ?? (layer === 'subwoofers' ? products?.subs : null)].flat().filter(Boolean).flatMap((value) => String(value).split(/,\s*/));
    return `${layer}=${values.map(entrySignature).filter(Boolean).sort().join('+')}`;
  }).join(';');
}

const FINGERPRINTS = ['engineeringFingerprint', 'calculationFingerprint', 'seatPriorityFingerprint'];

/**
 * @returns {Record<string, { text: string, state: 'written'|'omitted' }>} by subject. A
 *   subject that is absent has no usable explanation and keeps the report's own wording.
 */
export function resolveProductCommentary({ saved = null, currentSourceFingerprints = null, productsSelected = null }) {
  const commentary = saved?.status === 'accepted' ? saved.product_commentary : null;
  if (!commentary?.entries || !productsSelected) return {};
  const moved = FINGERPRINTS.some((key) => (commentary.evidence_fingerprints?.[key] || null) !== (currentSourceFingerprints?.[key] || null));
  if (moved) return {};
  const shown = {};
  for (const { key, layers } of PRODUCT_COMMENTARY_CATALOGUE) {
    const entry = commentary.entries[key];
    if (!entry || entry.state === 'refused' || entry.products !== productSignature(productsSelected, layers)) continue;
    shown[key] = { state: entry.state, text: entry.state === 'written' ? presentWholeDecibelFigures(entry.text) : '' };
  }
  return shown;
}

/**
 * A parameter card's wording once the report has been explained. A card prints an
 * accepted explanation only where no illustrated page does. Where that page has been
 * dealt with, or the explanation was left out, the card states its result and does not
 * explain it a second time. The page planner still chooses how much of it fits.
 */
export function withProductCommentary(narrative, paramId, commentary) {
  const own = commentary?.[CARD_COMMENTARY[paramId]];
  if (!narrative || !(own || commentary?.[PAGE_COMMENTARY[paramId]])) return narrative;
  return { ...narrative, full: own?.state === 'written' ? own.text : narrative.compact };
}

/** The product explanations this design can still print, for review. */
export function editableProductSubjects(record, productsSelected) {
  const entries = record?.product_commentary?.entries || {};
  return PRODUCT_COMMENTARY_CATALOGUE.filter(({ key, layers }) => (
    entries[key] && productsSelected && entries[key].products === productSignature(productsSelected, layers)));
}

/** The commentary with the dealer's wording applied. Unchanged entries are left as ADI wrote them. */
export function editProductCommentary(commentary, drafts, { editedBy = null, now = null } = {}) {
  if (!commentary?.entries) return commentary || null;
  const entries = Object.fromEntries(Object.entries(commentary.entries).map(([key, entry]) => {
    const text = String(drafts[key] ?? entry.text ?? '').replace(/\s+/g, ' ').trim();
    if (text === (entry.text || '')) return [key, entry];
    return [key, {
      ...entry, text, state: text ? 'written' : 'omitted', edited: true, edited_by: editedBy, edited_at: now,
      original_text: entry.original_text ?? entry.text ?? '',
    }];
  }));
  return { ...commentary, entries };
}