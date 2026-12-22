/**
 * test/adi-writer-02-premium-writer.test.mjs
 * ------------------------------------------
 * ADI-WRITER-02. The controlled comparison's own guarantees, proved without a
 * provider: no chargeable request is made by any test here.
 *
 *   - the P14 numerical-surplus protection refuses the MEANING, not a word list;
 *   - the whole-decibel presentation rule touches decibels and nothing else;
 *   - the concise brief is materially smaller than the production prompt;
 *   - a candidate that cannot be run says so instead of being attempted;
 *   - the editorial pass never displaces a valid draft, and never lets a revision
 *     introduce a fact;
 *   - an intentional omission is distinguished from a legacy record;
 *   - the comparison runner makes no call without an injected transport.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  commercialSurplusViolations,
  surplusSubjectClaimIds,
} from '../base44/shared/adiWriter/commercialSurplusGuard.js';
import {
  runEditorialReview,
  editorialRevisionViolations,
  EDITORIAL_OUTCOME,
} from '../base44/shared/adiWriter/editorialReviewStage.js';
import {
  EVALUATION_CANDIDATES,
  verifyCandidate,
  evaluationCandidate,
} from '../base44/shared/adiWriter/writerEvaluationCatalogue.js';
import { COMPARISON_FIXTURES } from '../base44/shared/adiWriter/comparisonFixtures.js';
import { buildDesignIntentWriterInput } from '../base44/shared/reportDesignIntent/buildDesignIntentWriterInput.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { buildConciseWriterInput, measureWriterPayload } from '../base44/shared/adiWriter/conciseWriterInput.js';
import { buildConciseWriterPrompt } from '../base44/shared/adiWriter/conciseWriterPrompt.js';
import { runEvaluationCandidate } from '../base44/shared/adiWriter/writerEvaluationRunner.js';
import {
  OPENAI_MODELS_URL,
  callOpenAiProvider,
  listOpenAiModels,
  resolveOpenAiPremiumModel,
} from '../base44/shared/adiWriter/openAiProvider.js';
import { blindRound, versionOrder } from '../base44/shared/adiWriter/blindAcceptance.js';
import { buildSectionProvenance, fallbackDecision } from '../base44/shared/adiWriter/writerProvenance.js';
import { commercialSectionViolations } from '../base44/shared/reportDesignIntent/commercialSectionGuards.js';
import { presentWholeDecibelFigures } from '../src/components/report/reportNumberPresentation.js';

const osprey = COMPARISON_FIXTURES[0];

/* ─────────────── B. the surplus protection reads meaning ─────────────── */

test('the reported Osprey sentence is refused without any banned word being decisive', () => {
  const text = 'The design offers a predicted bass capability of 120.37 dBC against the selected 112 dBC target, a margin of 8.37 dB.';
  const violations = commercialSurplusViolations({ section: 'dynamic_range', text });
  assert.ok(violations.length > 0, 'the sentence is refused');
  assert.ok(violations.every((entry) => entry.code === 'p14_surplus_promotion'));
});

test('a stated difference is refused even with no reserve vocabulary at all', () => {
  // No "headroom", "spare", "margin", "reserve" and no comparison word: only the
  // arithmetic. A word list passes this; the guard must not.
  const text = 'The subwoofers reach 120 dB where the target is 112 dB, which is 8 dB.';
  assert.ok(commercialSurplusViolations({ text }).length > 0);
});

test('the target and a capability figure offered together are refused on their own', () => {
  const text = 'The selected target is 112 dB and the predicted capability is 120 dB.';
  assert.ok(commercialSurplusViolations({ text }).length > 0);
});

test('a legitimate single-figure statement passes', () => {
  const text = 'The four SUB2-12 subwoofers carry the low-frequency weight of a film score, and the response extends to 26 Hz at the -3 dB point.';
  assert.equal(commercialSurplusViolations({ text }).length, 0);
});

