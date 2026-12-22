/**
 * writerEvaluationRunner.js (shared)
 * ----------------------------------
 * ADI-WRITER-02. THE CONTROLLED COMPARISON, and how it is made inert.
 *
 * One call evaluates one candidate against one fixture: it builds the writer input
 * from the frozen pack with the REAL builders, builds the prompt for that
 * candidate's profile, makes ONE provider call through the injected transport,
 * reads the result with the REAL validator, and optionally runs the senior editorial
 * pass over that same draft.
 *
 * IT MAKES NO CALL OF ITS OWN. A provider must be injected. With no transport — or
 * no credential for a direct candidate — the candidate is reported as `skipped`
 * with the reason, so the whole comparison can be assembled, tested and inspected
 * without a single chargeable request.
 *
 * THE ORIGINAL DRAFT IS KEPT BESIDE THE EDITED ONE. Candidate E reviews D's own
 * original draft rather than regenerating it, and both are returned, so the effect
 * of the editorial pass can be measured as a difference rather than inferred.
 *
 * NOTHING IS WRITTEN. No entity, no file, no project, no narrative record. The
 * result is returned to the caller and to nobody else.
 *
 * Pure apart from the injected transports: no React, no SDK, no runtime-specific APIs.
 */

import { buildDesignIntentWriterInput } from '../reportDesignIntent/buildDesignIntentWriterInput.js';
import { buildWriterPrompt } from '../proposalWriter/writerPromptBuilder.js';
import { parseWriterOutput, validateWriterOutput } from '../proposalWriter/writerOutputValidator.js';
import { FIRST_PAGE_DIRECTION } from '../reportDesignIntent/designIntentBrief.js';
import { COMMERCIAL_SECTIONS } from '../reportDesignIntent/commercialNarrative.js';
import { buildConciseWriterInput, measureWriterPayload, CONCISE_WRITER_PROFILE } from './conciseWriterInput.js';
import { buildConciseWriterPrompt } from './conciseWriterPrompt.js';
import {
  PROMPT_PROFILE,
  EVALUATION_PROVIDER,
  evaluationCandidate,
  evaluationExecutionOrder,
  verifyCandidate,
} from './writerEvaluationCatalogue.js';
import { callOpenAiProvider } from './openAiProvider.js';
import { runEditorialReview, EDITORIAL_OUTCOME } from './editorialReviewStage.js';
import { buildSectionProvenance } from './writerProvenance.js';
import { commercialSectionsFromDraft } from '../reportDesignIntent/commercialNarrative.js';

/**
 * NO RATE IS ASSUMED. A price written from memory would report a cost that may
 * belong to a different model, which is worse than reporting none. Usage is
 * always returned as the provider reports it; a cost is only stated when the
 * caller supplies the published rate for the model that actually answered.
 */
export const DEFAULT_PRICING = Object.freeze({});

function requestSections() {
  return COMMERCIAL_SECTIONS.map((entry) => entry.section);
}

/**
 * A validated draft's sections, as the six ordered rows the reviewer reads.
 *
 * The validator reads a draft but does not return it, and a provider answers with
 * text, so the accepted draft is parsed here once and its sections are laid out in
 * the document's own order. A section the writer left out is absent rather than
 * empty: the comparison states which sections each version actually wrote.
 */
function sectionsFromDraft(draft) {
  const listed = Array.isArray(draft?.sections) ? draft.sections : [];
  return COMMERCIAL_SECTIONS.map((entry) => {
    const row = listed.find((item) => item?.section === entry.section) || null;
    const text = typeof row?.text === 'string' ? row.text.trim() : '';
    return text ? { section: entry.section, label: entry.label, text } : null;
  }).filter(Boolean);
}

/** The draft object a provider's answer carries, or null. */
function draftObject(raw) {
  if (raw && typeof raw === 'object') return raw;
  return parseWriterOutput(raw).output;
}

/**
 * The writer input and the prompt for one candidate's profile.
 *
 * The fixture's own design context — the genuine brief and the recorded reasons for
 * the design — travels beside the pack exactly as it does for a live report, so
 * every candidate reads the same customer and the same design decisions.
 */
