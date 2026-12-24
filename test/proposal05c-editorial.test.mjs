/**
 * PROPOSAL-05C: the final editorial refinement of the proposal writer.
 *
 * Runs the real pathway (design context -> writer input -> writer prompt) on a
 * frozen fixture pack. No proposal is generated and no provider is called.
 * Section identities, word limits and every validation rule are untouched; this
 * file pins the instruction changes only.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { writer12Fixture } from './fixtures/proposalWriter12Fixtures.mjs';
import { buildWriterDesignContext } from '../base44/shared/proposalWriter/writerDesignContext.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { validateWriterOutput } from '../base44/shared/proposalWriter/writerOutputValidator.js';
import {
  WRITER_PROMPT_VERSION, WRITER_CONTRACT_VERSION, WRITER_WRITING_RULES, WRITER_SECTIONS,
} from '../base44/shared/proposalWriter/writerContractSchema.js';
import {
  NATURAL_WRITING_STANDARD_VERSION, NATURAL_REPETITION_RULE, NATURAL_SECTION_RESPONSIBILITY_RULE,
  NATURAL_EDITORIAL_AUTHORITY,
} from '../base44/shared/proposalWriter/writerNaturalWritingStandard.js';

const BRIEF = 'The family wants a relaxed room for weekend films with the children, with clear dialogue for everyone on the sofa.';
const NOTES = 'We kept the sofa back from the screen so the whole family shares one picture.';

function run({ notes } = {}) {
  const fixture = writer12Fixture();
  const proposal = { id: 'p1', project_id: 'project', client_brief: BRIEF, metadata: {} };
  const input = buildWriterInput({
    pack: fixture.pack,
    designContext: buildWriterDesignContext({
      proposal, projectId: 'project', versionIds: fixture.pack.options.map((o) => o.version_id),
      pack: fixture.pack, savedInterpretation: null, dealerNotes: null,
      clarificationAnswers: null, designRationale: notes,
    }),
  });
  // The projection-room editorial reading applies, as it does for a real cinema.
  input.evidence_pack.options[0].facts.screen = { ...(input.evidence_pack.options[0].facts.screen || {}), display_type: 'projector_screen' };
  return { fixture, input, prompt: buildWriterPrompt({ input }) };
}

const sectionRequirement = (key) => {
  const section = (Array.isArray(WRITER_SECTIONS) ? WRITER_SECTIONS : Object.values(WRITER_SECTIONS))
    .find((s) => s.section === key || s.key === key);
  assert.ok(section, `${key} is a contract section`);
  return `${section.requirement_single || ''} ${section.requirement || ''}`;
};

test('the writer is on the PROPOSAL-05C generation, with the contract unchanged', () => {
  assert.equal(WRITER_PROMPT_VERSION, 'proposal-writer-prompt-46');
  assert.equal(NATURAL_WRITING_STANDARD_VERSION, 10);
  assert.equal(WRITER_CONTRACT_VERSION, 2);
  const { input } = run({});
  assert.equal(input.prompt_version, WRITER_PROMPT_VERSION);
});

test('competing section-responsibility instructions are consolidated into one statement', () => {
  const { prompt } = run({});
  assert.equal(prompt.includes('DISTINCT SECTION RESPONSIBILITIES'), false);
  assert.ok(prompt.includes(NATURAL_REPETITION_RULE));
  assert.ok(prompt.includes(NATURAL_SECTION_RESPONSIBILITY_RULE));
  assert.match(NATURAL_REPETITION_RULE, /never restate the opening summary at the end/);
  assert.equal(WRITER_WRITING_RULES.some((rule) => /Design Summary introduces the cinema; Design Overview explains/.test(rule)), false);
});

test('engineering safeguards stay internal and no safeguard wording is handed to the writer to copy', () => {
  const { prompt } = run({});
  assert.match(prompt, /ENGINEERING SAFEGUARDS STAY IN THE BACKGROUND/);
  assert.match(prompt, /simply leave an unsupported benefit out/);
  assert.equal(prompt.includes('ENGINEERING SUPPORTS THE NARRATIVE'), false);
  assert.equal(prompt.includes('without turning X into a claim'), false);
  assert.ok(WRITER_WRITING_RULES.some((rule) => /evidence boundaries decide what you claim and are never part of what you write/.test(rule)));
});

test('a genuine material limitation is still stated honestly, once and in proportion', () => {
  const { prompt } = run({});
  assert.match(prompt, /material limitation that matters to this customer is stated once, honestly and in proportion/);
  assert.ok(WRITER_WRITING_RULES.some((rule) => /still stated honestly, once, in proportion/.test(rule)));
  assert.match(prompt, /Results are predicted from the design, never written as measured/);
});

test('timbre matching keeps loudspeaker-to-loudspeaker continuity apart from seat-to-seat consistency', () => {
  const text = sectionRequirement('timbre_matching');
  assert.match(text, /tonal continuity between the loudspeakers/);
  assert.match(text, /tonal consistency across the seats/);
  assert.match(text, /never offer the seat-to-seat result as proof that the loudspeaker groups match/);
  assert.match(text, /never write both parameters/);
});

test('dynamic range remains a capability section, kept distinct from the other pillars', () => {
  const text = sectionRequirement('dynamic_range');
  assert.match(text, /CAPABILITY IS NOT HEADROOM/);
  assert.match(text, /dialogue/);
});

test('the closing section is a customer-specific conclusion, not a recap or a stock invitation', () => {
  const text = sectionRequirement('overall_design');
  assert.match(text, /natural, engaging conclusion that is specific to this customer/);
  assert.match(text, /do not walk back through the strengths/);
  const { prompt } = run({});
  assert.equal(prompt.includes('one relevant invitation to review or hear'), false);
});

test('the emphasis on dialogue, bass and cinematic immersion is preserved', () => {
  const { prompt } = run({});
  assert.match(prompt, /dialogue/i);
  assert.match(prompt, /bass/i);
  assert.match(prompt, /cinematic immersion/i);
});

test('Client Brief interpretation and Optional Design Notes still reach the writer', () => {
  const { input, prompt } = run({ notes: NOTES });
  assert.equal(input.editorial_brief.client_brief, BRIEF);
  assert.equal(input.clarification_answers.design_rationale, NOTES);
  assert.ok(prompt.includes('weekend films with the children'));
  assert.ok(prompt.includes('kept the sofa back from the screen'));
  assert.match(prompt, /Treat clarification_answers\.design_rationale as reported professional intent only/);
});

test('the engineering validation of a draft is unchanged by the instruction refinement', () => {
  const { input, fixture } = run({});
  const withNotes = run({ notes: NOTES });
  const bare = validateWriterOutput({ input, output: fixture.output });
  const noted = validateWriterOutput({ input: withNotes.input, output: fixture.output });
  assert.deepEqual(bare.violations, noted.violations);
});

test('PROPOSAL-05: the governing editorial authority is stated once, first, and takes precedence', () => {
  const { prompt } = run({});
  const A = NATURAL_EDITORIAL_AUTHORITY;
  assert.equal(A.includes('\u2014'), false);
  assert.equal(prompt.split(A).length - 1, 1);
  assert.ok(prompt.indexOf(A) < prompt.indexOf('=== THE WRITER INPUT'));
  assert.match(A, /take precedence over any conflicting section-level writing instruction/);
  assert.match(A, /We design excellent cinemas because we understand what makes them excellent\. We personalise the recommendation because we understand the customer\. We demonstrate our credibility through engineering, and communicate its value through the experience of owning the cinema/);
  assert.match(A, /verified Technical Report is the authority for engineering evidence/);
  assert.match(A, /dealer commentary never overrides verified engineering evidence/);
  assert.match(A, /Spatial resolution is.*Dynamic range is.*Timbre matching is/);
  assert.match(A, /never turn them into a checklist/);
  assert.match(A, /describe performance across the listening area as a whole/);
  assert.match(A, /Never imply that every seat achieves identical performance/);
  assert.match(A, /PERSONAL DOES NOT MEAN SENTIMENTAL/);
  assert.match(A, /The conclusion brings together the particular strengths of this cinema/);
  assert.doesNotMatch(prompt, /use its verified share of the seats to show why it deserves attention/);
});

test('PROPOSAL-05: personalisation is proportionate and a minimal brief is enough', () => {
  const { prompt } = run({});
  const A = NATURAL_EDITORIAL_AUTHORITY;
  assert.match(A, /PERSONALISATION IS PROPORTIONATE/);
  assert.match(A, /An ordinary requirement is not presented as an unusual or distinctive motivation/);
  assert.match(A, /Do not keep referring to the family, their evenings together or their emotional relationship with watching films/);
  assert.match(A, /Where the customer has a genuinely specific requirement, explain how it influenced the design/);
  assert.match(A, /Never force a reference to the Client Brief into every section or into the conclusion/);
  assert.match(A, /equally convincing when the brief is minimal or absent/);
  assert.match(prompt, /refer to the brief only where a specific requirement genuinely influenced the design, and never in every section or in the conclusion/);
  assert.doesNotMatch(prompt, /open with what this customer wants from the room/);
  assert.doesNotMatch(prompt, /Finish on what this particular cinema gives the client/);
});

test('PROPOSAL-05: the four earlier overlapping rules no longer exist as competing layers', async () => {
  const standard = await import('../base44/shared/proposalWriter/writerNaturalWritingStandard.js');
  for (const name of ['NATURAL_REPORT_LED_RULE', 'NATURAL_CINEMA_TERMINOLOGY_RULE', 'NATURAL_CINEMA_SOUND_KNOWLEDGE_RULE', 'NATURAL_FILM_EMPHASIS_RULE']) {
    assert.equal(standard[name], undefined, name);
  }
});

test('PROPOSAL-05D.1: the screen is the screen, picture and image describe what is displayed, seats are preferred', () => {
  const { prompt } = run({});
  assert.ok(prompt.includes(NATURAL_EDITORIAL_AUTHORITY));
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /Say screen for the physical screen, never picture or image/);
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /picture quality, image brightness or the cinematic scale of the projected image/);
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /Say seats rather than listening positions/);
  assert.match(NATURAL_EDITORIAL_AUTHORITY, /Viewing-angle figures, seating geometry and technical terminology stay in the Technical Report/);
});