test('the protection applies to every commercial section of the report, not the subwoofer one', () => {
  const text = 'There is 8 dB of unused playback headroom above the target.';
  for (const section of ['spatial_resolution', 'dynamic_range', 'timbre_matching', 'system_products', 'subwoofer_system']) {
    assert.ok(commercialSectionViolations({ section, text }).length > 0, section);
  }
});

test('a claim whose subject is the difference is withheld from the brief', () => {
  const claims = [
    { claim_id: 'claim_delta', statement: 'The predicted capability exceeds the selected target by 8 dB of headroom.' },
    { claim_id: 'claim_extension', statement: 'The response extends to 26 Hz at the -3 dB point.' },
  ];
  assert.deepEqual(surplusSubjectClaimIds(claims), ['claim_delta']);
});

/* ─────────────── A. whole decibels, and nothing else ─────────────── */

test('predicted output figures are presented in whole decibels', () => {
  assert.equal(presentWholeDecibelFigures('120.37 dBC'), '120 dBC');
  assert.equal(presentWholeDecibelFigures('a margin of −8.4 dB'), 'a margin of −8 dB');
  assert.equal(presentWholeDecibelFigures('102 dBC'), '102 dBC');
});

test('the whole-decibel rule leaves every other quantity alone', () => {
  const source = 'A 3.048 m image, 26 Hz extension, 9.4.6 format, 5.22 m room, 57.5° angle.';
  assert.equal(presentWholeDecibelFigures(source), source);
});

/* ─────────────── 3. the concise brief is materially smaller ─────────────── */

test('the concise prompt is a fraction of the production prompt', () => {
  const full = buildDesignIntentWriterInput({ pack: osprey.pack });
  const fullPrompt = buildWriterPrompt({ input: full });
  const conciseInput = buildConciseWriterInput({ writerInput: full, documentKind: 'technical_report' });
  assert.ok(conciseInput, 'the brief is built');
  const concisePrompt = buildConciseWriterPrompt({ input: conciseInput });

  const before = measureWriterPayload(fullPrompt);
  const after = measureWriterPayload(concisePrompt);
  assert.ok(after.characters < before.characters, 'the concise prompt is smaller');
  assert.ok(
    after.characters < before.characters * 0.6,
    `the concise prompt is materially smaller (${after.characters} vs ${before.characters})`,
  );
});

test('the concise input keeps the contract the validator reads', () => {
  const full = buildDesignIntentWriterInput({ pack: osprey.pack });
  const concise = buildConciseWriterInput({ writerInput: full, documentKind: 'technical_report' });
  assert.deepEqual(concise.section_requirements.map((entry) => entry.section),
    full.section_requirements.map((entry) => entry.section));
  assert.deepEqual(concise.evidence_pack.allowed_claims.map((c) => c.claim_id),
    full.evidence_pack.allowed_claims.map((c) => c.claim_id));
  assert.equal(concise.writer_profile, 'concise-commercial-v1');
});

test('the brief carries the customer, the room, the specification and the reasons', () => {
  const full = buildDesignIntentWriterInput({ pack: osprey.pack });
  const concise = buildConciseWriterInput({ writerInput: full, documentKind: 'technical_report' });
  const brief = concise.commercial_brief;
  assert.ok(brief.customer_priorities, 'customer priorities');
  assert.equal(brief.cinema.room.width_m, 3.9);
  assert.ok(brief.specification.some((line) => line.includes('SUB2-12')), 'the subwoofers are named');
  assert.ok(brief.permissible_claims.length > 0, 'scoped facts are carried');
});

/* ─────────────── 5. a candidate that cannot run says so ─────────────── */

