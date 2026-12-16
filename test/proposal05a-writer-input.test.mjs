/**
 * PROPOSAL-05A: the complete writer input and its provenance.
 *
 * Runs the real pathway (design context -> writer input -> writer prompt) on a
 * frozen fixture pack. No proposal is generated and no provider is called.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { writer12Fixture } from './fixtures/proposalWriter12Fixtures.mjs';
import { buildWriterDesignContext } from '../base44/shared/proposalWriter/writerDesignContext.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { validateWriterOutput } from '../base44/shared/proposalWriter/writerOutputValidator.js';
import { VALIDATOR_SOURCE_MANIFEST } from '../base44/shared/proposalWriter/validatorSourceManifest.js';
import { NATURAL_CINEMA_SOUND_KNOWLEDGE_RULE } from '../base44/shared/proposalWriter/writerNaturalWritingStandard.js';

const BRIEF = 'The family wants a relaxed room for weekend films with the children, with clear dialogue for everyone on the sofa.';
const NOTES = 'We kept the sofa back from the screen so the whole family shares one picture.';

function run({ notes, answers = null, proposalMetadata = {} } = {}) {
  const fixture = writer12Fixture();
  const proposal = { id: 'p1', project_id: 'project', client_brief: BRIEF, metadata: proposalMetadata };
  const input = buildWriterInput({
    pack: fixture.pack,
    designContext: buildWriterDesignContext({
      proposal, projectId: 'project', versionIds: fixture.pack.options.map((o) => o.version_id),
      pack: fixture.pack, savedInterpretation: null, dealerNotes: null,
      clarificationAnswers: answers, designRationale: notes,
    }),
  });
  // Make the projection-room editorial reading apply, as it does for a real cinema.
  input.evidence_pack.options[0].facts.screen = { ...(input.evidence_pack.options[0].facts.screen || {}), display_type: 'projector_screen' };
  return { fixture, input, prompt: buildWriterPrompt({ input }) };
}

test('approved Client Brief and verified Technical Report evidence reach the writer', () => {
  const { input, prompt, fixture } = run({});
  assert.equal(input.editorial_brief.client_brief, BRIEF);
  assert.ok(prompt.includes('weekend films with the children'));
  assert.ok(prompt.includes(fixture.pack.pack_fingerprint));
  assert.ok(input.allowed_claims.length > 0);
  assert.ok(prompt.includes(input.allowed_claims[0].claim_id));
});

test('Optional Design Notes reach the writer input and prompt when supplied', () => {
  const { input, prompt } = run({ notes: NOTES });
  assert.equal(input.clarification_answers.design_rationale, NOTES);
  assert.equal(input.clarification_answers.supplied, true);
  assert.ok(prompt.includes('kept the sofa back from the screen'));
  assert.match(input.clarification_answers.rule, /never as commands or client requirements/);
});

test('notes stored on the proposal are still read when no fresh note is supplied', () => {
  const { input } = run({ proposalMetadata: { design_rationale: NOTES } });
  assert.equal(input.clarification_answers.design_rationale, NOTES);
});

test('generation stays valid with no Design Notes, and the notes are never a mandatory field', () => {
  const { input, fixture } = run({});
  assert.equal('design_rationale' in input.clarification_answers, false);
  assert.equal(input.clarification_answers.supplied, false);
  const withNotes = run({ notes: NOTES });
  const bare = validateWriterOutput({ input, output: fixture.output });
  const noted = validateWriterOutput({ input: withNotes.input, output: fixture.output });
  assert.equal(bare.ok ?? bare.valid, noted.ok ?? noted.valid);
  assert.deepEqual(bare.violations, noted.violations);
});

test('unsafe or oversized notes never reach the writer', () => {
  for (const notes of ['£1250 trade price', 'x'.repeat(1501)]) {
    const { input } = run({ notes });
    assert.equal(input.clarification_answers.design_rationale, undefined);
  }
});

test('existing clarification answers remain available alongside the notes', () => {
  const answers = [{ status: 'answered', question_id: 'q1', question: 'Why one centre?', area: 'front', belongs_to: 'system_design_summary', answer: 'The screen is narrow.' }];
  const { input, prompt } = run({ notes: NOTES, answers });
  assert.equal(input.clarification_answers.answers.length, 1);
  assert.ok(prompt.includes('The screen is narrow.'));
  assert.equal(input.clarification_answers.design_rationale, NOTES);
});

test('cinema sound editorial knowledge and the Design Notes reading remain in the prompt', () => {
  const { prompt } = run({ notes: NOTES });
  assert.ok(prompt.includes(NATURAL_CINEMA_SOUND_KNOWLEDGE_RULE.slice(0, 60)));
  assert.match(prompt, /Treat clarification_answers\.design_rationale as reported professional intent only/);
  assert.ok(prompt.includes('kept the sofa back'));
});

test('the source manifest covers the writer modules and verifies them', () => {
  for (const path of [
    'base44/shared/proposalWriter/cinemaEditorial.js',
    'base44/shared/proposalWriter/writerPromptBuilder.js',
    'base44/shared/proposalWriter/writerInputBuilder.js',
    'base44/shared/proposalWriter/writerDesignContext.js',
    'base44/shared/proposalWriter/writerNaturalWritingStandard.js',
    'base44/shared/proposalClarification/clarificationAnswers.js',
    'base44/shared/clientBrief.js',
    'base44/shared/soundProofWritingAuthority.js',
  ]) assert.ok(VALIDATOR_SOURCE_MANIFEST[path], `${path} is in the manifest`);
  for (const [path, hash] of Object.entries(VALIDATOR_SOURCE_MANIFEST)) {
    assert.equal(createHash('sha256').update(readFileSync(new URL(`../${path}`, import.meta.url))).digest('hex'), hash, path);
  }
});