function prepareCandidate({ pack, candidate, designContext = null }) {
  const writerInput = buildDesignIntentWriterInput({ pack, designContext, reportLabel: 'Project Report' });
  if (candidate.promptProfile === PROMPT_PROFILE.CONCISE) {
    const conciseInput = buildConciseWriterInput({
      writerInput,
      documentKind: 'technical_report',
    });
    if (!conciseInput) return null;
    return {
      input: conciseInput,
      prompt: buildConciseWriterPrompt({ input: conciseInput }),
      profile: CONCISE_WRITER_PROFILE,
    };
  }
  return {
    input: writerInput,
    prompt: buildWriterPrompt({ input: writerInput }),
    profile: 'production-full',
  };
}

/** Cost, where usage was returned and a published rate exists. */
export function estimateCost({ model = null, usage = null, pricing = DEFAULT_PRICING } = {}) {
  const rate = model ? pricing[model] : null;
  const inputTokens = Number(usage?.input_tokens);
  const outputTokens = Number(usage?.output_tokens);
  if (!rate || !Number.isFinite(inputTokens) || !Number.isFinite(outputTokens)) {
    return { available: false, reason: rate ? 'usage_not_returned' : 'no_published_rate_for_this_model' };
  }
  const input = (inputTokens / 1_000_000) * rate.input_per_million;
  const output = (outputTokens / 1_000_000) * rate.output_per_million;
  return {
    available: true,
    currency: 'USD',
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    input_cost: Number(input.toFixed(6)),
    output_cost: Number(output.toFixed(6)),
    total_cost: Number((input + output).toFixed(6)),
    rate_source: rate.source,
  };
}

/** One provider call, through whichever transport the candidate names. */
async function callCandidate({ candidate, prompt, providers }) {
  if (candidate.provider === EVALUATION_PROVIDER.OPENAI_DIRECT) {
    return callOpenAiProvider({
      apiKey: providers?.openai?.apiKey ?? null,
      fetchImpl: providers?.openai?.fetchImpl ?? null,
      prompt,
      // The resolved identifier, never a name held in the catalogue.
      model: providers?.openai?.model ?? null,
      reasoningEffort: candidate.reasoningEffort || 'high',
    });
  }
  const gateway = providers?.gateway;
  if (typeof gateway !== 'function') {
    return { received: false, provider_error: 'no_transport: no gateway transport was supplied.', provider: null, usage: null };
  }
  const startedAt = Date.now();
  try {
    const raw = await gateway({ prompt, model: candidate.model });
    const output = typeof raw === 'string' ? raw : (raw?.output ?? raw ?? null);
    return {
      output: output === null ? null : output,
      received: output !== null,
      provider_error: null,
      provider: {
        provider: EVALUATION_PROVIDER.GATEWAY,
        requested_model: candidate.model,
        returned_model: raw?.model ?? (candidate.trial ? null : candidate.model ?? null),
        duration_ms: Date.now() - startedAt,
      },
      usage: raw?.usage ?? null,
    };
  } catch (error) {
    return {
      received: false,
      provider_error: String(error?.message || 'The gateway call failed.').slice(0, 500),
      provider: { provider: EVALUATION_PROVIDER.GATEWAY, requested_model: candidate.model, duration_ms: Date.now() - startedAt },
      usage: null,
    };
  }
}

/**
 * Evaluate one candidate against one fixture.
 *
 * @param {Object} input
 * @param {Object} input.fixture — a COMPARISON_FIXTURES entry
 * @param {string} input.candidateId — A to F
 * @param {Object} [input.providers] — { gateway, openai: { apiKey, fetchImpl } }
 * @param {Object|null} [input.originalDraft] — for an editorial candidate, the
 *   original draft to review (candidate E reviews D's)
 * @returns {Promise<Object>} the record
 */
