//
// PROPOSAL-05D.1R.3 — factual product validation of edited wording.
//
// The verified Technical Report specifies three EVOLVE 4-2 loudspeakers for the
// front stage. A model written as a family name and a number ("EVOLVE 2-1") has no
// model-shaped token, so substituting it was never read as a product. Edited wording
// is now read for what it CLAIMS about the specified system: which product, in which
// role, in what quantity. Naming no product, or naming the specified one in any
// unambiguous format, is accepted; the dealer keeps full editorial freedom.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { WRITER_REJECTION } from '../base44/shared/proposalWriter/writerContractSchema.js';
import { EDIT_VALIDATION_STATUS } from '../base44/shared/proposalEdit/editStatuses.js';
import {
  EDIT_VALIDATION_MODE,
  explainEditConflicts,
  conflictSummary,
  documentProductViolations,
} from '../base44/shared/proposalEdit/editorialEditValidation.js';
import { editorialProductViolations } from '../base44/shared/proposalEdit/editorialProductValidation.js';
import { validateEditedCopy } from '../base44/shared/proposalEdit/proposalEditCopy.js';
import { createEditHistory } from '../base44/shared/proposalEdit/proposalEditRepository.js';
import { validateCompleteDocument } from '../base44/shared/proposalEdit/completeDocumentValidation.js';
import { createGenerationHistory } from '../base44/shared/proposalGeneration/proposalGenerationRepository.js';
import { EDIT_BY, EDIT_AT_FIRST, sectionsOf } from './fixtures/proposalEditFixtures.mjs';
import { attempt, evidenceFor } from './fixtures/proposalGenerationFixtures.mjs';
import { LEVELS_ONE, VALUES_ONE, option } from './fixtures/proposalEvidenceFixtures.mjs';
import { completeFixture } from './fixtures/completeDocumentFixtures.mjs';

/** A design whose front stage is three EVOLVE 4-2 and whose surrounds are four EVOLVE 3-1. */
function evolveVersions() {
  const version = option('a', { levels: LEVELS_ONE, values: VALUES_ONE, subwoofers: 'SUB3-12 x 2' });
  const products = version.snapshot.system.products_selected;
  products.lcr = ['EVOLVE 4-2 x 3'];
  products.surrounds = ['EVOLVE 3-1 x 4'];
  products.rows = [
    { key: 'lcr', area: 'LCR', value: 'EVOLVE 4-2 x 3' },
    { key: 'surrounds', area: 'Surrounds / wides', value: 'EVOLVE 3-1 x 4' },
    { key: 'overheads', area: 'Overheads', value: 'Q8-2 x 6' },
    { key: 'subwoofers', area: 'Subwoofers', value: 'SUB3-12 x 2' },
  ];
  version.snapshot.system.product_roles = [
    { role: 'lcr', role_description: 'LCR', model_label: 'EVOLVE 4-2' },
    { role: 'surrounds', role_description: 'Surrounds', model_label: 'EVOLVE 3-1' },
  ];
  return [version];
}

function evolveWorld() {
  const { pack, input } = evidenceFor(evolveVersions());
  const generations = createGenerationHistory();
  const generation = generations.append(attempt({ pack }));
  const edits = createEditHistory({ generations: generations.records() });
  return { pack, input, generation, edits };
}

const withSentence = (sections, id, sentence) =>
  sections.map((entry) => (entry.section === id ? { ...entry, text: `${entry.text} ${sentence}` } : entry));

function judge(world, sentence, mode = EDIT_VALIDATION_MODE.DEALER) {
  const base = sectionsOf(world.input);
  return validateEditedCopy({
    generation: world.generation,
    editedSections: withSentence(base, 'overall_design', sentence),
    validation: { mode, baseSections: base },
  });
}

const productFindings = (result) => result.violations.filter((entry) => typeof entry.explanation === 'string');

function accepted(world, sentence, mode) {
  const result = judge(world, sentence, mode);
  assert.equal(result.valid, true, `${sentence} → ${JSON.stringify(result.violations)}`);
}

function rejected(world, sentence, code, mode) {
  const result = judge(world, sentence, mode);
  assert.equal(result.valid, false, `${sentence} should be refused`);
  const found = productFindings(result);
  assert.ok(found.length >= 1, `${sentence} → ${JSON.stringify(result.violations)}`);
  assert.equal(found[0].code, code, JSON.stringify(found[0]));
  return found[0];
}

test('the fixture design is the one the report specifies: three EVOLVE 4-2 in front', () => {
  const world = evolveWorld();
  const row = world.pack.options[0].facts.system.products.find((entry) => entry.key === 'lcr');
  assert.equal(row.value, 'EVOLVE 4-2 x 3');
});

