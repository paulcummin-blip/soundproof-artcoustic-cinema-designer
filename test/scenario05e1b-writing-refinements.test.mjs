/**
 * PROPOSAL-05E.1B: isolated scenarios A to F for the writer and Natural Writing
 * Standard refinements. Pure and offline: the real pathway (design context ->
 * writer input -> writer prompt) runs on frozen fixtures. No provider is called,
 * no proposal is generated and no stored proposal is read or changed.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { writer12Fixture } from './fixtures/proposalWriter12Fixtures.mjs';
import { buildWriterDesignContext } from '../base44/shared/proposalWriter/writerDesignContext.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { buildClientBriefCoverage } from '../base44/shared/proposalWriter/writerClientBriefCoverage.js';
import { WRITER_PROMPT_VERSION } from '../base44/shared/proposalWriter/writerContractSchema.js';
import {
  NATURAL_WRITING_STANDARD_VERSION, NATURAL_EDITORIAL_AUTHORITY, NATURAL_RECORDED_REASON_RULE,
} from '../base44/shared/proposalWriter/writerNaturalWritingStandard.js';
import { buildClarificationAnswers, DESIGNER_REASONING_AUTHORITY } from '../base44/shared/proposalClarification/clarificationAnswers.js';
import {
  buildProjectInterpretation, formatInterpretationForPrompt, SEATING_STORY_SCOPE, VIEWING_EVIDENCE_SCOPE,
} from '../base44/shared/adiProjectInterpretation.js';
import { ADI_EDITORIAL_STANDARD } from '../base44/shared/adiEditorial/adiEditorialStandard.js';

const SHARED_USE_BRIEF = 'Both the front row and the rear row will be used by the family for film nights.';
const COMPARISON_BRIEF = 'Compare the front row and rear row results for dynamic range.';
const NOTES = 'We kept the rear row back from the wall so the whole family shares one picture.';
const ANSWERS = [{
  question_id: 'q1', question: 'Why six overheads?', area: 'spatial', belongs_to: 'spatial_resolution',
  status: 'answered', answer: 'Two rows of overheads so sound travels over the seats without a break.',
}];

function run({ brief = SHARED_USE_BRIEF, notes = null, answers = null } = {}) {
  const fixture = writer12Fixture();
  const proposal = { id: 'p1', project_id: 'project', client_brief: brief, metadata: {} };
  const input = buildWriterInput({
    pack: fixture.pack,
    designContext: buildWriterDesignContext({
      proposal, projectId: 'project', versionIds: fixture.pack.options.map((o) => o.version_id),
      pack: fixture.pack, savedInterpretation: null, dealerNotes: null,
      clarificationAnswers: answers, designRationale: notes,
    }),
  });
  input.evidence_pack.options[0].facts.screen = { ...(input.evidence_pack.options[0].facts.screen || {}), display_type: 'projector_screen' };
  return { fixture, input, prompt: buildWriterPrompt({ input }) };
}

const coverageFor = (brief) => buildClientBriefCoverage({
  brief: { client_brief: brief },
  pack: writer12Fixture().pack,
  sections: [{ section: 'dynamic_range', text: 'The front loudspeakers have the reserve for demanding soundtracks.' }],
}).items[0];

const seats = (count) => Array.from({ length: count }, (_, i) => ({ seat_id: `s${i + 1}`, priority: i === 0 ? 'primary' : 'secondary', row: 1, column: i + 1 }));
const snapshot = () => ({
  available: true, identity: { projectId: 'proj-1', versionId: 'ver-1' }, seats: seats(6),
  room: { dimensions: { width_m: 5, length_m: 6, height_m: 2.7 }, volume_m3: 81, screen: { size_inches: 130, aspect_ratio: '16:9' }, seating: { row_count: 2, total_seats: 6, mlp_basis: 'front' } },
  system: { configuration: { dolby_config: '7.2.4', text: '7.2.4', bed_channels: 7, overhead_channels: 4, total_discrete_channels: 11 }, product_roles: [{ role: 'lcr', model_key: 'spitfire-q', model_label: 'Spitfire Q' }], subwoofer_strategy: { count: 4, strategy_text: 'Four subs' } },
  rp22: {
    parameter_headlines: [{ parameter_id: 12, achieved_level: 'L4', formatted_value: '113 dBC' }],
    categories: { primary: { available: true, categories: [{ label: 'Spatial Resolution', floor: 'L4' }, { label: 'Dynamic Range', floor: 'L4' }, { label: 'Timbre Matching', floor: 'L4' }] }, secondary: { available: true, categories: [{ label: 'Spatial Resolution', floor: 'L2' }, { label: 'Dynamic Range', floor: 'L2' }, { label: 'Timbre Matching', floor: 'L2' }] } },
    assumed: { p15_noise_floor: true, p21_early_reflections: true },
  },
  bass: { available: true },
  viewing: { available: true, summary: '9.1° max', primary_floor: 'L3', secondary_floor: 'L2' },
});

test('A. ordinary shared use of both rows asks for no row-by-row result and no comparison', () => {
  const item = coverageFor(SHARED_USE_BRIEF);
  assert.ok(!item.missing.includes('front_row_stated'), 'shared use does not require the front row to be stated');
  assert.ok(!item.missing.includes('rear_row_stated'), 'shared use does not require the rear row to be stated');
  const { prompt, input } = run({ brief: SHARED_USE_BRIEF });
  assert.match(prompt, /names both rows only as where the cinema is used asks for no row-by-row result/);
  assert.match(prompt, /never turn a different seating result into a client-facing comparison unless the brief asks for one/);
  assert.match(prompt, /both rows will use the cinema describes ordinary shared use/);
  assert.equal(input.editorial_brief.client_brief, SHARED_USE_BRIEF, 'the brief itself is carried unchanged');
});

test('B. an explicit request for row results still requires each row on its own result', () => {
  const item = coverageFor(COMPARISON_BRIEF);
  assert.ok(item.missing.includes('front_row_stated'));
  assert.ok(item.missing.includes('rear_row_stated'));
  for (const phrase of ['How does the front row differ from the rear row?', 'Which row performs better, front row or rear row?']) {
    const asked = coverageFor(phrase);
    assert.ok(asked.missing.includes('front_row_stated') && asked.missing.includes('rear_row_stated'), phrase);
  }
  const { prompt } = run({ brief: COMPARISON_BRIEF });
  assert.match(prompt, /explicitly asked for results or a comparison by seating row, each row is stated on its own result/);
});

test('C. Design Notes and confirmed designer reasoning share one editorial authority', () => {
  const fromNotes = buildClarificationAnswers({ designRationale: NOTES });
  const fromAnswers = buildClarificationAnswers({ clarificationAnswers: ANSWERS });
  assert.ok(fromNotes.rule.includes(DESIGNER_REASONING_AUTHORITY), 'Design Notes carry the authority');
  assert.ok(fromAnswers.rule.includes(DESIGNER_REASONING_AUTHORITY), 'answered clarifications carry the same authority');
  assert.match(DESIGNER_REASONING_AUTHORITY, /outranks any rationale inferred from the evidence/);
  assert.match(DESIGNER_REASONING_AUTHORITY, /never a result/);
  const { prompt } = run({ notes: NOTES, answers: ANSWERS });
  assert.ok(prompt.includes('outranks any rationale inferred from the evidence'));
  assert.match(prompt, /same standing belongs to the Optional Design Notes and the answered clarifications/);
  assert.match(NATURAL_RECORDED_REASON_RULE, /the brief, the Optional Design Notes and the clarifications actually record/);
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /recorded Design Notes and confirmed designer reasoning explain why the decisions were made/);
  // Nothing is invented where nothing is recorded.
  const none = buildClarificationAnswers({});
  assert.equal(none.supplied, false);
  assert.deepEqual(none.answers, []);
});

test('D. the Client Brief sets narrative priority and verified engineering governs performance claims', () => {
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /the Client Brief decides what the narrative treats as most important to this client/);
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /the verified engineering alone decides which performance claims are made/);
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /never replaces fundamental cinema design knowledge, and dealer commentary never overrides verified engineering evidence/);
  const { prompt } = run({ notes: NOTES });
  assert.match(prompt, /The Client Brief sets which priorities the narrative follows; the verified engineering alone decides which performance claims may be made/);
  // The accepted protections are still stated: claim grounding and the recorded-reason limit.
  assert.match(prompt, /Never invent a design reason, a customer preference, a conversation or an engineering achievement/);
  assert.match(prompt, /never invent a reason, a priority, a budget or a decision it does not record/);
});

test('E. the RP22 seating story cannot be mistaken for an RP23 viewing assessment', () => {
  const interpretation = buildProjectInterpretation({ snapshot: snapshot(), reportType: 'system_summary' });
  assert.ok(interpretation.primary_seating_story, 'the story is still derived');
  assert.equal(interpretation.primary_seating_story_scope, SEATING_STORY_SCOPE);
  assert.equal(interpretation.reliable_evidence.viewing.scope, VIEWING_EVIDENCE_SCOPE);
  assert.match(SEATING_STORY_SCOPE, /Not an assessment of RP23 viewing performance/);
  assert.match(VIEWING_EVIDENCE_SCOPE, /RP23 viewing geometry/);
  const text = formatInterpretationForPrompt(interpretation);
  assert.match(text, /Primary seating story \(RP22 seat-scope engineering ranking/);
  assert.match(text, /not a reason to compare rows for the client/);
  assert.match(text, /Viewing \(RP23 viewing geometry/);
  // The engineering values are untouched by the label.
  assert.equal(interpretation.reliable_evidence.viewing.primary_floor, 'L3');
  assert.equal(interpretation.reliable_evidence.viewing.secondary_floor, 'L2');
});

test('F. one consolidated set of refinements reaches every writing path, and nothing new is added', () => {
  assert.equal(NATURAL_WRITING_STANDARD_VERSION, 10);
  assert.equal(WRITER_PROMPT_VERSION, 'proposal-writer-prompt-45');
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /confidence of an engineer who has verified the design/);
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /complete its thought/);
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /commercial judgement/);
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /never invent a budget, a price or a trade-off/);
  // Conflicting instructions are gone.
  const { prompt } = run({});
  assert.doesNotMatch(prompt, /where the client asked about both seating rows, both rows are stated/i);
  assert.doesNotMatch(prompt, /Where the brief asked about both seating rows, each row is stated/);
  assert.match(prompt, /COMPLETE EACH THOUGHT, AND STATE A SIMPLE SPECIFICATION ONCE/);
  const builder = readFileSync(new URL('../base44/shared/proposalWriter/writerPromptBuilder.js', import.meta.url), 'utf8');
  assert.match(builder, /mentions a difference between seating rows only where it is material/);
  assert.doesNotMatch(builder, /may draw on any meaningful difference between the seating rows/);
  // ADI rewriting keeps the same emphasis, without adding claims or row commentary.
  assert.match(ADI_EDITORIAL_STANDARD, /do not introduce, extend or sharpen a row-by-row or seat-by-seat comparison/);
  assert.match(ADI_EDITORIAL_STANDARD, /designer's own recorded reasoning/);
  // Section regeneration reads the same designer-reasoning authority.
  const regeneration = readFileSync(new URL('../base44/functions/regenerateProposalSection/entry.ts', import.meta.url), 'utf8');
  assert.match(regeneration, /DESIGNER_REASONING_AUTHORITY/);
  // No new AI call is made by the refinement modules, and no em dash is introduced.
  for (const file of ['proposalWriter/writerNaturalWritingStandard.js', 'proposalClarification/clarificationAnswers.js', 'adiProjectInterpretation.js']) {
    const source = readFileSync(new URL(`../base44/shared/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /InvokeLLM|fetch\(/, `${file} makes no provider call`);
  }
  for (const added of [NATURAL_EDITORIAL_AUTHORITY, DESIGNER_REASONING_AUTHORITY, SEATING_STORY_SCOPE, VIEWING_EVIDENCE_SCOPE]) {
    assert.ok(!added.includes('\u2014'), 'the added guidance carries no em dash');
  }
});