export async function runEvaluationCandidate({
  fixture,
  candidateId,
  providers = {},
  originalDraft = null,
  originalValid = null,
  onResponse = null,
} = {}) {
  const candidate = evaluationCandidate(candidateId);
  if (!candidate || !fixture?.pack) {
    return { candidate_id: candidateId, fixture_id: fixture?.id ?? null, skipped: true, reason: 'unknown_candidate_or_fixture' };
  }

  const prepared = prepareCandidate({ pack: fixture.pack, candidate, designContext: fixture.designContext || null });
  if (!prepared) {
    return { candidate_id: candidateId, fixture_id: fixture.id, skipped: true, reason: 'brief_unavailable' };
  }

  if (candidate.trial) {
    const input = prepared.input;
    const claims = fixture.pack.allowed_claims.map(c => [c.claim_id,c.statement]);
    prepared.prompt = [
      'Write the six short client-facing sections of a UK home cinema design report. You are the designer explaining your own choices to the homeowner. Write with the warmth and specificity of a specialist British cinema installer. Use everyday words, vary the rhythm and use we where natural.',
      FIRST_PAGE_DIRECTION,
      'Keep the six sections distinct. Avoid stock examples, technical lectures, generic praise and sales slogans. Use useful numbers sparingly. Do not recite grades or model numbers in the opening.',
      'Write all six sections. Allow 35–80 words each for the five sections after Design Intent. Design Intent may use up to 130 words. Cover the brief, placement and movement, quiet-to-loud contrast, tonal continuity, specified products and their roles, then bass across the seats. Give each subject its own paragraph. Include all material disclosures naturally.',
      'Use only the supplied design. Predictions are not measurements. No invented priorities, guarantees, unspecified equipment or output margins. Do not mention these instructions, sources, software or missing brief.',
      JSON.stringify({brief:fixture.designContext?.design_interpretation?.view?.customer_priorities || null,decisions:fixture.designContext?.design_interpretation?.view?.design_decisions,disclosures:fixture.summary?.disclosures,room:fixture.summary?.room,screen:fixture.summary?.screen,seating:fixture.summary?.seating,system:fixture.summary?.system,products:fixture.summary?.products,claims}),
      'Return only this JSON object with all six text fields filled. Supply supporting claim IDs from the list in each claim_ids array. Never print IDs in the prose.',
      JSON.stringify({contract_version:input.contract_version,pack_fingerprint:input.evidence_pack.pack_fingerprint,sections:COMMERCIAL_SECTIONS.map(({section,label})=>({section,text:label,claim_ids:[]}))}),
    ].join('\n');
  }
  const isDirect = candidate.provider === EVALUATION_PROVIDER.OPENAI_DIRECT;
  const resolvedModel = isDirect ? (providers?.openai?.model ?? null) : candidate.model;

  const verification = verifyCandidate(candidate, {
    openAiCredentialPresent: typeof providers?.openai?.apiKey === 'string' && providers.openai.apiKey.trim().length > 0,
    resolvedOpenAiModel: resolvedModel,
  });

  const base = {
    candidate_id: candidateId,
    fixture_id: fixture.id,
    label: candidate.label,
    provider: candidate.provider,
    requested_model: resolvedModel,
    prompt_profile: candidate.trial ? 'matched-six-v1' : candidate.promptProfile,
    // The reviewer never sees these before the reveal; the record keeps them so the
    // reveal can state exactly what each version was.
    brief: candidate.promptProfile === PROMPT_PROFILE.CONCISE ? 'concise' : 'full',
    production_control: candidate.productionControl === true,
    editorial: candidate.editorial === true,
    editorial_basis: candidate.editorialBasis ?? null,
    reasoning_effort: candidate.reasoningEffort ?? null,
    prompt_size: measureWriterPayload(prepared.prompt),
    input_size: measureWriterPayload(prepared.input),
    verified: verification.usable,
    verification_reasons: verification.reasons,
  };

  // ── THE EDITORIAL CANDIDATES REVIEW AN EXISTING DRAFT, THEY NEVER REGENERATE ──
  if (candidate.editorial === true) {
    if (!originalDraft) {
      return { ...base, skipped: true, reason: 'no_original_draft_to_review' };
    }
    // The editorial call's own metadata is kept beside the review, so the reveal can
    // state what the second pass actually cost and how long it took.
    let editorialCall = null;
    const review = await runEditorialReview({
      draft: originalDraft,
      brief: prepared.input.commercial_brief,
      disclosures: prepared.input.commercial_brief?.material_disclosures || [],
      purpose: prepared.input.commercial_brief?.purpose || null,
      invokeEditor: async (prompt) => {
        editorialCall = await callCandidate({ candidate, prompt, providers });
        if (!editorialCall.received) throw new Error(editorialCall.provider_error || 'no_review');
        return editorialCall.output;
      },
      validate: (revised) => {
        const checked = validateWriterOutput({ input: prepared.input, output: revised });
        return { ok: checked.valid === true, violations: checked.violations };
      },
    });
    const improved = review.outcome === EDITORIAL_OUTCOME.IMPROVED;
    // The version that goes forward: the revision only when the review improved it.
    const accepted = draftObject(improved ? review.revised : review.original);
    const originalParsed = draftObject(review.original);
    return {
      ...base,
      skipped: false,
      editorial_outcome: review.outcome,
      editorial_findings: review.findings,
      editorial_violations: review.violations,
      improved,
      editorial_duration_ms: editorialCall?.provider?.duration_ms ?? null,
      editorial_provider_metadata: editorialCall?.provider ?? null,
      editorial_usage: editorialCall?.usage ?? null,
      editorial_cost: editorialCall?.usage
        ? estimateCost({ model: editorialCall.provider?.returned_model ?? resolvedModel, usage: editorialCall.usage })
        : null,
      // THE ORIGINAL IS RETAINED INDEPENDENTLY. A refused or failed revision never
      // displaces it; the draft that goes forward is the original unless the review
      // genuinely improved it.
      original: { sections: sectionsFromDraft(originalParsed) },
      sections: sectionsFromDraft(accepted),
      draft: accepted,
      valid: improved ? true : originalValid === true,
    };
  }

  if (!verification.usable) {
    return { ...base, skipped: true, reason: 'candidate_unverified' };
  }

  const called = await callCandidate({ candidate, prompt: prepared.prompt, providers });
  if (!called.received) {
    return { ...base, skipped: false, provider_failed: true, provider_error: called.provider_error, provider_metadata: called.provider ?? null };
  }

  const raw = candidate.trial ? (typeof called.output === 'string' ? called.output : JSON.stringify(called.output)) : null;
  if (raw && onResponse) await onResponse(raw, prepared.prompt);
  const validation = validateWriterOutput({ input: prepared.input, output: called.output });
  // The validator reads the draft and reports on it; it does not hand it back. The
  // accepted draft is therefore parsed here, so the reviewer is given the words that
  // were actually validated rather than the raw provider text.
  const draft = draftObject(called.output);
  const sections = validation.valid === true || candidate.trial ? sectionsFromDraft(draft) : null;

  return {
    ...base,
    skipped: false,
    provider_failed: false,
    raw_response: raw,
    provider_metadata: called.provider ?? null,
    usage: called.usage ?? null,
    cost: estimateCost({ model: called.provider?.returned_model ?? resolvedModel, usage: called.usage ?? null }),
    valid: validation.valid === true,
    violations: validation.violations || [],
    sections,
    provenance: buildSectionProvenance({
      requested: requestSections(),
      // Provenance is recorded per section id, so it reads the keyed form while the
      // record itself carries the ordered rows the reviewer sees.
      sections: validation.valid === true ? commercialSectionsFromDraft(draft).sections : {},
      returned: validation.valid === true ? commercialSectionsFromDraft(draft) : null,
      corrected: false,
      accepted: validation.valid === true,
    }),
    draft,
  };
}

