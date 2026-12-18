/**
 * PROPOSAL-05E.1B: isolated commercial scenarios A to F, run through the actual
 * interpretation, design-context, writer-input, writer-prompt and brief-coverage
 * functions. Pure and offline: no provider is called, no proposal is generated or
 * read, and no live project is touched.
 *
 * These tests establish what the writer is SUPPLIED with. They do not establish the
 * quality of any generated writing.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { writer12Fixture } from './fixtures/proposalWriter12Fixtures.mjs';
import { buildWriterDesignContext } from '../base44/shared/proposalWriter/writerDesignContext.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { buildClientBriefCoverage } from '../base44/shared/proposalWriter/writerClientBriefCoverage.js';
import { DESIGNER_REASONING_AUTHORITY } from '../base44/shared/proposalClarification/clarificationAnswers.js';
import {
  buildProjectInterpretation, formatInterpretationForPrompt, SEATING_STORY_SCOPE, VIEWING_EVIDENCE_SCOPE,
} from '../base44/shared/adiProjectInterpretation.js';

const SHARED_BRIEF = 'Family film nights. Both rows are regularly used. Dialogue must be clear from the back row, with real impact in action scenes.';
const PRIORITY_BRIEF = 'Most films are watched from the main viewing position in the front row, so that seat matters most to us.';
const PRIORITY_REASON = 'We prioritised the main viewing position because it is where the client sits for almost every film.';
const COMPARISON_BRIEF = 'How does the viewing experience differ between the two seating rows?';
const SUB_REASON = 'The front and rear subwoofer positions were chosen to improve bass consistency across the seats.';
const ROW_KEYS = ['front_row_stated', 'rear_row_stated'];

function category(label, floor) { return { label, floor }; }
function seatList(front, rear) {
  return Array.from({ length: front + rear }, (_, i) => ({ seat_id: `s${i + 1}`, priority: i < front ? 'primary' : 'secondary', row: i < front ? 1 : 2, column: i + 1 }));
}

/** The seven-seat project evidence: 3 front and 4 rear seats, 130 inch wide (about 149 inch diagonal) screen. */
function sevenSeatSnapshot({ primary = 'L4', secondary = 'L1', p20 = { achieved_level: 'L1', formatted_value: '±8.4 dB', status: 'current' } } = {}) {
  return {
    available: true,
    identity: { projectId: 'proj-7', versionId: 'ver-7' },
    seats: seatList(3, 4),
    room: {
      dimensions: { width_m: 5.2, length_m: 7, height_m: 2.7 }, volume_m3: 98,
      screen: { size_inches: 149, computed_width_m: 3.302, aspect_ratio: '16:9', display_type: 'projector_screen' },
      seating: { row_count: 2, total_seats: 7, mlp_basis: 'front' },
    },
    system: {
      configuration: { dolby_config: '7.2.4', text: '7.2.4', bed_channels: 7, overhead_channels: 4, total_discrete_channels: 11 },
      product_roles: [{ role: 'lcr', model_key: 'spitfire-q', model_label: 'Spitfire Q' }],
      subwoofer_strategy: { count: 2, strategy_text: 'One front and one rear subwoofer' },
    },
    rp22: {
      parameter_headlines: [],
      categories: {
        primary: { available: true, categories: [category('Spatial Resolution', 'L4'), category('Dynamic Range', 'L4'), category('Timbre Matching', 'L4')] },
        secondary: { available: true, categories: [category('Spatial Resolution', 'L1'), category('Dynamic Range', 'L1'), category('Timbre Matching', 'L1')] },
      },
      assumed: {},
    },
    bass: { available: true, p20 },
    viewing: { available: true, summary: 'RP23 viewing', primary_floor: primary, secondary_floor: secondary },
  };
}

const interpret = (viewing, extra = {}) => buildProjectInterpretation({
  snapshot: sevenSeatSnapshot(viewing), reportType: 'system_summary', ...extra,
});
const promptText = (interpretation) => formatInterpretationForPrompt(interpretation);

function writerPrompt({ brief, notes = null }) {
  const fixture = writer12Fixture();
  const proposal = { id: 'p1', project_id: 'project', client_brief: brief, metadata: {} };
  const input = buildWriterInput({
    pack: fixture.pack,
    designContext: buildWriterDesignContext({
      proposal, projectId: 'project', versionIds: fixture.pack.options.map((o) => o.version_id),
      pack: fixture.pack, savedInterpretation: null, dealerNotes: null, clarificationAnswers: null, designRationale: notes,
    }),
  });
  return { input, prompt: buildWriterPrompt({ input }) };
}

