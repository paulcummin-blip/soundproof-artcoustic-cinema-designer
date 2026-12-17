//
// PROPOSAL-05D.5 — factual quantity validation of edited wording.
//
// A quantity is judged whether or not a product model is named, against the part of
// the verified design it is about (front or rear subwoofers, a channel group, the
// seats, a row). Correct quantities, ordinary qualitative wording, goals and
// hypotheticals, and omission remain permitted.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { WRITER_REJECTION } from '../base44/shared/proposalWriter/writerContractSchema.js';
import { EDIT_VALIDATION_MODE } from '../base44/shared/proposalEdit/editorialEditValidation.js';
import { editorialQuantityViolations } from '../base44/shared/proposalEdit/editorialQuantityValidation.js';
import { editorialProductViolations } from '../base44/shared/proposalEdit/editorialProductValidation.js';
import { validateEditedCopy } from '../base44/shared/proposalEdit/proposalEditCopy.js';
import { createEditHistory } from '../base44/shared/proposalEdit/proposalEditRepository.js';
import { createGenerationHistory } from '../base44/shared/proposalGeneration/proposalGenerationRepository.js';
import { validateCompleteDocument } from '../base44/shared/proposalEdit/completeDocumentValidation.js';
import { completeFixture } from './fixtures/completeDocumentFixtures.mjs';
import { sectionsOf } from './fixtures/proposalEditFixtures.mjs';
import { attempt, evidenceFor } from './fixtures/proposalGenerationFixtures.mjs';
import { twoOptions } from './fixtures/proposalEvidenceFixtures.mjs';

/** A design: 3 front, 4 surrounds, 6 overheads, 1 front + 2 rear subs, 8 seats in rows of 3 and 5. */
function pack() {
  const perSeat = [];
  for (let i = 0; i < 3; i += 1) perSeat.push({ row: 1 });
  for (let i = 0; i < 5; i += 1) perSeat.push({ row: 2 });
  return {
    options: [{
      version_id: 'v1',
      version_name: 'Family Cinema',
      facts: {
        system: {
          products: [
            { key: 'lcr', area: 'LCR', value: 'EVOLVE 4-2 × 3' },
            { key: 'surrounds', area: 'Surrounds / wides', value: 'EVOLVE 3-1 × 4' },
            { key: 'overheads', area: 'Overheads', value: 'Q8-2 × 6' },
            { key: 'subwoofers', area: 'Subwoofers', value: 'SUB3-12 × 1 (front wall), SUB3-12 × 2 (rear wall)' },
          ],
        },
        seating: { seat_count: 8, row_count: 2, per_seat: perSeat },
      },
    }],
  };
}

const violations = (text) => editorialQuantityViolations({ pack: pack(), sections: [{ section: 'overall_design', text }] });
const refused = (text) => assert.ok(violations(text).length >= 1, `${text} should be refused`);
const allowed = (text) => assert.deepEqual(violations(text), [], text);

test('1. an incorrect generic quantity is refused without any product model name', () => {
  refused('The front stage uses five loudspeakers across the screen wall.');
  refused('Six surround loudspeakers envelop the listening area.');
  refused('Four overhead speakers complete the Atmos layer.');
  const found = violations('Six surround loudspeakers envelop the listening area.')[0];
  assert.equal(found.code, WRITER_REJECTION.CHANGED_PARAMETER_VALUE);
  assert.match(found.explanation, /four/);
});

test('2. front and rear subwoofer quantities are judged against their own positions', () => {
  allowed('One subwoofer at the front and two at the rear anchor the low end.');
  allowed('The design has one front and two rear subwoofers.');
  allowed('Three subwoofers share the bass duties.');
  refused('Three rear subwoofers share the bass duties.');
  refused('Two front subwoofers and two rear subwoofers anchor the low end.');
  refused('Four subwoofers share the bass duties.');
  const rear = violations('Three rear subwoofers share the bass duties.')[0];
  assert.match(rear.explanation, /two rear subwoofers/);
});

test('3. incorrect total and individual seating-group quantities are refused', () => {
  refused('The room seats ten people in comfort.');
  refused('Eight seats are arranged in three rows.');
  refused('There are two rows of four seats.');
  refused('The front row has five seats.');
  refused('The back row has three seats.');
  assert.match(violations('The room has ten seats.')[0].explanation, /eight seats/);
});

test('4. correct quantities and ordinary qualitative wording remain permitted', () => {
  allowed('Eight seats are arranged in two rows.');
  allowed('The front row has three seats and the back row has five seats.');
  allowed('The front stage uses three loudspeakers, with four surround loudspeakers and six overhead speakers.');
  allowed('Every seat enjoys a clear view, with generous space between one seat and the next.');
  allowed('The surrounds wrap the room and the overheads place sound above the audience.');
  allowed('The bass is smooth and even across the listening area.');
});