test('the direct candidate is unavailable without a credential and a resolved model', () => {
  const direct = evaluationCandidate('D');
  assert.equal(verifyCandidate(direct, { openAiCredentialPresent: false }).usable, false);
  assert.ok(verifyCandidate(direct, { openAiCredentialPresent: false }).reasons.includes('openai_credential_absent'));

  // A credential alone is not enough: the identifier must have been resolved from
  // the account's own list, so no model name is ever assumed.
  const keyOnly = verifyCandidate(direct, { openAiCredentialPresent: true });
  assert.equal(keyOnly.usable, false);
  assert.ok(keyOnly.reasons.includes('openai_model_unresolved'));

  assert.equal(
    verifyCandidate(direct, { openAiCredentialPresent: true, resolvedOpenAiModel: 'gpt-6.3' }).usable,
    true,
  );
});

test('an unlisted gateway model is reported unverified rather than attempted', () => {
  const unverified = { ...evaluationCandidate('C'), model: 'gpt_not_a_model' };
  assert.equal(verifyCandidate(unverified).usable, false);
  assert.ok(verifyCandidate(unverified).reasons.some((reason) => reason.startsWith('gateway_model_unverified')));
});

test('the catalogue measures one variable per candidate', () => {
  assert.equal(EVALUATION_CANDIDATES.length, 6);
  const a = evaluationCandidate('A');
  const b = evaluationCandidate('B');
  assert.equal(a.provider, b.provider);
  assert.equal(a.model, b.model);
  assert.notEqual(a.promptProfile, b.promptProfile);
  assert.equal(evaluationCandidate('E').editorialBasis, 'D');
});

test('the runner makes no provider call without a transport', async () => {
  // A direct candidate with no credential is skipped before any request is built.
  const skipped = await runEvaluationCandidate({ fixture: osprey, candidateId: 'D', providers: {} });
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.reason, 'candidate_unverified');

  // A gateway candidate with no transport reports the failure and still throws
  // nothing: no request leaves the app.
  const noTransport = await runEvaluationCandidate({ fixture: osprey, candidateId: 'A', providers: {} });
  assert.equal(noTransport.skipped, false);
  assert.equal(noTransport.provider_failed, true);
  assert.match(noTransport.provider_error, /no_transport/);
});

/* ─────────────── 7. the editorial pass is safe ─────────────── */

const draft = {
  contract_version: 2,
  pack_fingerprint: osprey.pack.pack_fingerprint,
  sections: [
    { section: 'decision_summary', text: 'The four SUB2-12 subwoofers carry the weight of a score, and the response reaches 26 Hz.', claim_ids: ['claim_osprey_p18'] },
  ],
};

test('a revision that introduces a figure is refused and the original stands', async () => {
  const review = await runEditorialReview({
    draft,
    invokeEditor: async () => JSON.stringify({
      sections: [{ section: 'decision_summary', text: 'The four SUB2-12 subwoofers reach 132 Hz of extension.', claim_ids: ['claim_osprey_p18'] }],
      editorial_findings: [],
    }),
  });
  assert.equal(review.outcome, EDITORIAL_OUTCOME.REFUSED);
  assert.equal(review.original, draft);
  assert.ok(review.violations.some((entry) => entry.code === 'editorial_new_figure'));
});

test('a revision that cites a claim the draft did not cite is refused', async () => {
  const review = await runEditorialReview({
    draft,
    invokeEditor: async () => JSON.stringify({
      sections: [{ section: 'decision_summary', text: draft.sections[0].text, claim_ids: ['claim_osprey_p14'] }],
      editorial_findings: [],
    }),
  });
  assert.equal(review.outcome, EDITORIAL_OUTCOME.REFUSED);
  assert.ok(review.violations.some((entry) => entry.code === 'editorial_new_citation'));
});

