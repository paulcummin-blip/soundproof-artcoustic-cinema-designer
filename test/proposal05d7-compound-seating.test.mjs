//
// PROPOSAL-05D.7 — compound seating quantity validation.
//
// "Four of the seven seats in the back row" states two facts: the total and the
// seats of the row. Each is judged on its own against the verified design. Every
// record here is fictional. Nothing is written and no live record is read.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { EDIT_VALIDATION_MODE } from '../base44/shared/proposalEdit/editorialEditValidation.js';
import { EDIT_VALIDATION_STATUS } from '../base44/shared/proposalEdit/editStatuses.js';
import { editorialQuantityViolations } from '../base44/shared/proposalEdit/editorialQuantityValidation.js';
import { validateEditedCopy } from '../base44/shared/proposalEdit/proposalEditCopy.js';
import { createEditHistory } from '../base44/shared/proposalEdit/proposalEditRepository.js';
import { createGenerationHistory } from '../base44/shared/proposalGeneration/proposalGenerationRepository.js';
import { sectionsOf, EDIT_BY, EDIT_AT_FIRST } from './fixtures/proposalEditFixtures.mjs';
import { attempt, evidenceFor } from './fixtures/proposalGenerationFixtures.mjs';
import { twoOptions } from './fixtures/proposalEvidenceFixtures.mjs';

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen'];
const word = (n) => WORDS[n];

/** A fictional design whose seating is the given rows of seats; one front and two rear subwoofers. */
function pack(rows, subwoofers = 'SUB3-12 × 1 (front wall), SUB3-12 × 2 (rear wall)') {
  const perSeat = rows.flatMap((count, index) => Array.from({ length: count }, () => ({ row: index + 1 })));
  return {
    options: [{
      version_id: 'v1',
      version_name: 'Fictional Cinema',
      facts: {
        system: { products: [{ key: 'subwoofers', area: 'Subwoofers', value: subwoofers }] },
        seating: { seat_count: perSeat.length, row_count: rows.length, per_seat: perSeat },
      },
    }],
  };
}

const check = (rows, text) => editorialQuantityViolations({ pack: pack(rows), sections: [{ section: 'overall_design', text }] });
const accepted = (rows, texts) => { for (const text of texts) assert.deepEqual(check(rows, text), [], text); };
const refused = (rows, texts) => { for (const text of texts) assert.ok(check(rows, text).length >= 1, `${text} should be refused`); };

const SEVEN = [3, 4];

test('1. accurate compound seating (seven seats, three in front, four behind) is accepted', () => {
  accepted(SEVEN, [
    'With four of the seven seats in the back row.',
    'With 4 of the 7 seats in the back row.',
    'With four of the 7 seats in the back row.',
    'Four of the seven seats are in the back row.',
    'Three of the seven seats are in the front row.',
    'Seven seats, four of which are in the rear row.',
    'Of the seven seats, four are in the back row.',
    'The rear row accommodates four of the seven seats.',
    'Four of the seven seats are in row two.',
    'The seven-seat cinema has two rows.',
    'The seating is arranged across two rows.',
    'All seating quantities are omitted from this paragraph.',
  ]);
});

test('2. an incorrect total, an incorrect row, or both, is refused', () => {
  refused(SEVEN, [
    'With four of the eight seats in the back row.',
    'With 4 of the 8 seats in the back row.',
    'With five of the seven seats in the back row.',
    'With five of the eight seats in the back row.',
    'Three of the eight seats are in the front row.',
    'Four of the seven seats are in the front row.',
    'Eight seats, four of which are in the rear row.',
    'Of the seven seats, five are in the rear row.',
    'The eight-seat cinema has two rows.',
    'The seven seats are arranged across three rows.',
    'The rear row accommodates five of the seven seats.',
    'Four of the eight seats are in row two.',
  ]);
});

