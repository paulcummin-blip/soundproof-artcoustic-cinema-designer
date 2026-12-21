/**
 * conciseWriterInput.js (shared)
 * ------------------------------
 * ADI-WRITER-02. THE ALTERNATIVE WRITER INPUT, and how its size is measured.
 *
 * The concise path does not replace the writer contract. It carries exactly the
 * same input the existing builder produced — the frozen pack, the claims, the
 * section set, the word limits and the output schema — and adds ONE block: the
 * concise commercial brief. Validation, section mapping and every evidence control
 * therefore read the same objects they always did.
 *
 * What changes is what the PROMPT says. The concise prompt states the brief, the
 * sections and the grounding rule, and does not reproduce the pack, the strength
 * stories, the interpretation or the accumulated rule list. That is the whole
 * experiment: same evidence, same validator, fewer and clearer instructions.
 *
 * The input is marked with its own profile name so an evaluation record can never
 * confuse the two paths, and so a draft written by the concise path is not
 * mistaken for a draft written by the production one.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { buildCommercialBrief, COMMERCIAL_BRIEF_VERSION } from './commercialBriefBuilder.js';
import { COMMERCIAL_IDENTITY_VERSION } from './commercialWriterIdentity.js';

/** The profile name every concise draft is filed under. */
export const CONCISE_WRITER_PROFILE = 'concise-commercial-v1';

/**
 * The same writer input, carrying the concise brief.
 *
 * @param {Object} input
 * @param {Object} input.writerInput — the full input from the existing builder
 * @param {string} [input.documentKind] — the document the brief is written for
 * @returns {Object|null} the concise input, or null when no brief could be built
 */
export function buildConciseWriterInput({ writerInput, documentKind = null } = {}) {
  const brief = buildCommercialBrief({ writerInput, documentKind });
  if (!brief) return null;
  return {
    ...writerInput,
    writer_profile: CONCISE_WRITER_PROFILE,
    commercial_brief: brief,
    commercial_brief_version: COMMERCIAL_BRIEF_VERSION,
    commercial_identity_version: COMMERCIAL_IDENTITY_VERSION,
  };
}

/** A deterministic size figure for one payload, for the comparison record. */
export function measureWriterPayload(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? null);
  const characters = text ? text.length : 0;
  return {
    characters,
    // Four characters per token is the conventional English approximation. It is
    // labelled as an estimate because it is not a tokenizer measurement.
    estimated_tokens: Math.ceil(characters / 4),
    estimate_basis: 'characters/4',
  };
}

export default buildConciseWriterInput;