test('strong writing is left unchanged, and a genuine improvement is kept', async () => {
  const unchanged = await runEditorialReview({
    draft,
    invokeEditor: async () => JSON.stringify({ sections: draft.sections, editorial_findings: [] }),
  });
  assert.equal(unchanged.outcome, EDITORIAL_OUTCOME.UNCHANGED);
  assert.equal(unchanged.revised.sections[0].text, draft.sections[0].text);

  const improved = await runEditorialReview({
    draft,
    invokeEditor: async () => JSON.stringify({
      sections: [{ section: 'decision_summary', text: 'Four SUB2-12 subwoofers give a score its weight, and the response reaches 26 Hz.', claim_ids: ['claim_osprey_p18'] }],
      editorial_findings: [{ section: 'decision_summary', issue: 'tighter opening', severity: 'minor' }],
    }),
  });
  assert.equal(improved.outcome, EDITORIAL_OUTCOME.IMPROVED);
  assert.equal(improved.original, draft, 'the original is retained');
  assert.notEqual(improved.revised.sections[0].text, draft.sections[0].text);
});

test('a failed editorial call never displaces the draft', async () => {
  const review = await runEditorialReview({ draft, invokeEditor: async () => { throw new Error('timeout'); } });
  assert.equal(review.outcome, EDITORIAL_OUTCOME.PROVIDER_FAILED);
  assert.equal(review.original, draft);
  assert.equal(review.revised, null);
});

test('an editorial revision cannot change the section set', () => {
  const violations = editorialRevisionViolations({
    draft,
    revised: { sections: [] },
  });
  assert.ok(violations.some((entry) => entry.code === 'editorial_sections_changed'));
});

/* ─────────────── C/E. omission is not the same as absence ─────────────── */

test('an intentionally omitted section is recorded as omitted, not as missing', () => {
  const provenance = buildSectionProvenance({
    requested: ['decision_summary', 'system_products'],
    sections: { design_intent: 'text' },
    returned: { sections: { design_intent: 'text' }, returned: ['decision_summary', 'system_products'] },
    accepted: true,
  });
  assert.equal(provenance.sections.system_products.state, 'omitted');
  assert.equal(provenance.sections.decision_summary.state, 'accepted');
  assert.equal(fallbackDecision({ provenance, section: 'system_products', narrativePresent: true }).mayFallback, false);
});

test('a legacy record may still receive the deterministic floor', () => {
  const decision = fallbackDecision({ provenance: null, section: 'system_products', narrativePresent: false, legacyRecord: true });
  assert.equal(decision.mayFallback, true);
  assert.equal(decision.reason, 'legacy_record');
});

test('a corrected section is recorded as corrected', () => {
  const provenance = buildSectionProvenance({
    requested: ['decision_summary'],
    sections: { design_intent: 'text' },
    returned: { sections: { design_intent: 'text' }, returned: ['decision_summary'] },
    corrected: true,
    accepted: true,
  });
  assert.equal(provenance.sections.decision_summary.state, 'corrected');
});

/* ─────────────── 8/9. fixtures and blinding ─────────────── */

test('the six fixtures are frozen, anonymised and internally consistent', () => {
  assert.equal(COMPARISON_FIXTURES.length, 6);
  const ids = new Set();
  for (const fixture of COMPARISON_FIXTURES) {
    assert.ok(fixture.pack.pack_fingerprint, fixture.id);
    assert.equal(ids.has(fixture.pack.pack_fingerprint), false, 'fingerprints are distinct');
    ids.add(fixture.pack.pack_fingerprint);
    assert.equal(fixture.pack.options.length, 1);
    assert.ok(fixture.pack.allowed_claims.length > 0, `${fixture.id} carries claims`);
  }
  const ospreyFacts = COMPARISON_FIXTURES[0].pack.options[0].facts;
  assert.equal(ospreyFacts.room.width_m, 3.9);
  assert.equal(ospreyFacts.display.viewable_width_m, 3.048);
  assert.equal(ospreyFacts.system_format, '9.4.6');
  // The verified design states its subwoofers by deployment (front and rear), so the
  // protection is on the total the design actually has.
  const subwooferCount = ospreyFacts.products
    .filter((product) => String(product.role || '').toLowerCase().startsWith('subwoofer'))
    .reduce((total, product) => total + (product.count || 0), 0);
  assert.equal(subwooferCount, 4, 'the verified design has four subwoofers');
});