test('3. the total and the row are judged independently, and the plain explanation names the wrong fact', () => {
  const totalOnly = check(SEVEN, 'With four of the eight seats in the back row.');
  assert.equal(totalOnly.length, 1);
  assert.match(totalOnly[0].explanation, /“eight seats” does not match the verified design, which specifies seven seats, not eight\. Correct the quantity or remove it\./);

  const rowOnly = check(SEVEN, 'With five of the seven seats in the back row.');
  assert.equal(rowOnly.length, 1);
  assert.match(rowOnly[0].explanation, /“five seats in the back row” does not match the verified design, which specifies four seats in the back row, not five\./);

  const both = check(SEVEN, 'With five of the eight seats in the back row.');
  assert.equal(both.length, 2);
  assert.notEqual(both[0].explanation, both[1].explanation);
  for (const found of both) assert.ok(!/quantity_not_stated|CHANGED_PARAMETER/i.test(found.explanation));
});

test('4. genuine subsets and general seating wording remain permitted', () => {
  accepted(SEVEN, [
    'Two of the four seats in the back row have a recliner.',
    'Consistent sound from one seat to the next.',
    'A balanced experience across both rows.',
    'Every seat benefits from clear dialogue.',
    'The rear seating enjoys the same immersive presentation.',
    'The design provides a comfortable viewing experience.',
    'Four of the seven seats could be upgraded to recliners.',
  ]);
});

test('5. the correction is not hardcoded: a single-row design', () => {
  const single = [6];
  accepted(single, [
    'Four of the six seats are recliners.',
    'Six seats, five of which are leather.',
    'The six seats are arranged in a single row.',
  ]);
  refused(single, [
    'Four of the seven seats are in the back row.',
    'Seven seats, five of which are in the back row.',
    'Of the seven seats, six are in the back row.',
  ]);
});

test('6. the correction is not hardcoded: a three-row design', () => {
  const three = [2, 3, 4];
  accepted(three, [
    'With four of the nine seats in the back row.',
    'Of the nine seats, three are in the second row.',
    'Two of the nine seats are in the front row.',
    'Nine seats, four of which are in row three.',
    'The rear row accommodates four of the nine seats.',
  ]);
  refused(three, [
    'With four of the ten seats in the back row.',
    'With five of the nine seats in the back row.',
    'Three of the nine seats are in the front row.',
    'Nine seats, three of which are in row three.',
    'Of the eight seats, four are in the back row.',
  ]);
  // A different layout again: ten seats in rows of four and six.
  accepted([4, 6], ['With six of the 10 seats in the back row.']);
  refused([4, 6], ['With six of the 11 seats in the back row.', 'With four of the 10 seats in the back row.']);
});

test('7. no row-level evidence: the row is never inferred, the total is still judged', () => {
  const noRows = { options: [{ version_id: 'v1', version_name: 'Totals only', facts: { system: {}, seating: { seat_count: 7, row_count: 2, per_seat: [] } } }] };
  const run = (text) => editorialQuantityViolations({ pack: noRows, sections: [{ section: 'overall_design', text }] });
  assert.deepEqual(run('With five of the seven seats in the back row.'), []);
  assert.equal(run('With five of the eight seats in the back row.').length, 1);
});

test('8. earlier subwoofer protection is unchanged: three rear subwoofers where one is specified', () => {
  const oneRear = pack(SEVEN, 'SUB3-12 × 1 (rear wall)');
  const run = (text) => editorialQuantityViolations({ pack: oneRear, sections: [{ section: 'overall_design', text }] });
  assert.ok(run('Three rear subwoofers share the bass duties.').length >= 1);
  assert.deepEqual(run('One rear subwoofer anchors the low end.'), []);
});

/* ── The actual editing pathway: validation and the saved revision ─────────── */

