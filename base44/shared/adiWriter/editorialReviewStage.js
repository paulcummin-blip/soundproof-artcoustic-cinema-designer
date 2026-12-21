/**
 * editorialReviewStage.js (shared)
 * --------------------------------
 * ADI-WRITER-02. THE SEPARATE SENIOR-EDITOR PASS, and every way it can end.
 *
 * This is not the factual correction. The correction repairs a draft that broke a
 * validation rule. This pass reads a draft that already PASSED and asks a second,
 * independent editorial judgement whether a professional cinema designer would be
 * comfortable putting those words in front of a client.
 *
 * The editor receives the original complete draft, the concise approved brief with
 * its material disclosures, and the document's purpose. It is told what it may do
 * (improve the writing, or leave strong writing alone) and what it may never do
 * (introduce a product, a fact, a figure, an engineering claim, a customer
 * preference or an unsupported comparison).
 *
 * THREE RULES MAKE IT SAFE:
 *
 *   1. THE ORIGINAL IS RETAINED. The caller keeps the untouched draft and this
 *      module returns it beside any revision, so the two can always be compared.
 *      Nothing here writes, and nothing overwrites the original.
 *   2. A FAILED REVISION NEVER DISPLACES A VALID DRAFT. The revised draft must
 *      pass the surface's OWN validator, cite no claim the original did not cite,
 *      and introduce no figure the original and the brief do not both already
 *      state. A revision that fails any of those is refused and the original stands.
 *   3. UNCHANGED IS A RESULT. An editor that finds nothing to improve says so, and
 *      the original is kept rather than re-saved with different spacing.
 *
 * Pure apart from the injected call: no React, no SDK, no runtime-specific APIs.
 */

/** What became of one editorial pass. */
export const EDITORIAL_OUTCOME = Object.freeze({
  IMPROVED: 'improved',
  UNCHANGED: 'unchanged',
  REFUSED: 'refused',
  PROVIDER_FAILED: 'provider_failed',
  NOTHING_TO_REVIEW: 'nothing_to_review',
  NO_REVIEWER: 'no_reviewer',
});

const MAX_ERROR_LENGTH = 500;

/** The editorial standard, stated to the editor once. */
export const EDITORIAL_STANDARD = [
  'You are a senior commercial editor at a British cinema design house, reviewing a colleague\'s draft before it reaches a client.',
  'Judge it as a reader would: is the British English natural, is the reasoning persuasive, does it sound like one particular cinema and one particular customer, is the product justification real, is anything repeated, is there technical detail that does not help the customer, and would the designer be comfortable presenting it.',
  'You may improve the writing and you may leave strong writing exactly as it is. Better wording is often simpler.',
  'YOU MAY NOT introduce a product, a fact, a figure, a level, an engineering claim, a customer preference, a comparison or a reason the draft does not already contain. Every figure, product name, quantity, level and limitation in your revision is one the draft already states.',
  'Do not add a heading, a sign-off, a note, an introduction or a closing line. Do not write about the writing.',
].join(' ');

/** One line per section, so the editor knows the shape it must return. */
function sectionShape(draft) {
  const listed = Array.isArray(draft?.sections) ? draft.sections : [];
  return listed.map((row) => ({
    section: row?.section ?? null,
    claim_ids: Array.isArray(row?.claim_ids) ? row.claim_ids : [],
  }));
}

/**
 * Build the editorial review prompt.
 *
 * @param {Object} input
 * @param {Object} input.draft — the complete draft that already passed validation
 * @param {Object|null} [input.brief] — the concise commercial brief
 * @param {Array<string>} [input.disclosures] — the material disclosures
 * @param {string} [input.purpose] — the document's purpose
 */
export function buildEditorialReviewPrompt({ draft, brief = null, disclosures = [], purpose = null } = {}) {
  return [
    EDITORIAL_STANDARD,
    '',
    ...(purpose ? ['=== THE DOCUMENT ===', purpose, ''] : []),
    ...(brief?.customer_priorities ? ['=== THE CUSTOMER ===', brief.customer_priorities, ''] : []),
    ...(Array.isArray(disclosures) && disclosures.length > 0
      ? ['=== WHAT MUST STAY SAID, ONCE, IN PROPORTION ===', ...disclosures.map((line) => `- ${line}`), '']
      : []),
    ...(brief?.permissible_claims?.length
      ? ['=== THE FACTS AVAILABLE TO THIS DOCUMENT ===',
        ...brief.permissible_claims.map((claim) => `- [${claim.claim_id}] ${claim.may_state}`), '']
      : []),
    '=== THE DRAFT ===',
    JSON.stringify({ sections: Array.isArray(draft?.sections) ? draft.sections : [] }, null, 2),
    '',
    '=== RETURN ===',
    'JSON only, with exactly these keys: sections, editorial_findings.',
    'sections: the complete revised draft, every section id in the same order, each with section, text and claim_ids.',
    `Cite only the claim IDs each section already cites. The sections and their permitted citations are: ${JSON.stringify(sectionShape(draft))}.`,
    'editorial_findings: an array of { section, issue, severity } describing what you changed and why, where severity is "minor" or "material". Empty when you changed nothing.',
    'If the draft is already strong, return its sections unchanged and an empty findings list.',
  ].join('\n');
}