test('the blinded set reveals no provider or model', () => {
  const records = [
    { fixture_id: 'osprey-house', candidate_id: 'D', provider: 'openai', requested_model: 'gpt-6.3-astra', draft },
    { fixture_id: 'osprey-house', candidate_id: 'A', provider: 'base44-ai-gateway', requested_model: null, draft },
  ];
  // The current authority: a fixed order, a blinded view, and a key held separately.
  const order = versionOrder({ candidateIds: records.map((record) => record.candidate_id), roundId: 'osprey-house-round' });
  const results = Object.fromEntries(order.map((entry) => [entry.code, { state: 'complete', valid: true, violations: [], sections: [] }]));
  const blinded = blindRound({ order, results });
  const key = Object.fromEntries(order.map((entry) => [entry.code, { candidate_id: entry.candidate_id }]));
  assert.equal(blinded.length, 2);
  for (const entry of blinded) {
    const serialised = JSON.stringify(entry);
    assert.equal(serialised.includes('openai'), false);
    assert.equal(serialised.includes('gateway'), false);
    assert.equal(serialised.includes('astra'), false);
  }
  assert.equal(Object.keys(key).length, 2);
});

/* ─────────────── 8. the direct provider is verified, never assumed ─────────────── */

/**
 * Every test in this section uses a MOCK provider response. No request leaves the
 * app, and the model identifier is one this account would have to list itself.
 */
const MODEL_LIST = [
  'gpt-6.3-astra',
  'gpt-6.3',
  'gpt-6.3-mini',
  'gpt-6-luna',
  'gpt-6.3-2026-05-01',
  'text-embedding-4-large',
  'gpt-4o-mini-tts',
];

const mockFetch = (payload, { status = 200 } = {}) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => payload,
});

test('the premium model is resolved from the account list, strongest first', () => {
  const resolved = resolveOpenAiPremiumModel({ available: MODEL_LIST });
  assert.equal(resolved.model, 'gpt-6.3');
  assert.equal(resolved.rule, 'strongest_listed_writing_model');
  // A lighter tier and a non-writing family are never chosen for the comparison.
  for (const excluded of ['gpt-6.3-mini', 'gpt-6-luna', 'text-embedding-4-large', 'gpt-4o-mini-tts']) {
    assert.equal(resolved.considered.includes(excluded), false, excluded);
  }
});

/**
 * The identifiers the account actually reported on 2026-12-22, kept as a frozen
 * fixture. The resolver must land on the general premium writer in this list and
 * never on a lighter tier, a domain-tuned sibling or a non-text family.
 */
const OBSERVED_ACCOUNT_MODELS = [
  'gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4o-mini', 'gpt-4o-mini-tts',
  'gpt-5-search-api', 'gpt-5.1', 'gpt-5.2', 'gpt-5.2-pro', 'gpt-5.3-codex',
  'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5.4-pro',
  'gpt-5.5', 'gpt-5.5-pro', 'gpt-5.6-luna', 'gpt-5.6-sol', 'gpt-5.6-terra',
  'gpt-6-astra', 'gpt-6-astra-healthcare', 'gpt-6-luna', 'gpt-6-sol',
  'gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6.2-astra', 'gpt-6.2-sol',
  'gpt-6.3-astra', 'gpt-6.3-astra-healthcare',
  'gpt-audio', 'gpt-image-2', 'gpt-live-1.2', 'gpt-realtime-2.1', 'gpt-transcribe',
  'chat-latest', 'text-embedding-3-large', 'tts-1-hd', 'whisper-1',
];