test('5. goals, hypotheticals, upgrades, rejected options and approximations are not claims about the design', () => {
  allowed('The client asked for four rear subwoofers, but the design uses two.');
  allowed('Adding a further two subwoofers would increase headroom.');
  allowed('Eight surround loudspeakers could be added in a larger room.');
  allowed('The design uses two rear subwoofers rather than four.');
  allowed('Up to ten seats could be accommodated if the room were extended.');
  allowed('At least three loudspeakers span the front.');
});

test('6. removing an optional quantity or figure remains permitted', () => {
  const before = 'The front stage uses five loudspeakers.';
  assert.ok(violations(before).length >= 1);
  allowed('The front stage uses loudspeakers matched across the screen wall.');
  allowed('');
});

test('7. a design that does not state a quantity at that scope is never judged', () => {
  const bare = { options: [{ version_id: 'v1', version_name: 'Bare', facts: { system: {}, seating: {} } }] };
  const found = editorialQuantityViolations({ pack: bare, sections: [{ section: 'overall_design', text: 'Nine seats, five rear subwoofers and twelve surround loudspeakers.' }] });
  assert.deepEqual(found, []);
});

test('8. the product validator reports quantities too, and names the product once', () => {
  const run = (text) => editorialProductViolations({ pack: pack(), sections: [{ section: 'overall_design', text }] });
  assert.ok(run('Six surround loudspeakers envelop the room.').length >= 1);
  assert.deepEqual(run('Four surround loudspeakers envelop the room.'), []);
  const both = run('The front stage uses five EVOLVE 4-2 loudspeakers.');
  assert.equal(both.filter((entry) => entry.sentence === 'The front stage uses five EVOLVE 4-2 loudspeakers.').length, 1);
});

/* ── The same judgement in manual editing, ADI suggestions and issuance ────── */

function world() {
  const versions = twoOptions().map((version) => {
    const products = version.snapshot.system.products_selected;
    products.rows = [
      { key: 'lcr', area: 'LCR', value: 'EVOLVE 4-2 x 3' },
      { key: 'surrounds', area: 'Surrounds / wides', value: 'EVOLVE 3-1 x 4' },
      { key: 'overheads', area: 'Overheads', value: 'Q8-2 x 6' },
      { key: 'subwoofers', area: 'Subwoofers', value: 'SUB3-12 x 2' },
    ];
    return version;
  });
  const { pack: frozen, input } = evidenceFor(versions);
  const generations = createGenerationHistory();
  const generation = generations.append(attempt({ pack: frozen }));
  createEditHistory({ generations: generations.records() });
  return { frozen, input, generation };
}

function judge(w, sentence, mode) {
  const base = sectionsOf(w.input);
  return validateEditedCopy({
    generation: w.generation,
    editedSections: base.map((entry) => (entry.section === 'overall_design' ? { ...entry, text: `${entry.text} ${sentence}` } : entry)),
    validation: { mode, baseSections: base },
  });
}

test('9. manual editing and ADI suggestions refuse a wrong generic quantity and accept the right one', () => {
  const w = world();
  for (const mode of [EDIT_VALIDATION_MODE.DEALER, EDIT_VALIDATION_MODE.FULL]) {
    const wrong = judge(w, 'Seven surround loudspeakers envelop the room.', mode);
    assert.equal(wrong.valid, false, mode);
    assert.ok(wrong.violations.some((entry) => /does not match the verified design/.test(entry.explanation || '')), mode);
    assert.equal(judge(w, 'Four surround loudspeakers envelop the room.', mode).valid, true, mode);
    assert.equal(judge(w, 'The surrounds envelop the room with a seamless sound field.', mode).valid, true, mode);
  }
});

test('10. final issuance refuses a wrong generic quantity and issues the correct one', () => {
  const issue = (sentence) => {
    const fixture = completeFixture();
    const generated = structuredClone(fixture.generationRecords[0].gpt_output.sections);
    const edited = generated.map((entry) => (entry.section === 'overall_design' ? { ...entry, text: `${entry.text} ${sentence}` } : entry));
    fixture.editRecords.push({
      generation_id: 'fixture-generation', edit_id: 'dealer-edit', edit_number: 1,
      edited_at: '2026-10-11T13:00:00Z', validation_status: 'valid', edited_sections: edited,
    });
    return validateCompleteDocument(fixture);
  };
  // The complete-document fixture specifies three LCR loudspeakers.
  const wrong = issue('The front stage uses seven loudspeakers across the screen wall.');
  assert.ok(wrong.errors.some((error) => /does not match the verified design/.test(error.explanation || '')), JSON.stringify(wrong.errors));
  assert.equal(wrong.valid, false);
  const right = issue('The front stage uses three loudspeakers across the screen wall.');
  assert.equal(right.errors.filter((error) => typeof error.explanation === 'string').length, 0, JSON.stringify(right.errors));
});