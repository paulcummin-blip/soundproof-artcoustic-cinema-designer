/**
 * writerEvaluationCatalogue.js (shared)
 * -------------------------------------
 * ADI-WRITER-02. THE SIX COMPARISON CANDIDATES, and the check that decides whether
 * a candidate can actually be run.
 *
 * A candidate is a PROVIDER, a MODEL and a PROMPT PROFILE. Nothing else. Two
 * candidates that differ only in prompt measure the prompt; two that differ only in
 * provider measure the provider. The catalogue states each one exactly, so a result
 * can never be attributed to the wrong variable.
 *
 * A GATEWAY ALIAS IS NOT A MODEL IDENTIFIER. The gateway reports the alias it was
 * asked for. The direct OpenAI adapter reports the model the provider says it used.
 * Those are different statements, and a result is only ever labelled with the one
 * its own path actually returned.
 *
 * THE PRODUCTION CONTROL IS THE PRODUCTION WRITER'S OWN MODEL. Candidates A and B
 * name the model the Production writer itself defaults to, resolved through that
 * writer's own configuration authority rather than restated here. A comparison whose
 * control is "whatever the gateway picks today" measures the gateway's default, not
 * the writer the dealers actually use.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { WRITER_DEFAULT_MODEL } from '../proposalWriter/writerPromptBuilder.js';

/**
 * The gateway model the Client Proposal used before ADI-WRITER-03A, kept as the
 * comparison control so old rounds stay readable. It no longer describes live
 * writing: both documents use premiumWriter.js, which this harness never changes.
 */
export const PRODUCTION_WRITER_MODEL = WRITER_DEFAULT_MODEL;

/** The prompt profiles a candidate may use. */
export const PROMPT_PROFILE = Object.freeze({
  CURRENT_FULL: 'current_full',
  CONCISE: 'concise',
});

/** The providers a candidate may use. */
export const EVALUATION_PROVIDER = Object.freeze({
  GATEWAY: 'base44-ai-gateway',
  OPENAI_DIRECT: 'openai',
});

/**
 * The model identifiers the platform currently documents for its AI gateway. A
 * candidate that names an id outside this list is reported as unverified rather
 * than silently attempted: an unlisted id is not evidence that a model exists.
 */
export const VERIFIED_GATEWAY_MODELS = Object.freeze([
  'automatic',
  'gemini_3_8_flash',
  'gpt_6_luna',
  'claude-sonnet-5',
  'claude_opus_5_5',
  'gpt_6_sol',
  'claude_fable_5_1',
  'glm_5_2',
  'gpt_6_3_astra',
  // The Production writer's own default. It is verified by being the model the live
  // writer configuration names, which is stronger evidence than a documented list.
  'gpt_6_astra',
]);

/**
 * THE SIX CANDIDATES.
 *
 * A — the production baseline: the Production writer's own model, named explicitly,
 *     with the full current prompt. This is the control.
 * B — the same model, explicitly, with the concise brief: the prompt experiment on
 *     its own, so A and B differ in exactly one thing.
 * C — an explicitly selected premium gateway model with the concise brief: the
 *     gateway-model experiment on its own.
 * D — a direct premium OpenAI GPT with the concise brief and high reasoning: the
 *     provider-and-model experiment.
 * E — D's own original draft, then a separate editorial review: the second-pass
 *     experiment, measured against D's draft rather than against a fresh one.
 * F — C's own original draft, then the same editorial review. THE BASIS IS FIXED
 *     HERE, BEFORE ANY DRAFT EXISTS, so the choice cannot depend on knowing which
 *     draft scores best. C is chosen because it is the same prompt as B on an
 *     explicitly named model, so the editorial pass is measured on the gateway
 *     candidate whose model is stated rather than defaulted.
 */
export const EVALUATION_CANDIDATES = Object.freeze([
  {
    id: 'A',
    label: 'Production writer model, current full prompt',
    provider: EVALUATION_PROVIDER.GATEWAY,
    model: PRODUCTION_WRITER_MODEL,
    modelNote: `the Production writer's own model, taken from its configuration authority (${PRODUCTION_WRITER_MODEL})`,
    productionControl: true,
    promptProfile: PROMPT_PROFILE.CURRENT_FULL,
    editorial: false,
  },
  {
    id: 'B',
    label: 'Production writer model, concise brief',
    provider: EVALUATION_PROVIDER.GATEWAY,
    model: PRODUCTION_WRITER_MODEL,
    modelNote: `the same model as A, stated explicitly (${PRODUCTION_WRITER_MODEL}); only the prompt differs`,
    productionControl: true,
    promptProfile: PROMPT_PROFILE.CONCISE,
    editorial: false,
  },
  {
    id: 'C',
    label: 'Premium gateway model, concise brief',
    provider: EVALUATION_PROVIDER.GATEWAY,
    model: 'gpt_6_3_astra',
    modelNote: 'explicitly selected from the platform gateway model list',
    promptProfile: PROMPT_PROFILE.CONCISE,
    editorial: false,
  },
  {
    id: 'D',
    label: 'Direct OpenAI premium GPT, concise brief, high reasoning',
    provider: EVALUATION_PROVIDER.OPENAI_DIRECT,
    model: null,
    modelRole: 'openai_premium',
    modelNote: 'resolved at run time from the models the OpenAI account itself reports; no identifier is assumed',
    promptProfile: PROMPT_PROFILE.CONCISE,
    reasoningEffort: 'high',
    editorial: false,
  },
  {
    id: 'E',
    label: 'Direct OpenAI premium GPT, then senior editorial review',
    provider: EVALUATION_PROVIDER.OPENAI_DIRECT,
    model: null,
    modelRole: 'openai_premium',
    modelNote: 'the editorial pass reviews D\'s own original draft, never a regenerated one',
    promptProfile: PROMPT_PROFILE.CONCISE,
    reasoningEffort: 'high',
    editorial: true,
    editorialBasis: 'D',
  },
  {
    id: 'F',
    label: 'Premium gateway model draft, then senior editorial review',
    provider: EVALUATION_PROVIDER.GATEWAY,
    model: 'gpt_6_3_astra',
    modelNote: "the editorial pass reviews C's own original draft; the basis was fixed before the run",
    promptProfile: PROMPT_PROFILE.CONCISE,
    editorial: true,
    editorialBasis: 'C',
    editorialBasisRecorded: 'fixed_before_run: C is the gateway candidate whose model is explicitly named, so the editorial pass is measured on a stated model rather than a default',
  },
]);

