/**
 * editorialEditValidation.js (shared)
 * ------------------------------------
 * THE SEPARATION OF EDITORIAL CONTROL FROM ENGINEERING AUTHORITY (PROPOSAL-05D.1R.1).
 *
 * The full writer contract is how ADI WRITES a proposal. It is a long list of
 * rules about voice, vocabulary, structure and length as well as about facts.
 * A dealer correcting a sentence is not writing under that contract, and ADI
 * accepting a suggestion into a historic draft is not re-writing the draft. So
 * a change to saved wording is judged on three things only:
 *
 *   WHAT CHANGED       only the sections whose wording actually changed are read.
 *                      An untouched section, including a section the document has
 *                      since retired (Appendix Notes), is never re-judged.
 *   WHAT IS NEW        a rule hit the copy being edited already carried is not
 *                      the edit's fault, so only hits the edit ADDS are reported.
 *   WHAT KIND          DEALER mode reports factual conflicts alone: a figure, level,
 *                      product, quantity or performance claim the frozen evidence
 *                      does not state. FULL mode (ADI's own suggestions) also holds
 *                      the changed wording to today's complete writing authority.
 *
 * OMISSION IS NOT CONTRADICTION. Removing a figure, a model name or a sentence is
 * never a factual conflict: nothing is asserted that the evidence could disagree
 * with. Only what the edit newly states can conflict with the frozen design.
 *
 * The frozen evidence pack, the engineering snapshot and every fingerprint are
 * only READ here. The same evidence vocabulary and the same writer validator
 * decide what is a conflict, so there is no second rule set to drift.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { validateWriterOutput } from '../proposalWriter/writerOutputValidator.js';
import { WRITER_REJECTION, isRetiredWriterSection } from '../proposalWriter/writerContractSchema.js';
import { MULTI_CABINET_REASONS } from '../proposalWriter/writerMultiCabinetRules.js';
import { packVocabulary } from '../proposalWriter/writerVocabulary.js';
import { plainIssue, sectionLabel } from './proposalEditEditorCopy.js';
import { editorialProductViolations, productToken } from './editorialProductValidation.js';

/** Who wrote the changed wording, and so which rules it is held to. */
export const EDIT_VALIDATION_MODE = Object.freeze({
  /** A dealer's own wording: factual accuracy and document structure only. */
  DEALER: 'dealer',
  /** ADI's wording: the complete current writing authority, on the changed sections. */
  FULL: 'full',
});

/**
 * The rejections that are about the design rather than about how it is written.
 * Voice, vocabulary, style, comparative language, commentary and word count are
 * deliberately absent: they govern what ADI writes, not what a dealer may say.
 */
const FACTUAL_CODES = new Set([
  WRITER_REJECTION.SCHEMA_VIOLATION,
  WRITER_REJECTION.UNSUPPORTED_CLAIM,
  WRITER_REJECTION.BLOCKED_CLAIM,
  WRITER_REJECTION.MISSING_CLAIM_ID,
  WRITER_REJECTION.INVENTED_BENEFIT,
  WRITER_REJECTION.CHANGED_PARAMETER_VALUE,
  WRITER_REJECTION.CHANGED_LEVEL,
  WRITER_REJECTION.UNSELECTED_PRODUCT,
  WRITER_REJECTION.EXTRA_PRODUCT,
  WRITER_REJECTION.COLLAPSED_SCREEN_CHANNEL,
  WRITER_REJECTION.UNSUPPORTED_RECOMMENDATION,
  WRITER_REJECTION.UNSUPPORTED_IMPROVEMENT,
  WRITER_REJECTION.P20_BASS_CONTRADICTION,
  WRITER_REJECTION.SCOPE_MISMATCH,
  WRITER_REJECTION.ASSUMED_PARAMETER_MENTION,
  WRITER_REJECTION.TIMBRE_INTER_GROUP_MATCH,
  WRITER_REJECTION.TONAL_SCOPE_STRETCH,
  WRITER_REJECTION.OPTION_COPY_MISSING,
  WRITER_REJECTION.MULTI_CABINET_CHANNEL,
]);

/**
 * Whether a rejection is a factual conflict with the frozen design.
 *
 * A centre-channel rejection is factual only where the copy MISSTATES the
 * arrangement (more channels than the design places, or the wrong cabinet count).
 * A copy that simply does not describe it is an omission, which is the dealer's
 * choice to make.
 */
export function isFactualViolation(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.code === WRITER_REJECTION.MULTI_CABINET_CHANNEL) {
    return String(entry.detail || '').split(':')[0] !== MULTI_CABINET_REASONS.OMITTED;
  }
  return FACTUAL_CODES.has(entry.code);
}

const clone = (value) => JSON.parse(JSON.stringify(value));
const list = (value) => (Array.isArray(value) ? value : []);
const textOf = (sections, id) => {
  const found = list(sections).find((entry) => entry?.section === id);
  return typeof found?.text === 'string' ? found.text.trim() : '';
};

