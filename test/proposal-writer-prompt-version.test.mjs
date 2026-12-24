//
// The writer prompt version, and the two things it has to keep apart: a
// generation made before the writing authority changed, and one made after it.
//
// The authority gained the proposal sales authority and began to be carried as
// ONE block rather than spread character by character, and it later gained the
// proposal-stage rule that sells what is strong and refuses design-stage
// commentary. Both are material changes to what the writer reads, so the version
// moved to 2, to 4, and to 6 when the sales authority gained the experience rule,
// the lower-priced-option rule, the repetition ban and the scoped-claim
// instruction, and every new record must store it. The live
// generation the review was run on is the fixture: it keeps the version it was
// filed under, its stored input is never rewritten, and the pack and contract it
// cites are unchanged — only the prompt version moved.
//
// No GPT call is made here.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WRITER_CONTRACT_VERSION, WRITER_PROMPT_VERSION } from '../base44/shared/proposalWriter/writerContractSchema.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { buildGenerationRecord } from '../base44/shared/proposalGeneration/proposalGenerationRecord.js';
import { buildProposalWritingAuthority } from '../base44/shared/soundProofWritingAuthority.js';

/** The live generation filed under prompt 1: the historical record, untouched. */
const historical = JSON.parse(readFileSync(new URL('./fixtures/marqueeLiveGeneration.json', import.meta.url), 'utf8'));
const pack = historical.input.evidence_pack;

