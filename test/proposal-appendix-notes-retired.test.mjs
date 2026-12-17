/**
 * The Client Proposal carries no automatic editorial notes.
 *
 * A proposal contains only what a dealer would choose to put in front of the
 * customer. The closing "Appendix Notes" (commentary about the source of the
 * writing) is never requested, never listed in the editor, never previewed and
 * never printed, and nothing replaces it. A draft filed under the earlier
 * contract is still read and re-validated against the section set it was
 * written under, and its stored evidence is untouched.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { writer12Fixture } from './fixtures/proposalWriter12Fixtures.mjs';
import { NO_AI_COMMENTARY_RULE } from '../base44/shared/noAiCommentaryAuthority.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildWriterPrompt, writerOutputJsonSchema } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import {
  WRITER_SECTIONS, WRITER_SECTION_IDS, ACTIVE_WRITER_SECTION_IDS, RETIRED_WRITER_SECTION_IDS,
  WRITER_WRITING_RULES, contractSectionsOf, writerSectionsForMode, writerOutputSchema,
} from '../base44/shared/proposalWriter/writerContractSchema.js';
import { composeEditedSections, editableSectionFields } from '../base44/shared/proposalEdit/proposalEditEditorModel.js';
import { composeWriterSectionBodies } from '../base44/shared/proposalWriter/writerSectionMapping.js';

const freshInput = () => buildWriterInput({ pack: writer12Fixture().pack });

test('the writer is never asked for Appendix Notes', () => {
  const input = freshInput();
  const prompt = buildWriterPrompt({ input });
  assert.deepEqual(RETIRED_WRITER_SECTION_IDS, ['appendix_notes']);
  assert.equal(input.section_requirements.some((entry) => entry.section === 'appendix_notes'), false);
  assert.equal(contractSectionsOf(input).some((entry) => entry.section === 'appendix_notes'), false);
  assert.equal(writerOutputSchema('single').sections.some((entry) => entry.section === 'appendix_notes'), false);
  assert.equal(writerOutputJsonSchema().properties.sections.items.properties.section.enum.includes('appendix_notes'), false);
  assert.equal(writerSectionsForMode('single').some((entry) => entry.section === 'appendix_notes'), false);
  assert.match(prompt, /one of: decision_summary, [^\n]*overall_design\./);
  assert.doesNotMatch(prompt, /Appendix Notes/);
  assert.doesNotMatch(prompt, /accompanying report/);
});

test('the permanent no-commentary rule governs the writer, and nothing replaces the retired note', () => {
  const rules = WRITER_WRITING_RULES.join('\n');
  const prompt = buildWriterPrompt({ input: freshInput() });
  assert.equal(prompt.split(NO_AI_COMMENTARY_RULE).length - 1, 1);
  assert.doesNotMatch(rules, /commentary about the source of the writing/);
  assert.doesNotMatch(rules, /Appendix Notes/);
  assert.doesNotMatch(rules, /accompanying report/);
});

test('the editor lists no Appendix Notes field, even for a copy that holds one', () => {
  const sections = WRITER_SECTION_IDS.map((section) => ({ section, text: `Copy for ${section}.`, claim_ids: [] }));
  for (const mode of ['single', 'comparison']) {
    const fields = editableSectionFields(sections, mode);
    assert.deepEqual(fields.map((field) => field.section), [...ACTIVE_WRITER_SECTION_IDS]);
    assert.equal(fields.some((field) => /appendix/i.test(field.title)), false);
  }
});

test('the published document never carries the retired section', () => {
  const sections = WRITER_SECTION_IDS.map((section) => ({ section, text: `Copy for ${section}.`, claim_ids: [] }));
  const { bodies, unmapped } = composeWriterSectionBodies({ output: { sections }, mode: 'single' });
  assert.deepEqual(unmapped, []);
  assert.equal(JSON.stringify(bodies).includes('Copy for appendix_notes.'), false);
  assert.equal(JSON.stringify(bodies).includes('Appendix'), false);
});

test('a new copy never gains a retired section, and an earlier one keeps its stored text untouched', () => {
  const fresh = ACTIVE_WRITER_SECTION_IDS.map((section) => ({ section, text: `Copy for ${section}.`, claim_ids: [] }));
  const composedNew = composeEditedSections({ generatedSections: fresh, currentSections: fresh, drafts: {} });
  assert.deepEqual(composedNew.map((entry) => entry.section), [...ACTIVE_WRITER_SECTION_IDS]);

  const earlier = WRITER_SECTION_IDS.map((section) => ({ section, text: `Copy for ${section}.`, claim_ids: ['claim_x'] }));
  const composedEarlier = composeEditedSections({
    generatedSections: earlier, currentSections: earlier, drafts: { appendix_notes: 'forged' },
  });
  const kept = composedEarlier.find((entry) => entry.section === 'appendix_notes');
  assert.equal(kept.text, 'Copy for appendix_notes.');
  assert.deepEqual(kept.claim_ids, ['claim_x']);
});

test('an earlier draft is still read against the section set it was written under', () => {
  const input = { ...freshInput(), section_requirements: WRITER_SECTIONS.map((entry) => ({ section: entry.section, word_limit: entry.word_limit })) };
  assert.equal(contractSectionsOf(input).some((entry) => entry.section === 'appendix_notes'), true);
});

test('no surface prints or previews the retired section', () => {
  const preview = readFileSync('src/components/proposal/generation/ProposalEditCopyPreview.jsx', 'utf8');
  assert.match(preview, /visibleCopySections\(sections\)/);
  assert.match(preview, /shown\.map\(\(section\) =>/);
  assert.doesNotMatch(preview, /\bsections\.map\(/);
  const sections = readFileSync('src/components/proposal/proposalSections.js', 'utf8');
  assert.match(sections, /RETIRED_WRITER_SECTIONS = Object\.freeze\(\['appendix_notes'\]\)/);
});