// New comparisons hold the writing instructions fixed. Keep A–F for old round replay.
export const MODEL_TRIAL = Object.freeze([
  ['G', PRODUCTION_WRITER_MODEL], ['H','gpt_6_3_astra'],
  ['I','claude-sonnet-5'], ['J','claude_opus_5_5'], ['K','gemini_3_8_flash'], ['L',null],
].map(([id,model]) => ({
  id, model, label: model || 'Direct OpenAI',
  provider: model ? EVALUATION_PROVIDER.GATEWAY : EVALUATION_PROVIDER.OPENAI_DIRECT,
  reasoningEffort: model ? null : 'high', promptProfile:PROMPT_PROFILE.CONCISE,
  trial:true, editorial:false, productionControl:false,
})));

/** One candidate by id, or null. */
export function evaluationCandidate(id) {
  return [...EVALUATION_CANDIDATES,...MODEL_TRIAL].find((entry) => entry.id === id) || null;
}

/** The candidates that make exactly one provider call. */
export const DRAFT_CANDIDATES = Object.freeze(
  EVALUATION_CANDIDATES.filter((entry) => entry.editorial !== true).map((entry) => entry.id),
);

/**
 * WHICH ORIGINAL DRAFT EACH EDITORIAL CANDIDATE REVIEWS, recorded before any draft
 * exists so the choice can never be made by looking at the scores.
 */
export const EDITORIAL_BASES = Object.freeze(
  Object.fromEntries(
    EVALUATION_CANDIDATES
      .filter((entry) => entry.editorial === true && entry.editorialBasis)
      .map((entry) => [entry.id, entry.editorialBasis]),
  ),
);

/**
 * The order candidates are actually generated in: every draft first, then the
 * editorial passes, so an editorial candidate always has the original it reviews.
 * The order a reviewer SEES is a separate, randomised order.
 */
export function evaluationExecutionOrder(candidateIds = []) {
  const listed = candidateIds.filter((id) => evaluationCandidate(id));
  const drafts = listed.filter((id) => evaluationCandidate(id).editorial !== true);
  const editorial = listed.filter((id) => evaluationCandidate(id).editorial === true);
  return [...drafts, ...editorial];
}

/**
 * Whether a candidate can be run, and why not where it cannot.
 *
 * A DIRECT CANDIDATE NEEDS TWO FACTS: a credential, and a model identifier the
 * account itself listed. Neither is assumed, so a missing either way is reported
 * as a reason rather than attempted against a guessed model.
 *
 * @param {Object} candidate
 * @param {Object} [input]
 * @param {boolean} [input.openAiCredentialPresent] — whether the secret is configured
 * @param {string|null} [input.resolvedOpenAiModel] — the identifier resolved from the account
 * @param {Array<string>} [input.gatewayModels] — the models the platform documents
 * @returns {{ usable: boolean, reasons: Array<string> }}
 */
export function verifyCandidate(
  candidate,
  { openAiCredentialPresent = false, resolvedOpenAiModel = null, gatewayModels = VERIFIED_GATEWAY_MODELS } = {},
) {
  const reasons = [];
  if (!candidate) return { usable: false, reasons: ['no_candidate'] };

  if (candidate.provider === EVALUATION_PROVIDER.OPENAI_DIRECT) {
    if (!openAiCredentialPresent) reasons.push('openai_credential_absent');
    if (!resolvedOpenAiModel) reasons.push('openai_model_unresolved');
  } else if (candidate.provider === EVALUATION_PROVIDER.GATEWAY) {
    if (candidate.model && !gatewayModels.includes(candidate.model)) {
      reasons.push(`gateway_model_unverified:${candidate.model}`);
    }
  } else {
    reasons.push(`unknown_provider:${candidate.provider}`);
  }

  return { usable: reasons.length === 0, reasons };
}

export default EVALUATION_CANDIDATES;