const VERSION_1 = 'proposal-writer-prompt-1';
const VERSION_3 = 'proposal-writer-prompt-3';
// Generation 13 is the design-context pass: the writer is given the verified ADI
// interpretation and the designer's brief, and the Design Summary introduces the
// cinema instead of opening on the top-ranked result.
// Generation 14 is the editorial-standard pass: the writer is given its role, the
// internal editorial plan, the Design Summary structure, the distinct job of each
// section, the house style and the brief-coverage responsibility. No validation
// rule, section identity or claim-grounding rule changed.
// Generation 15 is the design-philosophy pass: the writer is given the Sound
// Proof design philosophy (the best design satisfies the brief while balancing
// performance, practicality, aesthetics and cost, so a result below the highest
// available level is a legitimate design decision), the reasoning behind the
// recommendation, the value-engineering rule, the design team's own judgement
// written as we, and the engineering safeguards. No validation rule, section
// identity, word limit or claim-grounding rule changed.
// Generation 16 is the natural-writing pass: the editorial instructions are
// refined to the Sound Proof Natural Writing Standard (a natural British
// cinema-design voice, varied sentences, no stock connective, no mechanically
// repeated paragraph opener, no generic marketing phrase and no em dash), the
// whole document is reviewed as one document before it is returned, and the em
// dash, the stock connective, the generic phrase and the repeated opener are now
// refused by the validator. No section identity, word limit or claim-grounding
// rule changed.
// Generation 17 is the Presented Options pass: the contract no longer requires
// the writer to state that the predicted acoustic performance is unchanged when
// seating or layout alternatives are presented, because no allowed engineering
// claim establishes it and the validator correctly refused the ungrounded
// statement. The section presents the options as practical and visual
// alternatives instead. No section identity, word limit, claim-grounding rule or
// validation rule changed.
// Generation 18 is the confident-reasoning pass: the writing authority states the
// three forms of knowledge and the writer explains an established principle and a
// recorded designer intention confidently, while the result this design achieved is
// still read only from the frozen evidence and never weakened into an apology. The
// principle register tells a sentence that explains WHY an approach is used apart
// from one that claims what the design achieved, so design reasoning about bass
// consistency is no longer refused as an unsupported consistency claim. No section
// identity, word limit, figure, level, product or claim-grounding rule changed.
// Generation 19 is the narrative-synthesis pass: the writing authority keeps the
// three forms of knowledge distinct in ADI's own reasoning and writes them as one
// natural account of the design, moving between what has been specified, why the
// approach is appropriate, what it is intended to provide and what the engineering
// supports, with that movement varying from subject to subject rather than
// following one fixed order. No section identity, word limit, figure, level,
// product, claim-grounding or validation rule changed.
// Generation 20 is the presentation-and-identity pass: the guidance states that
// the project, client and reference names identify the document and are never the
// subject of a narrative sentence, that Dynamic Range opens on the experience in
// the room with each output figure following it as the proof, and that Overall
// Design closes on a fresh judgement rather than restating the Design Summary. No
// section identity, word limit, figure, level, product, claim-grounding or
// validation rule changed.
// Generation 21 is the professional-writing refinement: Dynamic Range opens on
// the experience of dynamic contrast with the output figures as proof of output
// capability alone, Timbre Matching leads with the tonal benefit the client
// hears across the seating area while P16 and P17 keep their own speaker-group
// scope, Spatial Resolution explains why the loudspeaker positions matter from
// this design's own arrangement and seating, Overall Design closes on a
// confident recommendation, and the sales authority states positively what a
// result below the highest available level contributes. No section identity,
// word limit, figure, level, product, claim-grounding or validation rule
// changed.
// Generation 22 is the final Spatial Resolution and Dynamic Range refinement.
// Spatial Resolution opens on the listening experience and explains the
// arrangement as what produces it, never opening on a position that falls
// within a recommended limit. Dynamic Range explains both ends of the range,
// quiet detail as well as loud impact, why the contrast matters, and keeps the
// frozen output figures as supporting evidence of output capability alone,
// never as proof of low-level resolution. Timbre Matching and Overall Design
// are untouched, and no section identity, word limit, figure, level, product,
// claim-grounding or validation rule changed.
// Generation 23 is the story-not-mechanism pass: the single-option Design Overview
// is no longer asked for the layout's channel count or for where the overhead
// channels are placed, its requirement now explains the arrangement in terms of
// what the client hears and names no feature the design lacks, and the writer is
// given the client narrative register (no channel count as a selling point, no
// absent feature, no mechanism explained, no boundary distance or parameter number
// in the main narrative). A TV media room's Design Summary and Design Overview are
// briefed short and plain by their own authority. No section identity, word limit,
// claim-grounding or validation rule changed.
// Generation 25 is the Design Intent pass: the mandatory recommendation opening
// is removed from the report and proposal writing contracts. The copy is design
// intent instead, an experienced cinema designer explaining a system they believe
// in: no mandatory opening phrase, no fixed narrative structure, no "Our
// recommendation is" and no "We recommend", and the closing Overall Design brings
// the design together as the designer's own judgement rather than announcing a
// recommendation. The Design Intent philosophy is a section of the shared writing
// authority, so the reports, the summary and the proposals read one guide, and the
// validator is untouched: a recommendation the evidence does not support is still
// refused. No section identity, word limit, figure, level, product,
// claim-grounding or validation rule changed.
// Generation 26 is the natural language refinement: the writer selects the three or
// four aspects that matter most in this cinema rather than mentioning everything,
// writes the way a designer would say it aloud rather than in the abstract register
// a report uses, explains an established engineering principle confidently without
// waiting for a high Performance Level while never turning a principle into a
// promised result, and reviews its own copy with the designer's ear. No section
// identity, word limit, figure, level, product, claim-grounding or validation rule
// changed.
// Generation 27 is the editorial-reference refinement: the natural writing
// standard no longer shows the writer any example of awkward language, and it
// carries short approved passages instead, as editorial references that show the
// register at its best. Every principle the standard stated is unchanged. No
// section identity, word limit, figure, level, product, claim-grounding or
// validation rule changed.
// Generation 28 is the comparison-attribution refinement: the writer is given a
// clearly separated per-option evidence summary (products, RP22 parameter values
// and levels, and the exact own/shared claim IDs that belong to each option) and
// is told to name each option only by its saved version name, attribute a product
// or a result only to the option whose summary lists it, cite only the specific
// option-and-parameter claim IDs for each substantive sentence, keep P16/P17
// tonal claims grounded in the option's own tonal evidence (never bass claims),
// and keep the P12 screen-stage difference distinct from P13/P16 using "screen
// stage" (two words) rather than a hyphenated form. No section identity, word
// limit, figure, level, product, claim-grounding or validation rule changed.
// Generation 37 is the PROPOSAL-05C editorial refinement: one distinct purpose per
// section, evidence boundaries kept internal, the three cinema sound pillars kept
// apart, and a natural customer-specific close. No section identity, word limit,
// claim grounding or validation rule changed.
// Generation 38 is the PROPOSAL-05D.1 cinema terminology refinement: the screen is
// the screen, picture and image describe only what is displayed, and seats are
// preferred to listening positions. Wording only.
// Generation 39 is the PROPOSAL-05D.2 Technical Report-led refinement: the
// narrative rests on the engineering purpose of the design and describes the
// listening area as a whole where the evidence supports it. Wording only.
// Generation 40 is PROPOSAL-05: the permanent governing editorial authority
// consolidates the earlier overlapping editorial rules. Wording only.
// Generation 41 retires the closing Appendix Notes: the writer is no longer asked
// for it and the proposal carries no commentary about its own writing.
// Generation 42 is the permanent No AI Commentary rule: one authority in the shared
// writing authority, a wording-only validator rejection, and the same clean-up on
// regeneration, the ADI rewrite, the preview and the PDF. Wording only.
// Generation 43 is the PROPOSAL-05E.1B writing refinement (Natural Writing Standard 10).
// Generation 44 is BRIEF-03: the installer's professional direction, frozen with the
// proposal, reaches the writer as a distinct source. Wording and input only.
// Generation 45 aligns Dynamic Range with the commercial surplus guard.
// Generation 46 separates a verified model total from its positions.
const CURRENT = 'proposal-writer-prompt-46';

