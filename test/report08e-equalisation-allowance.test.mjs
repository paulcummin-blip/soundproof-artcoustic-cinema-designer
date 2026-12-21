/**
 * test/report08e-equalisation-allowance.test.mjs
 * ----------------------------------------------
 * REPORT-08E. Two separate requirements, proved separately.
 *
 * 1. PERMANENT CLAIM PROTECTION. Every writing request carries one universal
 *    factual protection: the difference between a published output target and the
 *    predicted post-equalisation capability is never described as unused playback
 *    headroom, spare capacity or a numerical equalisation allowance. It forbids a
 *    reading; it never asks a writer to discuss subwoofers or equalisation.
 *
 * 2. CONDITIONAL COMMERCIAL KNOWLEDGE. The positive explanation stays conditional.
 *    ADI Knowledge record K-A07-05 and lesson ADI-LANG-030 are offered only where
 *    the Parameter 14 assessment published both the selected target and the
 *    post-equalisation capability, which is the one condition the principle
 *    describes. A design that merely owns a subwoofer receives neither.
 *
 * Everything here runs through the real writer input builders and the real prompt
 * builder. No provider is called, no project is read and nothing is written.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ADI_SELECTION_FIXTURES,
  proposalInputFor,
  designIntentInputFor,
} from './fixtures/adiSelectionFixtures.mjs';
import {
  buildAdiLanguageBlock,
  ADI_LANGUAGE_PERMANENT_PRINCIPLES,
  ADI_LANGUAGE_PERMANENT_LESSON_IDS,
} from '../base44/shared/adiLanguage/index.js';
import { ADI_KNOWLEDGE_RECORDS } from '../base44/shared/adiLanguage/adiKnowledge.js';
import { ADI_LANGUAGE_LESSONS } from '../base44/shared/adiLanguage/adiLanguageLessons.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';

const fixture = (id) => ADI_SELECTION_FIXTURES.find((entry) => entry.id === id);

/** The sentence only the positive equalisation explanation states. */
const EXPLANATION = 'allowance for the equalisation this room needs';

const record = (id) => ADI_KNOWLEDGE_RECORDS.find((entry) => entry.id === id);
const lesson = (id) => ADI_LANGUAGE_LESSONS.find((entry) => entry.id === id);

/** The writer input and the assembled prompt for one fixture, per writer. */
const writers = (id) => [
  ['proposal', proposalInputFor(fixture(id))],
  ['design intent', designIntentInputFor(fixture(id))],
];

test('the permanent protection is carried by every writing request', () => {
  const protection = ADI_LANGUAGE_PERMANENT_PRINCIPLES
    .split('\n')
    .find((line) => line.includes('unused playback headroom'));
  assert.ok(protection, 'the block states the protection');

  // A prohibition, not a subject instruction: it names the reading it forbids and
  // asks no writer to raise subwoofers, equalisation or output at all.
  assert.match(protection, /^- Never describe/);
  assert.doesNotMatch(protection, /subwoofer|equalisation allowance the customer|explain the equalisation/i);
  assert.match(protection, /numerical equalisation allowance/);

  for (const entry of ADI_SELECTION_FIXTURES) {
    for (const [writer, input] of writers(entry.id)) {
      const prompt = buildWriterPrompt({ input });
      assert.ok(prompt.includes(ADI_LANGUAGE_PERMANENT_PRINCIPLES), `${entry.id} ${writer} carries the block`);
      assert.ok(prompt.includes(protection), `${entry.id} ${writer} carries the protection`);
    }
  }
});

test('an evidence-rich bass design receives the positive explanation', () => {
  for (const [writer, input] of writers('F')) {
    const { selection, block } = buildAdiLanguageBlock({ input });
    assert.equal(input.evidence_pack.options[0].facts.parameters
      .find((row) => row.parameter_id === 14).selected_target_db, 105, `${writer} states the target`);
    assert.ok(selection.signals_used.includes('published_output_assessment'), `${writer} states the pair`);
    assert.ok(selection.knowledge_ids.includes('K-A07-05'), `${writer} selects K-A07-05`);

    const prompt = buildWriterPrompt({ input });
    assert.ok(prompt.includes(block));
    assert.ok(prompt.includes(EXPLANATION), `${writer} receives the explanation itself`);
  }
});

test('a design that owns a subwoofer but published no pair receives neither', () => {
  // H is a single subwoofer and G two: both publish a P14 level, neither states a
  // target and a capability together, so the condition the principle describes is
  // not met and no bass-specific commercial direction is added.
  for (const id of ['G', 'H']) {
    for (const [writer, input] of writers(id)) {
      const { selection } = buildAdiLanguageBlock({ input });
      assert.equal(selection.signals_used.includes('published_output_assessment'), false, `${id} ${writer} states no pair`);
      assert.equal(selection.knowledge_ids.includes('K-A07-05'), false, `${id} ${writer} receives no record`);
      assert.equal(selection.lesson_ids.includes('ADI-LANG-030'), false, `${id} ${writer} receives no lesson`);
      assert.equal(buildWriterPrompt({ input }).includes(EXPLANATION), false, `${id} ${writer} prompt is unchanged`);
    }
  }
});

test('ADI-LANG-030 stays a conditional lesson and is never made permanent', () => {
  assert.equal(ADI_LANGUAGE_PERMANENT_LESSON_IDS.includes('ADI-LANG-030'), false);
  assert.notEqual(lesson('ADI-LANG-030').permanent, true);
  assert.deepEqual(lesson('ADI-LANG-030').signals, ['published_output_assessment']);
  assert.deepEqual(record('K-A07-05').signals, ['published_output_assessment']);
});

test('the explanation never offers headroom as something the customer holds', () => {
  const text = record('K-A07-05').text;
  assert.ok(text.includes('meets its selected output target at the reference position'));
  assert.ok(text.includes('already spent in the published capability'));
  assert.match(text, /is not spare headroom/);
  // No positive headroom claim, no figure, and no extension-frequency claim.
  assert.doesNotMatch(text, /(?:gives|provides|offers|leaves|has)\s+(?:useful\s+|plenty of\s+)?(?:spare\s+)?headroom/i);
  assert.doesNotMatch(text, /\d+(?:\.\d+)?\s*dB/i);
  assert.doesNotMatch(text, /available at the extension/i);
});

test('section and project isolation are unchanged', () => {
  // A request scoped to a section the record does not serve receives no knowledge
  // and no explanation, even on the cinema that states the published pair.
  const scoped = buildAdiLanguageBlock({
    input: proposalInputFor(fixture('F')),
    sections: ['presented_options'],
  });
  assert.equal(scoped.selection.knowledge_ids.includes('K-A07-05'), false);
  assert.equal(scoped.block.includes(EXPLANATION), false);

  // Selection is deterministic and never mutates the writer input.
  const input = proposalInputFor(fixture('F'));
  const before = JSON.stringify(input);
  assert.equal(buildAdiLanguageBlock({ input }).block, buildAdiLanguageBlock({ input }).block);
  assert.equal(JSON.stringify(input), before);
});