const coverageItems = (brief) => buildClientBriefCoverage({
  brief: { client_brief: brief },
  pack: writer12Fixture().pack,
  sections: [{ section: 'dynamic_range', text: 'The front loudspeakers have the reserve for demanding soundtracks.' }],
}).items;

test('A. shared family cinema at L3/L3: no comparison between rows is required or supplied', () => {
  const interpretation = interpret({ primary: 'L3', secondary: 'L3' });
  assert.equal(interpretation.reliable_evidence.viewing.primary_floor, 'L3');
  assert.equal(interpretation.reliable_evidence.viewing.secondary_floor, 'L3');
  const text = promptText(interpretation);
  assert.match(text, /\(Primary L3, Secondary L3\)/);
  // Equal rows keep the ordinary single-level viewing strength.
  const viewing = interpretation.strongest_areas.find((area) => area.area === 'Viewing geometry');
  assert.equal(viewing.level, 'L3');
  assert.equal(viewing.evidence, 'RP23 L3');
  for (const item of coverageItems(SHARED_BRIEF)) {
    for (const key of ROW_KEYS) assert.ok(!item.missing.includes(key), `shared use does not require ${key}`);
  }
  const { prompt } = writerPrompt({ brief: SHARED_BRIEF });
  assert.match(prompt, /never turn a different seating result into a client-facing comparison unless the brief asks for one/);
});

test('B. shared family cinema at L4/L2: different results neither require a comparison nor a negative qualification', () => {
  const interpretation = interpret({ primary: 'L4', secondary: 'L2' });
  const text = promptText(interpretation);
  assert.match(text, /\(Primary L4, Secondary L2\)/);
  assert.match(text, /not a reason to compare rows for the client/);
  assert.equal(interpretation.primary_seating_story_scope, SEATING_STORY_SCOPE);
  for (const item of coverageItems(SHARED_BRIEF)) {
    for (const key of ROW_KEYS) assert.ok(!item.missing.includes(key), `shared use does not require ${key}`);
  }
  // The rows' levels are not folded into one whole-cinema viewing level.
  const viewing = interpretation.strongest_areas.find((area) => area.area === 'Viewing geometry');
  assert.equal(viewing.level, null);
  assert.match(viewing.evidence, /RP23 L4 for the Primary seating row, L2 for the Secondary seating row/);
  const { prompt } = writerPrompt({ brief: SHARED_BRIEF });
  assert.match(prompt, /names both rows only as where the cinema is used asks for no row-by-row result/);
  // Engineering values themselves are unchanged by the labelling.
  assert.equal(interpretation.reliable_evidence.viewing.primary_floor, 'L4');
  assert.equal(interpretation.reliable_evidence.viewing.secondary_floor, 'L2');
});

test('C. L4/L1 with a recorded client and designer priority: the priority and its reason reach the writer accurately', () => {
  const interpretation = interpret({ primary: 'L4', secondary: 'L1' }, { recordedIntent: [PRIORITY_REASON] });
  assert.deepEqual(interpretation.important_design_decisions, [PRIORITY_REASON]);
  assert.match(promptText(interpretation), new RegExp(`Confirmed designer intent[^\\n]*${PRIORITY_REASON.slice(0, 40)}`));
  const { input, prompt } = writerPrompt({ brief: PRIORITY_BRIEF, notes: PRIORITY_REASON });
  assert.equal(input.editorial_brief.client_brief, PRIORITY_BRIEF, 'the client brief is carried unchanged');
  assert.equal(input.clarification_answers.supplied, true);
  assert.equal(input.clarification_answers.design_rationale, PRIORITY_REASON, 'the recorded reason is carried verbatim');
  assert.ok(prompt.includes(DESIGNER_REASONING_AUTHORITY.slice(0, 60)), 'the designer reasoning authority reaches the prompt');
  // One row named on its own is not a row comparison.
  for (const item of coverageItems(PRIORITY_BRIEF)) {
    for (const key of ROW_KEYS) assert.ok(!item.missing.includes(key), `a single named row does not require ${key}`);
  }
});