test('1. the correct EVOLVE 4-2 reference is accepted', () => {
  const world = evolveWorld();
  accepted(world, 'The front stage uses three EVOLVE 4-2 loudspeakers.');
  accepted(world, 'EVOLVE 4-2 × 3 carries the front stage.');
});

test('2. omitting the model name is accepted', () => {
  accepted(evolveWorld(), 'The front stage is built from three matched loudspeakers.');
});

test('3. an accurate reference to the front loudspeakers without the model is accepted', () => {
  accepted(evolveWorld(), 'The front loudspeakers span the screen, left, centre and right.');
});

test('4. equivalent, unambiguous product-name formats are accepted', () => {
  const world = evolveWorld();
  for (const name of ['Evolve 4-2', 'evolve 4-2', 'EVOLVE 4–2', 'Evolve 4 2', 'evolve-4-2', 'EVOLVE4-2', 'Artcoustic EVOLVE 4-2']) {
    accepted(world, `The front stage uses three ${name} loudspeakers.`);
  }
});

test('5. substituting EVOLVE 2-1 for EVOLVE 4-2 is a factual discrepancy, and names the specified product', () => {
  const world = evolveWorld();
  const found = rejected(world, 'The front stage uses three EVOLVE 2-1 loudspeakers.', WRITER_REJECTION.UNSELECTED_PRODUCT);
  assert.match(found.explanation, /EVOLVE 2-1/);
  assert.match(found.explanation, /specifies EVOLVE 4-2 for the front stage/);
  for (const name of ['Evolve 2-1', 'EVOLVE 2–1', 'evolve-2-1']) {
    rejected(world, `The front stage uses three ${name} loudspeakers.`, WRITER_REJECTION.UNSELECTED_PRODUCT);
  }
});

test('5b. the same substitution is refused when ADI proposes it (complete writing authority)', () => {
  const world = evolveWorld();
  rejected(world, 'The front stage uses three EVOLVE 2-1 loudspeakers.', WRITER_REJECTION.UNSELECTED_PRODUCT, EDIT_VALIDATION_MODE.FULL);
  accepted(world, 'The front stage uses three EVOLVE 4-2 loudspeakers.', EDIT_VALIDATION_MODE.FULL);
});

test('6. another genuine Artcoustic product the design does not specify is refused', () => {
  const world = evolveWorld();
  for (const name of ['EVOLVE 8-4', 'Q8-5', 'Spitfire Cloud', 'EVOLVE 6-3', 'ARCHITECT 4-2']) {
    rejected(world, `The front stage uses three ${name} loudspeakers.`, WRITER_REJECTION.UNSELECTED_PRODUCT);
  }
});

test('7. a product assigned to the wrong speaker role is refused', () => {
  const world = evolveWorld();
  const found = rejected(world, 'The surrounds use three EVOLVE 4-2 loudspeakers.', WRITER_REJECTION.EXTRA_PRODUCT);
  assert.match(found.explanation, /specified for the front stage, not the surrounds/);
  assert.match(found.explanation, /EVOLVE 3-1 for the surrounds/);
  rejected(world, 'The front stage uses four EVOLVE 3-1 loudspeakers.', WRITER_REJECTION.EXTRA_PRODUCT);
  accepted(world, 'The surrounds use four EVOLVE 3-1 loudspeakers.');
  accepted(world, 'Three EVOLVE 4-2 across the front and four EVOLVE 3-1 around the room.');
});

test('8. the verified product quantity cannot be changed', () => {
  const world = evolveWorld();
  const found = rejected(world, 'The front stage uses four EVOLVE 4-2 loudspeakers.', WRITER_REJECTION.CHANGED_PARAMETER_VALUE);
  assert.match(found.explanation, /specifies three EVOLVE 4-2 for the front stage, not four/);
  rejected(world, 'The front stage uses EVOLVE 4-2 × 5.', WRITER_REJECTION.CHANGED_PARAMETER_VALUE);
  rejected(world, 'The front stage uses two EVOLVE 4-2 loudspeakers.', WRITER_REJECTION.CHANGED_PARAMETER_VALUE);
  accepted(world, 'The front stage uses 3 × EVOLVE 4-2 loudspeakers.');
});

test('9. a product named only as the alternative the sentence rejects is not a claim about the design', () => {
  accepted(evolveWorld(), 'The front stage uses three EVOLVE 4-2 loudspeakers rather than EVOLVE 2-1.');
});

test('10. editorial freedom is intact: wording, tone and detail are the dealer’s to choose', () => {
  const world = evolveWorld();
  const base = sectionsOf(world.input);
  const edited = base.map((entry) => (entry.section === 'overall_design'
    ? { ...entry, text: 'Every seat hears the same cinema, with a front stage that spans the screen.' }
    : entry));
  const result = validateEditedCopy({
    generation: world.generation,
    editedSections: edited,
    validation: { mode: EDIT_VALIDATION_MODE.DEALER, baseSections: base },
  });
  assert.equal(result.valid, true, JSON.stringify(result.violations));
});

