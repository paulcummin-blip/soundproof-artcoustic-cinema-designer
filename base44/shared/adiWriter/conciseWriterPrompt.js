/**
 * conciseWriterPrompt.js (shared)
 * -------------------------------
 * ADI-WRITER-02. THE CONCISE WRITER PROMPT — one request, the brief, the sections.
 *
 * This is the prompt the alternative path sends. It is deliberately short:
 *
 *   1. the commercial identity and the document's purpose (commercialWriterIdentity);
 *   2. the brief (commercialBriefBuilder): the customer, the room, what is
 *      specified, why, what it achieves, what must be said honestly, and the
 *      scoped facts with the claim that grounds each one;
 *   3. the sections this document asks for, with their labels and word limits —
 *      and, for the Technical Report, one line of purpose each;
 *   4. the grounding rule and the output shape, unchanged from the contract;
 *   5. the protections that are not negotiable.
 *
 * It does NOT reproduce the frozen pack, the strength-story ranking, the full
 * interpretation, the blocked claims or the accumulated rule list. Those still
 * travel in the input, so the validator reads them; the writer simply is not asked
 * to.
 *
 * Pure: no React, no SDK, no runtime-specific APIs. No provider call is made here.
 */

import { commercialBriefBlock } from './commercialBriefBuilder.js';
import { COMMERCIAL_SURPLUS_DIRECTION } from './commercialSurplusGuard.js';
import {
  ALLOWED_CLAIM_PREFIX,
  BLOCKED_CLAIM_PREFIX,
  WRITER_OUTPUT_KEYS,
  WRITER_OUTPUT_MODE,
  WRITER_OUTPUT_SECTION_KEYS,
} from '../proposalWriter/writerContractSchema.js';

/** One line of purpose per report section, so the brief stays a brief. */
const REPORT_SECTION_PURPOSE = Object.freeze({
  decision_summary: 'What this cinema is for, and the one design idea that matters most in it.',
  spatial_resolution: 'What the loudspeaker layout does for the listener.',
  dynamic_range: 'The contrast between the quietest and the most demanding moments.',
  timbre_matching: 'How the sound holds its character across the room.',
  system_products: 'Why these particular products were specified.',
  subwoofer_system: 'Why this subwoofer specification, quantity and deployment.',
});

function sectionLines(input) {
  const sections = Array.isArray(input?.section_requirements) ? input.section_requirements : [];
  return sections.map((entry) => {
    const purpose = REPORT_SECTION_PURPOSE[entry.section];
    const limit = entry.word_limit ? ` (up to ${entry.word_limit} words)` : '';
    const optional = entry.optional === true ? ' — return it empty if this design has nothing to say here' : '';
    return `- ${entry.section}: ${entry.title || entry.section}${limit}${purpose ? `. ${purpose}` : ''}${optional}`;
  });
}

/**
 * Build the concise prompt.
 *
 * @param {Object} input
 * @param {Object} input.input — the concise writer input (buildConciseWriterInput)
 * @param {string|null} [input.correctionBlock] — the bounded correction, when this
 *   call is a correction of a refused draft
 * @returns {string}
 */
export function buildConciseWriterPrompt({ input, correctionBlock = null } = {}) {
  const brief = input?.commercial_brief || null;
  const sections = sectionLines(input);

  return [
    'You are writing the commercial narrative of a Sound Proof cinema document.',
    '',
    commercialBriefBlock(brief),
    '',
    '=== THE SECTIONS THIS DOCUMENT ASKS FOR ===',
    ...(sections.length > 0 ? sections : ['- (the contract states the sections)']),
    '',
    '=== HOW TO GROUND WHAT YOU SAY ===',
    `Every client-facing statement about the design or its performance cites, in that section's claim_ids, the ${ALLOWED_CLAIM_PREFIX}… ID whose entry above states it.`,
    'Copy every figure, level, product name and quantity exactly as the brief states it. Never round, convert, restate, estimate or introduce one.',
    `Never cite a ${BLOCKED_CLAIM_PREFIX}… ID, and never state a fact that is not in the brief.`,
    'Where the brief has nothing for a section, return that section empty rather than filling it with praise.',
    '',
    '=== PROTECTIONS THAT ARE NOT NEGOTIABLE ===',
    COMMERCIAL_SURPLUS_DIRECTION,
    'Never state that a predicted result is measured, guaranteed or confirmed on site.',
    'Never name a product the specification does not list, and never state or imply a comparison with an option this document does not present.',
    'No em dashes. No stock connectives at the head of a sentence (Furthermore, Moreover, Additionally, Subsequently, In conclusion, It is important to note that). No generic marketing phrases.',
    'Never write about the writing, the analysis, the software or the evidence.',
    '',
    ...(correctionBlock ? ['=== CORRECTION REQUIRED ===', correctionBlock, ''] : []),
    '=== OUTPUT ===',
    `Return JSON only, mode ${WRITER_OUTPUT_MODE}, with exactly these top-level keys: ${WRITER_OUTPUT_KEYS.join(', ')}.`,
    `Each section carries exactly: ${WRITER_OUTPUT_SECTION_KEYS.join(', ')}.`,
    'Copy the first two values exactly. Replace only the text and claim_ids in this JSON structure, retaining all section IDs in order.',
    JSON.stringify({ contract_version: input?.contract_version, pack_fingerprint: input?.evidence_pack?.pack_fingerprint,
      sections: (input?.section_requirements || []).map(({section}) => ({section, text: '', claim_ids: []})) }),
    'Write in the voice of the cinema designer. Omit internal grades, fractional decibels and output margins. Explain only specified decisions, without proposing new equipment.',
    'Describe decisions directly. Avoid the words recommend, recommended and recommendation throughout, even when quoting the brief or a viewing range. Describe any outer-seat limitation in plain language and preserve its full meaning.',
    'State any outstanding measurements as a separate scheduling fact. Do not add a subject-to-confirmation disclaimer. Avoid assessed at, grading terminology and references to ADI.',
    'No commentary, no explanation, no text outside the JSON.',
  ].join('\n');
}

export default buildConciseWriterPrompt;