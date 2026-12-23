/**
 * sectionRewriteGuidance.js (shared)
 * ----------------------------------
 * ADI-WRITER-03A. Regenerating one proposal section builds its own request, and that
 * request never carried the approved product guidance or ADI Language the first
 * draft was written with. This supplies both from the existing authorities. It holds
 * no guidance of its own.
 */
import { buildAdiLanguageBlock } from '../adiLanguage/selectAdiLanguageGuidance.js';
import { sheetContext } from '../productSheetContext.js';
import { PROPOSAL_SECTION_FOR_WRITER_SECTION } from './writerSectionMapping.js';

/** The guidance for one version's frozen product schedule, exactly as a first draft reads it. */
export function productGuidanceForRows(rows) {
  return sheetContext({ options: [{ facts: { system: { products: rows } } }] }).product_sheet_guidance || null;
}

/**
 * @param {Object} input
 * @param {string} input.sectionType - the proposal section being regenerated
 * @param {Object|null} [input.snapshot] - the proposal's frozen engineering snapshot
 * @param {boolean} [input.comparison] - a comparison carries no single version's guidance
 * @param {Object|null} [input.writerInput] - the frozen input of the current generation,
 *   read only for the project characteristics that select relevant lessons
 */
export function buildSectionRewriteGuidance({ sectionType, snapshot = null, comparison = false, writerInput = null }) {
  const sections = Object.keys(PROPOSAL_SECTION_FOR_WRITER_SECTION)
    .filter((id) => PROPOSAL_SECTION_FOR_WRITER_SECTION[id] === sectionType);
  const language = buildAdiLanguageBlock({ sections, input: writerInput });
  const products = comparison ? null : productGuidanceForRows(snapshot?.system?.products_selected?.rows);
  return {
    language: language.selection,
    products,
    text: [
      language.block,
      ...(products ? [
        '=== APPROVED PRODUCT GUIDANCE (internal reading, never results) ===',
        'Use it to understand why the specified products suit this design. Never state a figure from it: only the authoritative project data above establishes what this cinema achieves.',
        JSON.stringify(products),
      ] : []),
    ].join('\n'),
  };
}

const FIGURE = /(\d+(?:\.\d+)?)\s*(dB|W|watts?|k?Hz|ohms?|Ω)(?![a-z])/gi;
const figures = (text) => [...String(text || '').matchAll(FIGURE)]
  .map(([, value, unit]) => `${Number(value)} ${unit.toLowerCase()}`);

/**
 * The first product reference figure a rewrite took from the guidance and printed as
 * though it belonged to this cinema, or null. `known` is everything the section was
 * already entitled to state.
 */
export function introducedReferenceFigure({ text, products, known }) {
  const reference = new Set((products?.specifications || [])
    .flatMap((spec) => Object.values(spec).flat())
    .filter((value) => typeof value === 'number'));
  const stated = new Set(figures(known));
  return figures(text).find((figure) => reference.has(Number.parseFloat(figure)) && !stated.has(figure)) || null;
}