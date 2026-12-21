/**
 * commercialSectionCatalogue.js
 * -----------------------------
 * ADI-LANG-02. The six commercial sections of the Technical Report, as the
 * REPORT RENDERS AND REVIEWS THEM.
 *
 * The writing authority for these sections lives on the server, in the shared
 * report-only catalogue (`base44/shared/reportDesignIntent/commercialNarrative.js`):
 * that is what the writer is asked for, what the validator reads and what the
 * saved record is keyed by. The browser never imports server modules, so this
 * file is the PRESENTATION MIRROR of that catalogue: the record keys, the
 * headings the designer sees and the order the document reads them in.
 *
 * It states no requirement, no word limit and no rule of its own. If a section
 * id or a label changes on the server it changes here too, and a key this file
 * does not list is simply never displayed — a stored section is never dropped
 * from the record, only left unrendered.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/** The Design Intent's record key: the one section every report always has. */
export const DESIGN_INTENT_KEY = 'design_intent';

/** The six sections, in the order the report reads them. */
export const COMMERCIAL_SECTION_CATALOGUE = Object.freeze([
  { key: DESIGN_INTENT_KEY, label: 'Design Intent' },
  { key: 'spatial_resolution', label: 'Spatial Resolution' },
  { key: 'dynamic_range', label: 'Dynamic Range' },
  { key: 'timbre_matching', label: 'Timbre Matching' },
  { key: 'system_products', label: 'System & Products' },
  { key: 'subwoofer_system', label: 'The Subwoofer System' },
]);

/** One section definition by record key, or null. */
export function commercialSectionEntry(key) {
  return COMMERCIAL_SECTION_CATALOGUE.find((entry) => entry.key === key) || null;
}

/** The heading for one record key, or null when it is not a commercial section. */
export function commercialSectionLabel(key) {
  return commercialSectionEntry(key)?.label || null;
}

/**
 * The commercial narrative a saved record carries, in canonical shape.
 *
 * A record written before the coordinated narrative existed carries one `text`,
 * which is the Design Intent: it is read as such. A record written under this
 * revision carries `sections`, keyed by record key. Nothing is inferred, nothing
 * is regenerated and a missing section is never filled from anywhere.
 *
 * @param {Object|null} record — the saved narrative record
 * @returns {{ available: boolean, sections: Object, designIntent: string|null }}
 */
export function readCommercialNarrative(record) {
  const empty = { available: false, sections: {}, designIntent: null };
  if (!record || typeof record !== 'object' || Array.isArray(record)) return empty;
  const stored = (record.sections && typeof record.sections === 'object' && !Array.isArray(record.sections))
    ? record.sections
    : null;
  const sections = {};
  for (const entry of COMMERCIAL_SECTION_CATALOGUE) {
    const value = stored ? stored[entry.key] : null;
    const text = typeof value === 'string' ? value.trim() : '';
    if (text) sections[entry.key] = text;
  }
  const legacy = typeof record.text === 'string' ? record.text.trim() : '';
  if (!sections[DESIGN_INTENT_KEY] && legacy) sections[DESIGN_INTENT_KEY] = legacy;
  return {
    available: Object.keys(sections).length > 0,
    sections,
    designIntent: sections[DESIGN_INTENT_KEY] || null,
  };
}

export default COMMERCIAL_SECTION_CATALOGUE;