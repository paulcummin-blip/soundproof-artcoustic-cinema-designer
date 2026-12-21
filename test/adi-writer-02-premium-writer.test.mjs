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
import { blindDrafts } from '../base44/shared/adiWriter/blindAcceptance.js';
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

test('the direct candidate is unavailable without a credential', () => {
  const direct = evaluationCandidate('D');
  assert.equal(verifyCandidate(direct, { openAiCredentialPresent: false }).usable, false);
  assert.ok(verifyCandidate(direct, { openAiCredentialPresent: false }).reasons.includes('openai_credential_absent'));
  assert.equal(verifyCandidate(direct, { openAiCredentialPresent: true }).usable, true);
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

test('the four fixtures are frozen, anonymised and internally consistent', () => {
  assert.equal(COMPARISON_FIXTURES.length, 4);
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
  assert.equal(ospreyFacts.products.find((p) => p.role === 'Subwoofer').count, 4);
});

test('the blinded set reveals no provider or model', () => {
  const records = [
    { fixture_id: 'osprey-house', candidate_id: 'D', provider: 'openai', requested_model: 'gpt-6.3-astra', draft },
    { fixture_id: 'osprey-house', candidate_id: 'A', provider: 'base44-ai-gateway', requested_model: null, draft },
  ];
  const { blinded, key } = blindDrafts(records);
  assert.equal(blinded.length, 2);
  for (const entry of blinded) {
    const serialised = JSON.stringify(entry);
    assert.equal(serialised.includes('openai'), false);
    assert.equal(serialised.includes('gateway'), false);
    assert.equal(serialised.includes('astra'), false);
  }
  assert.equal(Object.keys(key).length, 2);
});