function world(rows) {
  const seats = rows.flatMap((count, index) => Array.from({ length: count }, (_, i) => ({
    seatId: `r${index + 1}c${i + 1}`, label: `Row ${index + 1} seat ${i + 1}`, row: index + 1,
    distance_m: 3, horizontal_angle_deg: 0, vertical_angle_deg: 0, level: 'Level 4',
  })));
  const versions = twoOptions().map((version) => {
    version.snapshot.room.seating = { interpretation: `${seats.length} seats in ${rows.length} rows`, seat_count: seats.length, row_count: rows.length };
    version.snapshot.viewing.per_seat = seats;
    return version;
  });
  const { pack: frozen, input } = evidenceFor(versions);
  const generations = createGenerationHistory();
  const generation = generations.append(attempt({ pack: frozen }));
  const edits = createEditHistory({ generations: generations.records() });
  return { input, generation, edits };
}

/** Findings that a quantity does not match the verified design (other writing rules are not this suite's concern). */
const quantityFindings = (found) => (found || []).filter((entry) => /does not match the verified design/.test(entry?.explanation || ''));

const withSentence = (w, sentence) => sectionsOf(w.input).map((entry) => (
  entry.section === 'overall_design' ? { ...entry, text: `${entry.text} ${sentence}` } : entry));

test('9. manual editing and ADI suggestions refuse an inaccurate compound statement and accept an accurate one', () => {
  const w = world(SEVEN);
  const base = sectionsOf(w.input);
  for (const mode of [EDIT_VALIDATION_MODE.DEALER, EDIT_VALIDATION_MODE.FULL]) {
    const judge = (sentence) => validateEditedCopy({
      generation: w.generation, editedSections: withSentence(w, sentence), validation: { mode, baseSections: base },
    });
    for (const wrong of ['With four of the eight seats in the back row.', 'With five of the seven seats in the back row.', 'Seven seats, five of which are in the rear row.']) {
      const result = judge(wrong);
      assert.equal(result.valid, false, `${mode}: ${wrong}`);
      assert.ok(result.violations.some((entry) => /does not match the verified design/.test(entry.explanation || '')), `${mode}: ${wrong}`);
    }
    for (const right of ['With four of the seven seats in the back row.', 'Of the seven seats, three are in the front row.']) {
      assert.equal(quantityFindings(judge(right).violations).length, 0, `${mode}: ${right}`);
    }
  }
});

test('10. an inaccurate compound edit never becomes a valid saved revision', () => {
  const save = (sentence) => {
    const w = world(SEVEN);
    return w.edits.appendEdit({
      generationId: w.generation.generation_id,
      editedSections: withSentence(w, sentence),
      editedBy: EDIT_BY,
      editedAt: EDIT_AT_FIRST,
      judge: { mode: EDIT_VALIDATION_MODE.DEALER, baseSections: sectionsOf(w.input) },
    });
  };
  for (const wrong of ['With four of the eight seats in the back row.', 'With five of the seven seats in the back row.']) {
    assert.notEqual(save(wrong).validation_status, EDIT_VALIDATION_STATUS.VALID, wrong);
  }
  const right = save('With four of the seven seats in the back row.');
  assert.equal(quantityFindings(right.validation_errors).length, 0, JSON.stringify(right.validation_errors));
});

test('11. the same judgement holds in other layouts through the editing pathway', () => {
  for (const [rows, wrong, right] of [
    [[6], 'Seven seats, five of which are in the back row.', 'Six seats, five of which are leather.'],
    [[2, 3, 4], 'With four of the ten seats in the back row.', 'With four of the nine seats in the back row.'],
  ]) {
    const w = world(rows);
    const base = sectionsOf(w.input);
    const judge = (sentence) => validateEditedCopy({
      generation: w.generation, editedSections: withSentence(w, sentence),
      validation: { mode: EDIT_VALIDATION_MODE.DEALER, baseSections: base },
    });
    assert.equal(judge(wrong).valid, false, wrong);
    assert.equal(quantityFindings(judge(right).violations).length, 0, right);
  }
});