test('the writer prompt version is the current one', () => {
  assert.equal(WRITER_PROMPT_VERSION, CURRENT);
  assert.notEqual(CURRENT, VERSION_3, 'the proposal-stage change is a new generation');
});

test('a new writer input carries the current prompt version', () => {
  const input = buildWriterInput({ pack });
  assert.equal(input.prompt_version, CURRENT);
});

test('a new generation records the current prompt version', () => {
  const input = buildWriterInput({ pack });

  const record = buildGenerationRecord({
    proposalId: 'proposal_live',
    projectId: 'project_live',
    pack,
    writerInput: input,
    createdBy: 'designer@example.com',
    createdAt: '2026-10-06T20:00:00.000Z',
    generationNumber: 1,
  });

  assert.equal(record.prompt_version, CURRENT);
  assert.equal(record.gpt_input.prompt_version, CURRENT);
  assert.equal(record.contract_version, WRITER_CONTRACT_VERSION, 'a new record carries the current contract generation');
  assert.equal(historical.contract_version, 1, 'a historical record keeps the contract generation it was filed under');
});

test('a generation filed under prompt 1 keeps prompt 1', () => {
  assert.equal(historical.prompt_version, VERSION_1);
  assert.equal(historical.input.prompt_version, VERSION_1);
});

test('the same pack builds the current input, and the historical input is never rewritten', () => {
  const input = buildWriterInput({ pack });

  assert.equal(input.contract_version, WRITER_CONTRACT_VERSION);
  assert.equal(historical.input.contract_version, 1, 'the historical input is still read against the agreement it was written under');
  assert.equal(input.evidence_pack.pack_fingerprint, historical.input.evidence_pack.pack_fingerprint);
  assert.equal(typeof historical.input.input_fingerprint, 'string');
  assert.notEqual(input.input_fingerprint, historical.input.input_fingerprint);
});

test('the full writing authority is carried as one intact block', () => {
  const prompt = buildWriterPrompt({ input: buildWriterInput({ pack }) });
  const authority = buildProposalWritingAuthority();

  assert.equal(prompt.split(authority).length, 2, 'the authority appears once, verbatim and whole');
  assert.deepEqual(
    prompt.split('\n').filter((line) => line.length === 1),
    [],
    'no line of the prompt is a single character: the authority is not spread',
  );
  assert.ok(prompt.includes(CURRENT), 'the prompt carries the input, which states the version it was written under');
});
test('Dynamic Range leaves P14 margins to the evidence table', () => {
  const input = buildWriterInput({ pack });
  const instructions = JSON.stringify(input) + buildWriterPrompt({ input });
  assert.doesNotMatch(instructions, /Only Parameter 14 states|Parameter 14 alone may|margin of predicted bass capability over the selected target/i);
  assert.match(instructions, /Leave bass output figures and margins to the evidence table/i);
});

test('the writer separates a model total from individual positions', () => {
  const prompt = buildWriterPrompt({ input: buildWriterInput({ pack }) });
  assert.match(prompt, /Describe positions separately without repeating the model name beside a partial count/);
});