/** The section IDs whose wording differs from the copy being edited. */
export function changedSectionIds(editedSections, baseSections) {
  const changed = new Set();
  for (const entry of list(editedSections)) {
    const id = entry?.section;
    if (typeof id !== 'string' || isRetiredWriterSection(id)) continue;
    if (textOf(editedSections, id) !== textOf(baseSections, id)) changed.add(id);
  }
  return changed;
}

/** The draft the writer validator reads: the live sections only, never a retired one. */
function draftFor(input, sections) {
  return {
    contract_version: input?.contract_version ?? null,
    pack_fingerprint: input?.evidence_pack?.pack_fingerprint ?? null,
    sections: clone(list(sections).filter((entry) => !isRetiredWriterSection(entry?.section))),
  };
}

/** Whether a writer rejection is about a named product, its role or its quantity. */
const isProductDetail = (entry) => /^(?:product_|unselected)/.test(String(entry?.detail || ''))
  || entry?.code === WRITER_REJECTION.UNSELECTED_PRODUCT;

const keyOf = (entry) => `${entry.code}|${entry.section ?? ''}|${entry.detail ?? ''}`;

/**
 * Judge one change to saved wording.
 *
 * @param {Object} input
 * @param {Object} input.generation — the frozen generation the copy belongs to
 * @param {Array<Object>} input.editedSections — the copy after the change
 * @param {Array<Object>} [input.baseSections] — the copy being changed
 * @param {string} [input.mode] — EDIT_VALIDATION_MODE
 * @returns {Object} a validateWriterOutput-shaped result restricted to what the
 *   change adds: { valid, violations, ... }
 */
export function validateEditorialChange({
  generation = null,
  editedSections = null,
  baseSections = [],
  mode = EDIT_VALIDATION_MODE.DEALER,
} = {}) {
  const frozen = generation?.gpt_input ?? null;
  if (!frozen || typeof frozen !== 'object') {
    throw new Error(
      'An edited copy is read against the frozen GPT input of the generation it edits: without it there is no contract to hold the edit to.',
    );
  }
  const relevant = (entry) => mode === EDIT_VALIDATION_MODE.FULL || isFactualViolation(entry);
  const edited = validateWriterOutput({ input: frozen, output: draftFor(frozen, editedSections) });
  const changed = changedSectionIds(editedSections, baseSections);

  // The product, role and quantity the wording states are read against the
  // specified system whatever the name's punctuation (PROPOSAL-05D.1R.3). Where
  // that finds the discrepancy the writer validator also reports, it is reported
  // once, in the plain words that name the correct specified product.
  const pack = frozen.evidence_pack ?? null;
  const productFindings = editorialProductViolations({ pack, sections: liveCopySections(editedSections), only: changed });
  const covered = new Set(productFindings.map((entry) => `${entry.section}|${productToken(entry.token)}`));
  const writerViolations = list(edited.violations).filter((entry) => !(
    isProductDetail(entry) && covered.has(`${entry.section}|${productToken(String(entry.detail).split(':').pop())}`)
  ));

  // What the copy being changed already carried is allowed, one for one.
  const allowance = new Map();
  if (list(baseSections).length > 0) {
    const base = validateWriterOutput({ input: frozen, output: draftFor(frozen, baseSections) });
    for (const entry of [
      ...list(base.violations),
      ...editorialProductViolations({ pack, sections: liveCopySections(baseSections) }),
    ].filter(relevant)) {
      allowance.set(keyOf(entry), (allowance.get(keyOf(entry)) || 0) + 1);
    }
  }

  const violations = [];
  for (const entry of [...writerViolations, ...productFindings]) {
    if (!relevant(entry)) continue;
    if (isRetiredWriterSection(entry.section)) continue;
    if (entry.section && !changed.has(entry.section)) continue;
    const left = allowance.get(keyOf(entry)) || 0;
    if (left > 0) {
      allowance.set(keyOf(entry), left - 1);
      continue;
    }
    violations.push(entry);
  }

  return {
    ...edited,
    valid: violations.length === 0,
    violations,
    validation_mode: mode,
    reviewed_sections: [...changed],
  };
}

/**
 * The complete-document check at issue and export.
 *
 * The full validator still reads the whole copy. Two things are taken out of its
 * answer: anything about a section the document has retired, and the style rules
 * on wording a dealer wrote (any section that differs from the generated copy),
 * which was already held to the factual rules when it was saved.
 */
export function documentCopyViolations({ violations = [], copy = [], generatedSections = [] } = {}) {
  const changed = changedSectionIds(copy, generatedSections);
  return list(violations).filter((entry) => {
    if (isRetiredWriterSection(entry?.section)) return false;
    if (entry?.section && changed.has(entry.section)) return isFactualViolation(entry);
    return true;
  });
}

/**
 * The product discrepancies the document's DEALER-CHANGED sections state, read at
 * issue and export against the frozen specification. Sections still exactly as
 * generated were validated when they were written and are not re-read here.
 */
