/**
 * test/adi-lang01b-customer-brief-influence.test.mjs
 * --------------------------------------------------
 * ADI-LANGUAGE-01B, focused verification 1: DOES WHAT THE CUSTOMER SAID CHANGE
 * THE EDITORIAL GUIDANCE?
 *
 * One cinema. One room, one product schedule, one set of published engineering
 * results, one set of requested writing sections. Only the recorded customer
 * priority changes, and the guidance the writers receive is measured each time.
 *
 * The selector must respond to a genuinely different priority, and it must never
 * turn the customer's words into a fact: no product, figure, level or achievement
 * is invented, and the raw customer wording never reaches the prompt.
 *
 * Fixtures only: no proposal is generated, no provider is called, nothing is
 * written.
 *
 * Run: node --test test/adi-lang01b-customer-brief-influence.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { buildAdiLanguageBlock } from '../base44/shared/adiLanguage/index.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildDesignIntentWriterInput } from '../base44/shared/reportDesignIntent/buildDesignIntentWriterInput.js';
import {
  CUSTOMER_PRIORITIES,
  RELEVANCE_BASE_PACK,
  briefContext,
} from './fixtures/adiRelevanceFixtures.mjs';

/** The proposal selection for one recorded customer priority. */
function proposalSelection(key) {
  const entry = CUSTOMER_PRIORITIES.find((item) => item.key === key);
  const input = buildWriterInput({
    pack: RELEVANCE_BASE_PACK,
    designContext: briefContext(entry.brief),
  });
  return { ...buildAdiLanguageBlock({ input }), input };
}

/** The Design Intent selection for one recorded customer priority. */
function designIntentSelection(key) {
  const entry = CUSTOMER_PRIORITIES.find((item) => item.key === key);
  const input = buildDesignIntentWriterInput({
    pack: RELEVANCE_BASE_PACK,
    designContext: briefContext(entry.brief),
  });
  return { ...buildAdiLanguageBlock({ input }), input };
}

const EVERY = CUSTOMER_PRIORITIES.map((entry) => entry.key);

describe('ADI-LANGUAGE-01B: customer brief influence', () => {
  it('changes nothing but the recorded priority', () => {
    const packs = new Set(EVERY.map((key) => JSON.stringify(proposalSelection(key).input.evidence_pack)));
    assert.equal(packs.size, 1, 'every case carries the same frozen evidence pack');

    const sections = new Set(EVERY.map((key) => JSON.stringify(
      proposalSelection(key).input.section_requirements.map((entry) => entry.section),
    )));
    assert.equal(sections.size, 1, 'every case requests the same writing sections');
  });

  it('produces four different selections from four different priorities', () => {
    const signatures = new Set(EVERY.map((key) => {
      const { selection } = proposalSelection(key);
      return [...selection.subject_ids, '/', ...selection.lesson_ids].join(',');
    }));
    assert.equal(signatures.size, CUSTOMER_PRIORITIES.length);
  });

  it('answers a recorded dialogue priority with the dialogue lesson', () => {
    const dialogue = proposalSelection('dialogue');
    const none = proposalSelection('none');
    assert.equal(dialogue.relevance.signals.dialogue_priority, true);
    assert.ok(dialogue.selection.lesson_ids.includes('ADI-LANG-024'));
    assert.ok(!none.selection.lesson_ids.includes('ADI-LANG-024'));

    // Subject 09, dialogue and the front soundstage, is promoted to the front of
    // the block rather than left at the end of it.
    assert.ok(dialogue.selection.subject_ids.indexOf('09') < none.selection.subject_ids.indexOf('09'));
  });

  it('answers a recorded integration priority with the architectural subject', () => {
    const discreet = proposalSelection('discreet');
    const none = proposalSelection('none');
    assert.equal(discreet.relevance.signals.architectural_priority, true);
    assert.ok(discreet.selection.subject_ids.includes('13'));
    assert.ok(!none.selection.subject_ids.includes('13'));
  });

  it('answers a recorded impact priority with the bass guidance', () => {
    const impact = proposalSelection('impact');
    const none = proposalSelection('none');
    assert.equal(impact.relevance.signals.bass_priority, true);
    assert.ok(impact.selection.lesson_ids.includes('ADI-LANG-002'));
    assert.ok(!none.selection.lesson_ids.includes('ADI-LANG-002'));
  });

  it('records no priority at all where none was recorded', () => {
    const none = proposalSelection('none');
    for (const signal of ['dialogue_priority', 'architectural_priority', 'bass_priority']) {
      assert.equal(none.relevance.signals[signal], undefined, `${signal} is not invented`);
    }
    assert.ok(none.selection.lesson_ids.length > 0, 'a design with no brief still receives guidance');
  });

  it('reaches the Design Intent writer as well as the proposal writer', () => {
    const dialogue = designIntentSelection('dialogue');
    const none = designIntentSelection('none');
    assert.equal(dialogue.selection.document, 'report_design_intent');
    assert.ok(dialogue.selection.lesson_ids.includes('ADI-LANG-024'));
    assert.ok(!none.selection.lesson_ids.includes('ADI-LANG-024'));
  });

  it('never turns the customer wording into a fact, a figure or a product', () => {
    for (const key of EVERY) {
      const { block } = proposalSelection(key);
      assert.ok(!block.includes('particularly important'), `${key} carries no customer sentence`);
      assert.ok(!block.includes('claim_id'), `${key} carries no claim identity`);
      assert.equal(/\bL[1-4]\b/.test(block), false, `${key} carries no published level`);
      assert.ok(!block.includes('EVOLVE'), `${key} carries no product from the schedule`);
      assert.ok(!block.includes('SUB3-12'), `${key} carries no subwoofer model`);
    }
  });
});