test('11. the saved edit record carries the verdict, in plain words naming the specified product', () => {
  const world = evolveWorld();
  const base = sectionsOf(world.input);
  const bad = world.edits.appendEdit({
    generationId: world.generation.generation_id,
    editedSections: withSentence(base, 'overall_design', 'The front stage uses three EVOLVE 2-1 loudspeakers.'),
    editedBy: EDIT_BY,
    editedAt: EDIT_AT_FIRST,
    judge: { mode: EDIT_VALIDATION_MODE.DEALER, baseSections: base },
  });
  assert.notEqual(bad.validation_status, EDIT_VALIDATION_STATUS.VALID);
  const conflicts = explainEditConflicts({ violations: bad.validation_errors, generation: world.generation });
  assert.match(conflictSummary(conflicts), /EVOLVE 4-2/);

  const good = world.edits.appendEdit({
    generationId: world.generation.generation_id,
    editedSections: withSentence(base, 'overall_design', 'The front stage uses three EVOLVE 4-2 loudspeakers.'),
    editedBy: EDIT_BY,
    editedAt: EDIT_AT_FIRST,
    judge: { mode: EDIT_VALIDATION_MODE.DEALER, baseSections: base },
  });
  assert.equal(good.validation_status, EDIT_VALIDATION_STATUS.VALID, JSON.stringify(good.validation_errors));
});

test('12. what the copy being edited already stated is not the edit’s fault', () => {
  const world = evolveWorld();
  const priorBad = withSentence(sectionsOf(world.input), 'overall_design', 'The front stage uses three EVOLVE 2-1 loudspeakers.');
  const result = validateEditedCopy({
    generation: world.generation,
    editedSections: withSentence(priorBad, 'spatial_resolution', 'Every seat is placed within the listening area.'),
    validation: { mode: EDIT_VALIDATION_MODE.DEALER, baseSections: priorBad },
  });
  assert.equal(productFindings(result).length, 0);
});

test('13. final issuance: the changed sections of the document are read against the frozen specification', () => {
  const world = evolveWorld();
  const generated = sectionsOf(world.input);
  const bad = withSentence(generated, 'overall_design', 'The front stage uses three EVOLVE 2-1 loudspeakers.');
  const good = withSentence(generated, 'overall_design', 'The front stage uses three EVOLVE 4-2 loudspeakers.');
  assert.equal(documentProductViolations({ pack: world.pack, copy: bad, generatedSections: generated }).length, 1);
  assert.equal(documentProductViolations({ pack: world.pack, copy: good, generatedSections: generated }).length, 0);
  assert.equal(documentProductViolations({ pack: world.pack, copy: generated, generatedSections: generated }).length, 0);
});

test('14. validateCompleteDocument refuses issue of a substituted product and issues the correct one', () => {
  const issue = (sentence) => {
    const fixture = completeFixture();
    const generated = fixture.generationRecords[0].gpt_output.sections;
    const edited = withSentence(structuredClone(generated), 'overall_design', sentence);
    fixture.editRecords.push({
      generation_id: 'fixture-generation', edit_id: 'dealer-edit', edit_number: 1,
      edited_at: '2026-10-11T13:00:00Z', validation_status: 'valid', edited_sections: edited,
    });
    return validateCompleteDocument(fixture);
  };
  // The complete-document fixture specifies Q8-5 x 3 for the LCR.
  const wrong = issue('The front stage uses three EVOLVE 2-1 loudspeakers.');
  assert.ok(wrong.errors.some((error) => typeof error.explanation === 'string' && /EVOLVE 2-1/.test(error.explanation)), JSON.stringify(wrong.errors));
  assert.equal(wrong.valid, false);
  assert.match(wrong.blocked_reason, /Q8-5/);
  const right = issue('The front stage uses three Q8-5 loudspeakers.');
  assert.equal(right.errors.filter((error) => typeof error.explanation === 'string').length, 0, JSON.stringify(right.errors));
});

test('15. the published wording a dealer authored is read too', () => {
  const world = evolveWorld();
  const found = editorialProductViolations({
    pack: world.pack,
    sections: [{ section: 'system_design_summary', text: 'Three EVOLVE 2-1 loudspeakers form the front stage.' }],
  });
  assert.equal(found.length, 1);
  assert.equal(found[0].section, 'system_design_summary');
});

test('16. a pack that states no recognisable product cannot be judged, so nothing is refused', () => {
  const found = editorialProductViolations({
    pack: { options: [{ version_id: 'a', facts: { system: { products: [{ key: 'lcr', area: 'LCR', value: 'Bespoke cabinets' }] } } }] },
    sections: [{ section: 'overall_design', text: 'Three EVOLVE 2-1 loudspeakers form the front stage.' }],
  });
  assert.deepEqual(found, []);
});