test('the resolver lands on the premium writer in the account\'s real model list', () => {
  const resolved = resolveOpenAiPremiumModel({ available: OBSERVED_ACCOUNT_MODELS });
  assert.equal(resolved.model, 'gpt-6.3-astra');
  for (const excluded of [
    'gpt-6.3-astra-healthcare',
    'gpt-6-luna',
    'gpt-5.6-luna',
    'gpt-5.4-mini',
    'gpt-5.4-nano',
    'gpt-5.3-codex',
    'gpt-image-2',
    'gpt-live-1.2',
    'gpt-realtime-2.1',
    'gpt-audio',
    'gpt-transcribe',
    'chat-latest',
    'text-embedding-3-large',
    'tts-1-hd',
    'whisper-1',
  ]) {
    assert.equal(resolved.considered.includes(excluded), false, excluded);
  }
});

test('no model is invented when the account lists nothing that can write', () => {
  const resolved = resolveOpenAiPremiumModel({ available: ['text-embedding-4-large', 'whisper-2'] });
  assert.equal(resolved.model, null);
  assert.equal(resolved.rule, 'no_writing_model_listed');
  assert.deepEqual(resolved.considered, []);
});

test('a pinned identifier is used only when the account lists it', () => {
  const listed = resolveOpenAiPremiumModel({ available: MODEL_LIST, preference: ['gpt-6.3-astra'] });
  assert.equal(listed.model, 'gpt-6.3-astra');
  assert.equal(listed.rule, 'explicit_preference_listed_by_account');

  const absent = resolveOpenAiPremiumModel({ available: MODEL_LIST, preference: ['gpt-9-turbo'] });
  assert.equal(absent.model, 'gpt-6.3', 'a name the account does not list cannot be pinned');
});

test('the account model list is read through the injected transport, and no completion is requested', async () => {
  const seen = [];
  const fetchImpl = async (url, options) => {
    seen.push({ url, method: options.method });
    return { ok: true, status: 200, json: async () => ({ data: MODEL_LIST.map((id) => ({ id })) }) };
  };
  const discovery = await listOpenAiModels({ apiKey: 'sk-test-not-a-real-key', fetchImpl });
  assert.equal(discovery.ok, true);
  assert.equal(discovery.count, MODEL_LIST.length);
  assert.equal(seen.length, 1, 'one metadata read and nothing else');
  assert.equal(seen[0].url, OPENAI_MODELS_URL);
  assert.equal(seen[0].method, 'GET');
});

test('a direct draft is labelled with the model the provider itself returned', async () => {
  const called = await callOpenAiProvider({
    apiKey: 'sk-test',
    prompt: 'Write the narrative.',
    model: 'gpt-6.3',
    fetchImpl: mockFetch({
      id: 'resp_1',
      model: 'gpt-6.3-astra-2026-09-01',
      status: 'completed',
      output_text: '{"sections":[]}',
      usage: { input_tokens: 1200, output_tokens: 800 },
    }),
  });
  assert.equal(called.received, true);
  assert.equal(called.output, '{"sections":[]}');
  assert.equal(called.provider.requested_model, 'gpt-6.3');
  assert.equal(called.provider.returned_model, 'gpt-6.3-astra-2026-09-01');
  assert.equal(called.usage.output_tokens, 800);
});

test('a rejected reasoning setting is retried once without it, and the outcome says so', async () => {
  const bodies = [];
  const fetchImpl = async (url, options) => {
    const body = JSON.parse(options.body);
    bodies.push(body);
    if (body.reasoning) {
      return {
        ok: false,
        status: 400,
        json: async () => ({ error: { message: "Unsupported value: 'reasoning.effort' is not supported by this model." } }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ model: 'gpt-6.3', status: 'completed', output_text: 'ok' }) };
  };

  const called = await callOpenAiProvider({
    apiKey: 'sk-test',
    prompt: 'Write.',
    model: 'gpt-6.3',
    reasoningEffort: 'high',
    fetchImpl,
  });

  assert.equal(bodies.length, 2, 'exactly one retry');
  assert.equal('reasoning' in bodies[0], true);
  assert.equal('reasoning' in bodies[1], false);
  assert.equal(called.received, true);
  assert.equal(called.provider.reasoning_dropped, true);
  assert.equal(called.provider.reasoning_effort, null);
});

