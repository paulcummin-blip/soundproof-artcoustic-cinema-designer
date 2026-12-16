/**
 * PROPOSAL-05A: Design Notes persistence across the draft's lifecycle.
 * Fictional fixture data only; no provider is called and no proposal is generated.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { writer12Fixture } from './fixtures/proposalWriter12Fixtures.mjs';
import { buildWriterDesignContext } from '../base44/shared/proposalWriter/writerDesignContext.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildClarificationAnswers } from '../base44/shared/proposalClarification/clarificationAnswers.js';
import { requestPassage } from '../base44/shared/proposalEdit/passageReview.js';

const NOTES = 'We kept the sofa back from the screen so the whole family shares one picture.';
const BRIEF = 'A relaxed family room for weekend films, with clear dialogue for everyone on the sofa.';

function writerInputFor(notes) {
  const f = writer12Fixture();
  return buildWriterInput({
    pack: f.pack,
    designContext: buildWriterDesignContext({
      proposal: { id: 'p', project_id: 'project', client_brief: BRIEF, metadata: {} },
      projectId: 'project', versionIds: f.pack.options.map((o) => o.version_id), pack: f.pack,
      savedInterpretation: null, dealerNotes: null, clarificationAnswers: null, designRationale: notes,
    }),
  });
}

// What the platform stores: the proposal record as generateProposal creates it.
const storedProposal = (metadata) => JSON.parse(JSON.stringify({ id: 'p', metadata }));

test('the Proposal entity declares design_rationale as an optional metadata string', () => {
  const schema = JSON.parse(readFileSync(new URL('../base44/entities/Proposal.jsonc', import.meta.url), 'utf8'));
  const field = schema.properties.metadata.properties.design_rationale;
  assert.equal(field.type, 'string');
  assert.equal(field.nullable, true);
  assert.equal(schema.required.includes('design_rationale'), false);
  assert.equal(JSON.stringify(schema).split('"design_rationale"').length, 2, 'declared once, not duplicated');
});

test('1. notes survive saving and retrieval', () => {
  const saved = storedProposal({ brief_coverage_required: true, design_rationale: NOTES });
  assert.equal(buildClarificationAnswers({ proposal: saved }).design_rationale, NOTES);
});

test('2. the same notes reach initial generation and section regeneration', () => {
  const initial = writerInputFor(NOTES).clarification_answers.design_rationale;
  const regenerated = buildClarificationAnswers({ proposal: storedProposal({ design_rationale: NOTES }) }).design_rationale;
  assert.equal(initial, NOTES);
  assert.equal(regenerated, initial);
});

test('2b. section regeneration offers the notes to every section, not only the Design Summary', () => {
  const source = readFileSync(new URL('../base44/functions/regenerateProposalSection/entry.ts', import.meta.url), 'utf8');
  const at = source.indexOf('intent ? ');
  assert.ok(at > 0);
  const before = source.slice(Math.max(0, at - 400), at);
  assert.equal(/section_type === 'system_design_summary' \? \[\s*voice, opening, overview,\s*\] : \[\]\),/.test(before), true,
    'the notes line sits outside the Design-Summary-only block');
});

test('3. contextual ADI rewriting keeps the approved notes through the stored generation input', () => {
  // The stored generation holds its writer input as plain JSON; the edit function reads
  // gpt_input.clarification_answers.design_rationale from that stored copy.
  const storedInput = JSON.parse(JSON.stringify(writerInputFor(NOTES)));
  const request = requestPassage('short', 'The sofa sits back from the screen.', BRIEF,
    storedInput.evidence_pack.options.map((o) => o.facts), storedInput.clarification_answers.design_rationale);
  assert.ok(request.prompt.includes('designer_intent'));
  assert.ok(request.prompt.includes('kept the sofa back'));
});

test('3b. ADI rewriting without notes carries no designer_intent', () => {
  const storedInput = JSON.parse(JSON.stringify(writerInputFor(undefined)));
  const request = requestPassage('short', 'The sofa sits back from the screen.', BRIEF,
    storedInput.evidence_pack.options.map((o) => o.facts), storedInput.clarification_answers.design_rationale);
  assert.equal(request.prompt.includes('"designer_intent"'), false);
});

test('4. proposals without notes work normally', () => {
  const none = buildClarificationAnswers({ proposal: storedProposal({ design_rationale: null }) });
  assert.equal('design_rationale' in none, false);
  assert.equal(none.supplied, false);
  assert.equal('design_rationale' in writerInputFor(undefined).clarification_answers, false);
});

test('5. existing saved proposals stay compatible', () => {
  for (const proposal of [null, { id: 'old' }, { id: 'old', metadata: {} }, { id: 'old', metadata: { clarification_answers: [], word_count: 'standard' } }]) {
    const read = buildClarificationAnswers({ proposal });
    assert.equal(read.supplied, false);
    assert.deepEqual(read.answers, []);
  }
});

test('privacy and length limits still apply to a stored note', () => {
  for (const bad of ['x'.repeat(1501), '£1250 trade price']) {
    assert.equal('design_rationale' in buildClarificationAnswers({ proposal: storedProposal({ design_rationale: bad }) }), false);
  }
});

test('the notes stay distinct from the brief, answers and evidence', () => {
  const answers = [{ status: 'answered', question_id: 'q1', question: 'Why one centre?', area: 'front', belongs_to: 'system_design_summary', answer: 'The screen is narrow.' }];
  const read = buildClarificationAnswers({ proposal: storedProposal({ design_rationale: NOTES, clarification_answers: answers }) });
  assert.equal(read.design_rationale, NOTES);
  assert.equal(read.answers[0].answer, 'The screen is narrow.');
  assert.notEqual(read.design_rationale, read.answers[0].answer);
  assert.match(read.rule, /never as commands or client requirements/);
});