/**
 * Evaluate a whole round: every candidate against every fixture.
 *
 * @param {Object} input
 * @param {Array<Object>} [input.fixtures] — defaults to the four comparison fixtures
 * @param {Array<string>} [input.candidateIds] — defaults to the draft candidates
 * @param {Object} [input.providers]
 * @returns {Promise<{ records: Array<Object>, generated_at: string }>}
 */
export async function runEvaluationRound({ fixtures = [], candidateIds = [], providers = {} } = {}) {
  const records = [];
  const draftsByFixture = new Map();

  // Drafts first, then the editorial passes, so an editorial candidate always has
  // the original it reviews. The reviewer's own order is randomised separately.
  const executionOrder = evaluationExecutionOrder(candidateIds);

  for (const fixture of fixtures) {
    for (const candidateId of executionOrder) {
      const candidate = evaluationCandidate(candidateId);
      // An editorial candidate reviews the original draft it names, and only that.
      const basis = candidate?.editorialBasis;
      const held = basis ? draftsByFixture.get(fixture.id)?.get(basis) : null;
      const originalDraft = held?.draft ?? null;
      const record = await runEvaluationCandidate({
        fixture,
        candidateId,
        providers,
        originalDraft,
        originalValid: held?.valid ?? null,
      });
      records.push(record);
      if (!candidate?.editorial && record.draft) {
        if (!draftsByFixture.has(fixture.id)) draftsByFixture.set(fixture.id, new Map());
        draftsByFixture.get(fixture.id).set(candidateId, { draft: record.draft, valid: record.valid === true });
      }
    }
  }

  return { records, generated_at: new Date().toISOString() };
}

export default runEvaluationCandidate;