test('a refusal, an incomplete response and a missing model are outcomes, never exceptions', async () => {
  const http = await callOpenAiProvider({
    apiKey: 'sk-test',
    prompt: 'Write.',
    model: 'gpt-6.3',
    fetchImpl: mockFetch({ error: { message: 'Incorrect API key provided.' } }, { status: 401 }),
  });
  assert.equal(http.received, false);
  assert.match(http.provider_error, /401/);

  const incomplete = await callOpenAiProvider({
    apiKey: 'sk-test',
    prompt: 'Write.',
    model: 'gpt-6.3',
    fetchImpl: mockFetch({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }),
  });
  assert.equal(incomplete.received, false);
  assert.match(incomplete.provider_error, /incomplete/);

  let attempted = false;
  const noModel = await callOpenAiProvider({
    apiKey: 'sk-test',
    prompt: 'Write.',
    model: null,
    fetchImpl: async () => { attempted = true; throw new Error('must not be called'); },
  });
  assert.equal(noModel.received, false);
  assert.match(noModel.provider_error, /no_model/);
  assert.equal(attempted, false, 'an unresolved model builds no request');
});

test('the key never appears in anything the adapter returns', async () => {
  const secret = 'sk-secret-value-must-not-escape';
  const called = await callOpenAiProvider({
    apiKey: secret,
    prompt: 'Write.',
    model: 'gpt-6.3',
    fetchImpl: mockFetch({ error: { message: 'server error' } }, { status: 500 }),
  });
  assert.equal(JSON.stringify(called).includes(secret), false);
});

test('the runner reaches the direct provider only when a model was resolved', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return { ok: true, status: 200, json: async () => ({ model: 'gpt-6.3', status: 'completed', output_text: '{}' }) };
  };

  const unresolved = await runEvaluationCandidate({
    fixture: osprey,
    candidateId: 'D',
    providers: { openai: { apiKey: 'sk-test', fetchImpl } },
  });
  assert.equal(unresolved.skipped, true);
  assert.equal(unresolved.verification_reasons.includes('openai_model_unresolved'), true);
  assert.equal(calls, 0, 'no request without a resolved model');

  const resolved = await runEvaluationCandidate({
    fixture: osprey,
    candidateId: 'D',
    providers: { openai: { apiKey: 'sk-test', fetchImpl, model: 'gpt-6.3' } },
  });
  assert.equal(calls, 1);
  assert.equal(resolved.requested_model, 'gpt-6.3');
  assert.equal(resolved.provider_metadata.requested_model, 'gpt-6.3');
  assert.equal(resolved.verification_reasons.length, 0);
  assert.equal(resolved.cost.available, false, 'no rate is assumed');
});
test('Cable designs preserve the layout and distinguish non-screen output and rear bass', () => {
  for (const [id, level, output, sub] of [['cable-original','L3',104,'SUB4-12'],['cable-level-2','L1',96,'SUB3-12']]) {
    const f = COMPARISON_FIXTURES.find(item => item.id === id + "-v2");
    assert.deepEqual(f.designContext.design_interpretation.view.material_disclosures, []);
    const facts = f.pack.options[0].facts;
    assert.equal(facts.system_format, '9.2.6');
    assert.equal(facts.seating.seats,5);
    assert.equal(facts.products.find(item => item.name === sub).count,2);
    assert.equal(facts.parameters[12].level, level);
    assert.equal(facts.parameters[12].value, output);
    assert.equal(facts.parameters[19].value,2.4);
    assert.ok(!JSON.stringify(f.pack).includes('Cable Smart'));
  }
});
