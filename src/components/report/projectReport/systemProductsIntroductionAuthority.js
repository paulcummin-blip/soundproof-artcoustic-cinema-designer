/**
 * systemProductsIntroductionAuthority.js
 * --------------------------------------
 * ADI-WRITER-02 (defect C). WHETHER THE SYSTEM & PRODUCTS PAGE PRINTS AN
 * INTRODUCTION, and which one.
 *
 * There are four different reasons the page may have no accepted copy, and they do
 * not mean the same thing:
 *
 *   - INTENTIONAL OMISSION — the writer was asked for the section and returned it
 *     empty, because this design had nothing to say there. The page states the
 *     schedule and nothing else. Printing the assembled fallback here would
 *     reinstate the very paragraph the omission removed.
 *   - MISSING FROM AN ACCEPTED RECORD — the section was not returned at all. This
 *     is not a decision, so the deterministic authority may fill it.
 *   - LEGACY RECORD — the narrative predates the coordinated sections and never had
 *     one. The deterministic authority may fill it.
 *   - NO NARRATIVE AT ALL — nothing was ever accepted. The deterministic authority
 *     fills it, exactly as it always did.
 *
 * The per-section provenance recorded at acceptance is the only authority that can
 * tell the first from the rest, so it is read here and nowhere inferred.
 *
 * Pure: no React, no DOM, no side effects.
 */

import { buildSystemProductsIntroduction } from './systemProductsIntroduction';

/** What the page will print, and why. */
export const SYSTEM_PRODUCTS_INTRODUCTION = Object.freeze({
  ACCEPTED: 'accepted',
  OMITTED: 'omitted',
  FALLBACK: 'fallback',
  UNAVAILABLE: 'unavailable',
});

/**
 * Resolve the page's introduction.
 *
 * @param {Object} input
 * @param {string|null} [input.commercialIntroduction] — the accepted section text
 * @param {Object|null} [input.provenanceEntry] — the recorded per-section state
 * @param {boolean} [input.narrativePresent] — whether an accepted narrative exists
 * @param {boolean} [input.legacyRecord] — whether the record predates the sections
 * @param {Object|null} [input.productsSelected] — the report's own product schedule
 * @returns {{ text: string|null, state: string }}
 */
export function resolveSystemProductsIntroduction({
  commercialIntroduction = null,
  provenanceEntry = null,
  narrativePresent = false,
  legacyRecord = false,
  productsSelected = null,
} = {}) {
  const accepted = typeof commercialIntroduction === 'string' && commercialIntroduction.trim().length > 0
    ? commercialIntroduction.trim()
    : null;

  // The recorded state decides first: it is the only evidence of a decision.
  const state = provenanceEntry?.state || null;
  if (state === 'omitted') {
    return { text: null, state: SYSTEM_PRODUCTS_INTRODUCTION.OMITTED };
  }
  if (accepted) {
    return { text: accepted, state: SYSTEM_PRODUCTS_INTRODUCTION.ACCEPTED };
  }
  if (state === 'accepted' || state === 'corrected') {
    // Recorded as written, but no text survived: nothing is invented to replace it.
    return { text: null, state: SYSTEM_PRODUCTS_INTRODUCTION.UNAVAILABLE };
  }

  const fallback = buildSystemProductsIntroduction({ productsSelected });
  if (!fallback) {
    return { text: null, state: SYSTEM_PRODUCTS_INTRODUCTION.UNAVAILABLE };
  }
  return {
    text: fallback,
    state: SYSTEM_PRODUCTS_INTRODUCTION.FALLBACK,
    ...(narrativePresent || legacyRecord ? {} : {}),
  };
}

export default resolveSystemProductsIntroduction;