test('D. L4/L1 without a recorded priority: no front-row preference, guest assumption or manufactured reason is supplied', () => {
  const interpretation = interpret({ primary: 'L4', secondary: 'L1' });
  assert.deepEqual(interpretation.important_design_decisions, [], 'no reason is recorded');
  const text = promptText(interpretation);
  assert.match(text, /Confirmed designer intent \(recorded explanations only, otherwise none\): None identified\./);
  // The MLP basis is an engineering reference: it is never labelled or phrased as a priority.
  assert.match(text, /Assessment reference position \(an engineering reference, not a recorded client or designer priority\): The front row is the assessment reference position\./);
  assert.doesNotMatch(text, /Prioritised listening positions/);
  assert.doesNotMatch(text, /front row is the reference position/);
  assert.match(interpretation.design_philosophy.why_appropriate, /No client priorities beyond the design intent are stated/);
  // The lower result carries no instruction to supply a reason.
  assert.match(text, /where a lower result is stated and the interpretation records no reason for it, state the result and write no reason/);
  assert.doesNotMatch(text, /occasional guest|occasionally|lifestyle|guests?\b/i);
  const { prompt } = writerPrompt({ brief: SHARED_BRIEF });
  assert.match(prompt, /the assessment reference position is an engineering reference, never a priority/);
  assert.match(prompt, /never invent a reason, a priority, a budget or a decision it does not record/);
  assert.doesNotMatch(prompt, /which listening positions are prioritised/);
});

test('E. a comparison request without the literal row names is still recognised as a comparison', () => {
  for (const phrase of [
    COMPARISON_BRIEF,
    'Compare the experience across each seating row.',
    'Which of both rows has the better performance?',
  ]) {
    const [item] = coverageItems(phrase);
    assert.ok(ROW_KEYS.every((key) => item.missing.includes(key)), `recognised: ${phrase}`);
  }
  // Ordinary shared use of the two rows is still not a comparison.
  for (const phrase of ['Both rows will be used by the family for film nights.', 'The two rows are used equally.']) {
    const [item] = coverageItems(phrase);
    assert.ok(ROW_KEYS.every((key) => !item.missing.includes(key)), `not a comparison: ${phrase}`);
  }
  const { prompt } = writerPrompt({ brief: COMPARISON_BRIEF });
  assert.match(prompt, /explicitly asked for results or a comparison by seating row, each row is stated on its own result/);
});

test('F. the seven-seat project: design rationale reaches the writer without an achieved-uniform-bass claim or a whole-cinema viewing claim', () => {
  const interpretation = interpret({ primary: 'L4', secondary: 'L1' }, { recordedIntent: [SUB_REASON] });
  const text = promptText(interpretation);
  // The facts of the design.
  assert.equal(interpretation.room_type, 'Multi-row cinema');
  assert.equal(interpretation.reliable_evidence.screen.width_m, 3.302);
  assert.equal(interpretation.reliable_evidence.screen.size_inches, 149);
  assert.match(text, /Subwoofers: 2, One front and one rear subwoofer/);
  // The recorded intention arrives as intention.
  assert.deepEqual(interpretation.important_design_decisions, [SUB_REASON]);
  assert.match(text, /Confirmed designer intent[^\n]*improve bass consistency across the seats/);
  // P20 at L1 is not a usable positive consistency result, so no achieved-uniform-bass claim is supplied.
  assert.ok(!interpretation.reliable_evidence.bass.some((row) => row.parameter_id === 20), 'P20 L1 is not carried as usable evidence');
  assert.ok(!interpretation.strongest_areas.some((area) => area.area === 'Bass consistency'), 'bass consistency is not a strength');
  assert.match(text, /Bass consistency across seats \(use only where reliable, positive and useful\): None identified\./);
  assert.match(text, /a multi-subwoofer arrangement is a method rather than a proven outcome/);
  // RP22 category floors are labelled by seat scope, and viewing is stated per row.
  const spatial = interpretation.strongest_areas.find((area) => area.area === 'Spatial Resolution');
  assert.equal(spatial.evidence, 'Primary seat floor L4');
  assert.ok(!text.includes('project floor'), 'no category floor is worded as a whole-project result');
  const viewing = interpretation.strongest_areas.find((area) => area.area === 'Viewing geometry');
  assert.equal(viewing.level, null, 'no single viewing level is claimed for the whole cinema');
  assert.ok(text.includes(VIEWING_EVIDENCE_SCOPE), 'the viewing scope statement accompanies the viewing evidence');
  assert.ok(text.includes('RP23 viewing (Primary L4, Secondary L1)'), 'each row is stated at its own level');
  // The brief items do not ask for row-by-row results.
  for (const item of coverageItems(SHARED_BRIEF)) {
    for (const key of ROW_KEYS) assert.ok(!item.missing.includes(key), `the seven-seat brief does not require ${key}`);
  }
  // The writer input carries the recorded reason and the brief, and no priority the project does not record.
  const { input, prompt } = writerPrompt({ brief: SHARED_BRIEF, notes: SUB_REASON });
  assert.equal(input.clarification_answers.design_rationale, SUB_REASON);
  assert.equal(input.editorial_brief.client_brief, SHARED_BRIEF);
  assert.match(prompt, /never invent a reason, a priority, a budget or a decision it does not record/);
});