export function documentProductViolations({ pack = null, copy = [], generatedSections = [] } = {}) {
  return editorialProductViolations({
    pack,
    sections: liveCopySections(copy),
    only: changedSectionIds(copy, generatedSections),
  });
}

/** The copy as the document validator reads it: live sections only. */
export function liveCopySections(copy) {
  return list(copy).filter((entry) => !isRetiredWriterSection(entry?.section));
}

const excerpt = (value) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > 140 ? `${text.slice(0, 137)}…` : text;
};

const afterColon = (detail) => String(detail || '').split(':').slice(1).join(':');

/** One conflict, said as concisely as it can be, naming what conflicts. */
function messageFor(entry, vocabulary) {
  // A product finding already carries its own words, naming the specified product.
  if (typeof entry.explanation === 'string' && entry.explanation) return entry.explanation;
  const detail = String(entry.detail || '');
  const token = detail.split(':').pop();
  switch (entry.code) {
    case WRITER_REJECTION.CHANGED_PARAMETER_VALUE: {
      if (detail.startsWith('product_quantity_not_stated_by_the_reports:')) {
        return `The quantity given for ${token} does not match the verified equipment list. Correct the quantity or remove it.`;
      }
      const figure = afterColon(detail);
      const unit = figure.split(' ').slice(1).join(' ');
      const stated = unit
        ? [...(vocabulary?.measurements || [])].filter((item) => item.endsWith(` ${unit}`)).slice(0, 3)
        : [];
      return `“${figure}” is not a figure in the verified design${stated.length ? ` (the design states ${stated.join(', ')})` : ''}. Use a stated figure or remove it.`;
    }
    case WRITER_REJECTION.CHANGED_LEVEL:
      return `“${token}” is not the performance level the verified design records${detail.startsWith('P') ? ` for ${detail.split(':')[0]}` : ''}. Use the recorded level or remove it.`;
    case WRITER_REJECTION.UNSELECTED_PRODUCT:
      return `“${token}” is not part of this design’s specified equipment. Use a specified model or remove it.`;
    case WRITER_REJECTION.EXTRA_PRODUCT:
      return detail.startsWith('product_role_not_the_one_the_option_uses:')
        ? `“${token}” is described in a role this design does not use it for.`
        : `“${token}” belongs to a different design option, not this one.`;
    case WRITER_REJECTION.COLLAPSED_SCREEN_CHANNEL:
      return 'The screen stage is described differently from the specified left, right and centre arrangement.';
    case WRITER_REJECTION.MULTI_CABINET_CHANNEL:
      return detail.startsWith(MULTI_CABINET_REASONS.MULTIPLIED)
        ? 'The physical centre cabinets are described as more channels than the design places.'
        : 'The number of centre cabinets does not match the verified specification.';
    case WRITER_REJECTION.P20_BASS_CONTRADICTION:
      return 'This claims bass that is consistent from seat to seat, which the saved bass result does not support. Describe the bass output instead.';
    case WRITER_REJECTION.SCOPE_MISMATCH:
    case WRITER_REJECTION.TIMBRE_INTER_GROUP_MATCH:
    case WRITER_REJECTION.TONAL_SCOPE_STRETCH:
      return 'This states a result for a group of seats or speakers that the verified design does not state at that scope.';
    case WRITER_REJECTION.INVENTED_BENEFIT:
    case WRITER_REJECTION.UNSUPPORTED_IMPROVEMENT:
    case WRITER_REJECTION.UNSUPPORTED_RECOMMENDATION:
    case WRITER_REJECTION.MISSING_CLAIM_ID:
    case WRITER_REJECTION.UNSUPPORTED_CLAIM:
    case WRITER_REJECTION.BLOCKED_CLAIM:
      return 'This states a performance result the saved reports do not support. Reword it or remove the claim.';
    default:
      return plainIssue(entry, 'single');
  }
}

/**
 * The conflicts of a change, each as { section, label, message, quote }: what
 * conflicts, where, and what to do. Replaces the generic verified-design warning.
 */
export function explainEditConflicts({ violations = [], generation = null, proposalMode = 'single' } = {}) {
  const vocabulary = packVocabulary(generation?.gpt_input?.evidence_pack);
  const seen = new Set();
  const found = [];
  for (const entry of list(violations)) {
    const message = messageFor(entry, vocabulary);
    const key = `${entry.section || ''}|${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({
      section: entry.section || null,
      label: sectionLabel(entry.section, proposalMode),
      message,
      quote: excerpt(entry.sentence || entry.clause) || null,
    });
  }
  return found;
}

/** One line for a toast or an error: the first conflict, and how many more. */
export function conflictSummary(conflicts) {
  const [first] = list(conflicts);
  if (!first) return 'This change conflicts with the verified design.';
  const lead = `${first.label ? `${first.label}: ` : ''}${first.message}`;
  const more = conflicts.length - 1;
  return more > 0 ? `${lead} (${more} more to check.)` : lead;
}