/** Every figure-with-unit the text states, as written. */
function figuresOf(value) {
  const found = new Set();
  const pattern = /[-−+]?\d+(?:\.\d+)?\s*(?:dB[A-Z]?|Hz|kHz|°|%|m|mm|cm|inch|in\b|")/gi;
  let match = pattern.exec(String(value || ''));
  while (match) {
    found.add(match[0].replace(/\s+/g, '').toLowerCase());
    match = pattern.exec(String(value || ''));
  }
  return found;
}

/**
 * Every way a revision departs from what it is allowed to change.
 *
 * @returns {Array<{code, section, detail}>}
 */
export function editorialRevisionViolations({ draft, revised, brief = null } = {}) {
  const violations = [];
  const original = Array.isArray(draft?.sections) ? draft.sections : [];
  const next = Array.isArray(revised?.sections) ? revised.sections : [];

  const originalIds = original.map((row) => row?.section);
  const nextIds = next.map((row) => row?.section);
  if (originalIds.length !== nextIds.length || originalIds.some((id, index) => id !== nextIds[index])) {
    violations.push({ code: 'editorial_sections_changed', section: null, detail: 'the revised draft changed the section set or its order' });
    return violations;
  }

  // The facts the editor is allowed to use: everything the draft states, plus the
  // brief's own claim statements.
  const allowedFigures = new Set();
  for (const row of original) for (const figure of figuresOf(row?.text)) allowedFigures.add(figure);
  for (const claim of (Array.isArray(brief?.permissible_claims) ? brief.permissible_claims : [])) {
    for (const figure of figuresOf(claim?.may_state)) allowedFigures.add(figure);
  }

  for (const row of next) {
    const before = original.find((entry) => entry?.section === row?.section) || null;
    const beforeClaims = new Set(Array.isArray(before?.claim_ids) ? before.claim_ids : []);
    const afterClaims = Array.isArray(row?.claim_ids) ? row.claim_ids : [];
    for (const id of afterClaims) {
      if (!beforeClaims.has(id)) {
        violations.push({
          code: 'editorial_new_citation',
          section: row?.section ?? null,
          detail: `the revision cited ${id}, which the draft did not cite`,
        });
      }
    }
    for (const figure of figuresOf(row?.text)) {
      if (!allowedFigures.has(figure)) {
        violations.push({
          code: 'editorial_new_figure',
          section: row?.section ?? null,
          detail: `the revision introduced ${figure}, which neither the draft nor the brief states`,
        });
      }
    }
  }

  return violations;
}

function flat(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function revisedTexts(revised) {
  return (Array.isArray(revised?.sections) ? revised.sections : [])
    .map((row) => flat(row?.text))
    .join(' ');
}

/**
 * Run one editorial review.
 *
 * @param {Object} input
 * @param {Object} input.draft — the draft that passed validation (never modified)
 * @param {Object|null} [input.brief]
 * @param {Function} input.invokeEditor — the reviewer call, returning the revision
 * @param {Function} [input.validate] — the surface's own validator, called with the
 *   revised draft and returning { ok, violations }
 * @returns {Promise<Object>} { outcome, original, revised, findings, violations }
 */
export async function runEditorialReview({
  draft = null,
  brief = null,
  disclosures = [],
  purpose = null,
  invokeEditor = null,
  validate = null,
} = {}) {
  const original = draft;
  const base = { original, revised: null, findings: [], violations: [], outcome: EDITORIAL_OUTCOME.UNCHANGED };

  if (!draft || !Array.isArray(draft.sections) || draft.sections.length === 0) {
    return { ...base, outcome: EDITORIAL_OUTCOME.NOTHING_TO_REVIEW };
  }
  if (typeof invokeEditor !== 'function') {
    return { ...base, outcome: EDITORIAL_OUTCOME.NO_REVIEWER };
  }

  let raw = null;
  try {
    raw = await invokeEditor(buildEditorialReviewPrompt({ draft, brief, disclosures, purpose }));
  } catch (error) {
    return {
      ...base,
      outcome: EDITORIAL_OUTCOME.PROVIDER_FAILED,
      detail: String(error?.message || 'The editorial call failed.').slice(0, MAX_ERROR_LENGTH),
    };
  }

  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim());
    } catch {
      return { ...base, outcome: EDITORIAL_OUTCOME.REFUSED, violations: [{ code: 'editorial_unreadable', detail: 'the revision was not valid JSON' }] };
    }
  }

  const revised = { ...draft, sections: Array.isArray(parsed?.sections) ? parsed.sections : [] };
  const findings = Array.isArray(parsed?.editorial_findings) ? parsed.editorial_findings : [];

  const violations = editorialRevisionViolations({ draft, revised, brief });

  if (violations.length === 0 && typeof validate === 'function') {
    let checked = null;
    try {
      checked = await validate(revised);
    } catch (error) {
      checked = { ok: false, violations: [{ code: 'validator_failed', detail: String(error?.message || '') }] };
    }
    if (checked?.ok !== true) {
      violations.push(...(Array.isArray(checked?.violations) ? checked.violations : [{ code: 'editorial_validation_failed' }]));
    }
  }

  if (violations.length > 0) {
    return { ...base, revised, findings, violations, outcome: EDITORIAL_OUTCOME.REFUSED };
  }

  if (flat(revisedTexts(revised)) === flat(revisedTexts(draft))) {
    return { ...base, revised, findings, outcome: EDITORIAL_OUTCOME.UNCHANGED };
  }

  return { ...base, revised, findings, outcome: EDITORIAL_OUTCOME.IMPROVED };
}

export default runEditorialReview;