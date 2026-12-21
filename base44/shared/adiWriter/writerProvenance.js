/**
 * writerProvenance.js (shared)
 * ----------------------------
 * ADI-WRITER-02. WHAT HAPPENED TO EACH SECTION, kept so it can be established later.
 *
 * A rendered document shows text. It does not show whether a section was written by
 * the writer and accepted as returned, repaired by the bounded correction, omitted
 * because this design had nothing to say, or replaced by a deterministic fallback.
 * Those are four different facts and they have different consequences, so they are
 * recorded rather than inferred from the words on the page.
 *
 * WHAT IS RECORDED: the section id, the state, and a short fixed-vocabulary reason.
 * WHAT IS NEVER RECORDED: the copy itself, a prompt, a provider response, a
 * credential, a client name, an address or anything a reader could not already see
 * in the document. The record is diagnostic metadata, not a second copy of the
 * document.
 *
 * The engineering identity a narrative was written against is already carried by the
 * saved record (evidence fingerprints, geometry, pictures). This adds the per-section
 * account beside it and never replaces it.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/** What happened to one section. */
export const SECTION_PROVENANCE = Object.freeze({
  /** Written by the provider and accepted as returned. */
  ACCEPTED: 'accepted',
  /** Written, refused, then repaired by the bounded correction and accepted. */
  CORRECTED: 'corrected',
  /** Requested, returned empty: this design has nothing to say here. */
  OMITTED: 'omitted',
  /** Absent from an accepted record, and printed from the deterministic authority. */
  FALLBACK: 'fallback',
  /** No narrative exists for this report at all. */
  UNAVAILABLE: 'unavailable',
});

/** The states that describe a generated narrative. */
const GENERATED_STATES = Object.freeze([
  SECTION_PROVENANCE.ACCEPTED,
  SECTION_PROVENANCE.CORRECTED,
  SECTION_PROVENANCE.OMITTED,
]);

/**
 * The per-section account of one accepted (or refused) generation.
 *
 * @param {Object} input
 * @param {Array<string>} input.requested — the section ids that were asked for
 * @param {Object} [input.sections] — the accepted sections, keyed by record key
 * @param {Object} [input.returned] — { sections: Object, returned: Array<string> } from
 *   commercialSectionsFromDraft
 * @param {boolean} [input.corrected] — whether the accepted draft came from the
 *   bounded correction
 * @param {boolean} [input.accepted] — whether anything was accepted at all
 * @returns {Object} { sections: { [section]: { state, reason } }, summary }
 */
export function buildSectionProvenance({
  requested = [],
  sections = {},
  returned = null,
  corrected = false,
  accepted = false,
} = {}) {
  const asked = Array.isArray(requested) ? requested : [];
  const answered = Array.isArray(returned?.returned) ? returned.returned : [];
  const carried = (sections && typeof sections === 'object') ? sections : {};
  const record = {};

  for (const section of asked) {
    if (!accepted) {
      record[section] = { state: SECTION_PROVENANCE.UNAVAILABLE, reason: 'no_accepted_narrative' };
      continue;
    }
    const present = Object.prototype.hasOwnProperty.call(carried, section)
      || Object.prototype.hasOwnProperty.call(carried, keyFor(section));
    if (!present) {
      record[section] = {
        state: SECTION_PROVENANCE.OMITTED,
        reason: answered.includes(section) ? 'returned_empty' : 'not_returned',
      };
      continue;
    }
    record[section] = {
      state: corrected ? SECTION_PROVENANCE.CORRECTED : SECTION_PROVENANCE.ACCEPTED,
      reason: corrected ? 'bounded_wording_correction' : 'accepted_as_returned',
    };
  }

  return {
    sections: record,
    summary: {
      accepted: countState(record, SECTION_PROVENANCE.ACCEPTED),
      corrected: countState(record, SECTION_PROVENANCE.CORRECTED),
      omitted: countState(record, SECTION_PROVENANCE.OMITTED),
      unavailable: countState(record, SECTION_PROVENANCE.UNAVAILABLE),
    },
  };
}

/** The record key a writer section id is saved under. */
function keyFor(section) {
  return section === 'decision_summary' ? 'design_intent' : section;
}

function countState(record, state) {
  return Object.values(record).filter((entry) => entry?.state === state).length;
}

/**
 * How a section that is not in the narrative is presented: this is the ONE place
 * that decides whether the document may print a deterministic fallback.
 *
 * An accepted narrative that OMITTED a section is an editorial decision by the
 * writer, taken because the design had nothing to say: the document prints nothing
 * there. A section that is absent because there is no narrative at all — or because
 * the record predates the coordinated narrative — is the deterministic authority's
 * own territory, and it may fill it.
 *
 * @param {Object} input
 * @param {Object|null} [input.provenance] — buildSectionProvenance output
 * @param {string} [input.section]
 * @param {boolean} [input.narrativePresent] — whether any narrative exists
 * @param {boolean} [input.legacyRecord] — whether the record predates the sections
 * @returns {{ mayFallback: boolean, state: string, reason: string }}
 */
export function fallbackDecision({ provenance = null, section = null, narrativePresent = false, legacyRecord = false } = {}) {
  const entry = provenance?.sections?.[section] || null;
  if (entry?.state === SECTION_PROVENANCE.OMITTED) {
    return { mayFallback: false, state: SECTION_PROVENANCE.OMITTED, reason: entry.reason };
  }
  if (entry?.state === SECTION_PROVENANCE.ACCEPTED || entry?.state === SECTION_PROVENANCE.CORRECTED) {
    return { mayFallback: false, state: entry.state, reason: entry.reason };
  }
  if (!narrativePresent) {
    return {
      mayFallback: true,
      state: SECTION_PROVENANCE.UNAVAILABLE,
      reason: legacyRecord ? 'legacy_record' : 'no_accepted_narrative',
    };
  }
  return { mayFallback: true, state: SECTION_PROVENANCE.FALLBACK, reason: 'section_absent_from_accepted_record' };
}

/** True when a state describes a generated narrative. */
export function isGeneratedState(state) {
  return GENERATED_STATES.includes(state);
}

export default buildSectionProvenance;