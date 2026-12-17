//
// PROPOSAL-05D.1R.1 — dealer editorial control is separate from the ADI writer contract.
//
// A dealer may reword a sentence, change vocabulary and remove figures or a model
// name without altering verified engineering. A genuine factual contradiction or an
// unsupported performance claim is still refused. A withdrawn section (Appendix
// Notes) never blocks a save. The frozen generation is never touched.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { WRITER_REJECTION } from '../base44/shared/proposalWriter/writerContractSchema.js';
import { EDIT_VALIDATION_STATUS } from '../base44/shared/proposalEdit/editStatuses.js';
import {
  EDIT_VALIDATION_MODE,
  isFactualViolation,
  explainEditConflicts,
  conflictSummary,
} from '../base44/shared/proposalEdit/editorialEditValidation.js';
import { validateEditedCopy } from '../base44/shared/proposalEdit/proposalEditCopy.js';
import {
  EDIT_AT_FIRST,
  EDIT_BY,
  blockedClaimSections,
  changedLevelSections,
  changedParameterSections,
  codesOf,
  editWorld,
  sectionsOf,
  unselectedProductSections,
  withText,
} from './fixtures/proposalEditFixtures.mjs';

function save(world, sections, baseSections = null) {
  return world.edits.appendEdit({
    generationId: world.generation.generation_id,
    editedSections: sections,
    editedBy: EDIT_BY,
    editedAt: EDIT_AT_FIRST,
    judge: { mode: EDIT_VALIDATION_MODE.DEALER, baseSections: baseSections || sectionsOf(world.input) },
  });
}

const rewordOf = (sections, id, change) =>
  sections.map((entry) => (entry.section === id ? { ...entry, text: change(entry.text) } : entry));

test('1. ordinary wording change (listening positions to seats) is saved', () => {
  const world = editWorld();
  const base = sectionsOf(world.input);
  const edited = rewordOf(base, 'overall_design', (text) =>
    text.replace(/listening positions?/gi, 'seats').replace(/\.$/, '. Every seat shares the same experience.'));
  const record = save(world, edited, base);
  assert.equal(record.validation_status, EDIT_VALIDATION_STATUS.VALID, JSON.stringify(record.validation_errors));
});

test('2. removing a sentence that carried figures is saved (omission is not contradiction)', () => {
  const world = editWorld();
  const base = sectionsOf(world.input);
  const edited = rewordOf(base, 'key_performance_highlights', (text) => {
    const sentences = text.split(/(?<=\.)\s+/);
    return sentences.length > 1 ? sentences.slice(0, -1).join(' ') : text;
  });
  const record = save(world, edited, base);
  assert.equal(record.validation_status, EDIT_VALIDATION_STATUS.VALID, JSON.stringify(record.validation_errors));
});

test('3. a tone-only rewrite of a section is saved', () => {
  const world = editWorld();
  const base = sectionsOf(world.input);
  const edited = rewordOf(base, 'spatial_resolution', (text) => `In practical terms, ${text.charAt(0).toLowerCase()}${text.slice(1)}`);
  const record = save(world, edited, base);
  assert.equal(record.validation_status, EDIT_VALIDATION_STATUS.VALID, JSON.stringify(record.validation_errors));
});

test('4. a retired Appendix Notes section never blocks a save, present, altered or absent', () => {
  const world = editWorld();
  const base = sectionsOf(world.input);
  const edited = rewordOf(base, 'overall_design', (text) => `${text} Seats are well matched.`);
  const withAppendix = save(world, edited, base);
  assert.equal(withAppendix.validation_status, EDIT_VALIDATION_STATUS.VALID, JSON.stringify(withAppendix.validation_errors));
  const withoutAppendix = validateEditedCopy({
    generation: world.generation,
    editedSections: edited.filter((entry) => entry.section !== 'appendix_notes'),
    validation: { mode: EDIT_VALIDATION_MODE.DEALER, baseSections: base },
  });
  assert.equal(withoutAppendix.valid, true, JSON.stringify(withoutAppendix.violations));
});

test('5. ADI wording (full mode) for an untouched draft passes, and does not re-judge untouched sections', () => {
  const world = editWorld();
  const base = sectionsOf(world.input);
  const result = validateEditedCopy({
    generation: world.generation,
    editedSections: base,
    validation: { mode: EDIT_VALIDATION_MODE.FULL, baseSections: base },
  });
  assert.equal(result.valid, true, JSON.stringify(result.violations));
  assert.deepEqual(result.reviewed_sections, []);
});

test('a changed figure is still refused for a dealer, and explained', () => {
  const world = editWorld();
  for (const parameter of ['P12', 'P13', 'P14', 'P18', 'P19', 'P20']) {
    const record = save(world, changedParameterSections(world.input, parameter));
    assert.equal(record.validation_status, EDIT_VALIDATION_STATUS.NEEDS_HUMAN_REVIEW, parameter);
    assert.ok(codesOf(record).includes(WRITER_REJECTION.CHANGED_PARAMETER_VALUE), parameter);
  }
  const fresh = editWorld();
  const record = save(fresh, changedParameterSections(fresh.input, 'P12'));
  const conflicts = explainEditConflicts({ violations: record.validation_errors, generation: fresh.generation });
  assert.ok(conflicts.length > 0);
  assert.match(conflictSummary(conflicts), /not a figure in the verified design/);
});

test('a moved Performance Level, an unselected product and an unsupported claim are still refused', () => {
  const world = editWorld();
  assert.ok(codesOf(save(world, changedLevelSections(world.input))).includes(WRITER_REJECTION.CHANGED_LEVEL));
  assert.ok(codesOf(save(world, unselectedProductSections(world.input))).includes(WRITER_REJECTION.UNSELECTED_PRODUCT));
  const blocked = save(world, blockedClaimSections(world.input));
  assert.equal(blocked.validation_status, EDIT_VALIDATION_STATUS.NEEDS_HUMAN_REVIEW);
});

test('style-only rejections are not factual; an omitted centre arrangement is not a conflict', () => {
  assert.equal(isFactualViolation({ code: WRITER_REJECTION.CHANGED_PARAMETER_VALUE }), true);
  assert.equal(isFactualViolation({ code: WRITER_REJECTION.MULTI_CABINET_CHANNEL, detail: 'required_arrangement_not_described:centre' }), false);
  assert.equal(isFactualViolation({ code: 'some_style_rule' }), false);
});

test('the frozen generation and its evidence are untouched by an edit', () => {
  const world = editWorld();
  const before = JSON.stringify(world.generation);
  save(world, withText(world.input, 'overall_design', 'A shorter statement of the design.'));
  assert.equal(JSON.stringify(world.generation), before);
});