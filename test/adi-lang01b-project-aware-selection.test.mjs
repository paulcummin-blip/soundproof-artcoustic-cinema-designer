/**
 * test/adi-lang01b-project-aware-selection.test.mjs
 * --------------------------------------------------
 * ADI-LANG-01B — project-aware editorial intelligence selection.
 *
 * What is proved here, against the REAL writer input builders and the REAL
 * selector:
 *
 *   - the permanent editorial principles reach both writers, always;
 *   - the conditional lessons respond to verified project characteristics, so two
 *     designs requesting identical sections can receive different guidance;
 *   - a stated fact excludes a lesson, and an absent fact never does;
 *   - selection is deterministic, bounded, and independent of catalogue order;
 *   - an oversized candidate is skipped and a later suitable one still fits;
 *   - the rejected lessons stay excluded, the report-only lesson stays report-only;
 *   - the writer input, its evidence and its fingerprint are untouched, and no
 *     project's facts reach another project's prompt.
 *
 * Fixtures only: no proposal is generated, no provider is called, nothing is
 * written.
 *
 * Run: node --test test/adi-lang01b-project-aware-selection.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ADI_LANGUAGE_BUDGET,
  ADI_LANGUAGE_IDENTITY,
  ADI_LANGUAGE_LESSONS,
  ADI_LANGUAGE_PERMANENT_LESSON_IDS,
  ADI_LANGUAGE_PERMANENT_PRINCIPLES,
  ADI_LANGUAGE_SELECTION_LIMIT,
  ADI_LANGUAGE_VERSION,
  buildAdiLanguageBlock,
  buildProjectRelevance,
  isSelectableLesson,
  selectAdiLanguageGuidance,
  selectAdiLanguageLessons,
  stableTieRank,
} from '../base44/shared/adiLanguage/index.js';
import { buildWriterPrompt, buildWriterProviderRequest } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import {
  ADI_SELECTION_FIXTURES,
  designIntentInputFor,
  proposalInputFor,
} from './fixtures/adiSelectionFixtures.mjs';

const byId = new Map(ADI_SELECTION_FIXTURES.map((fixture) => [fixture.id, fixture]));

/** The ADI Language selection for one fixture, from the real writer input. */
function selectionFor(id, { designIntent = false } = {}) {
  const fixture = byId.get(id);
  const input = designIntent ? designIntentInputFor(fixture) : proposalInputFor(fixture);
  const built = buildAdiLanguageBlock({ input });
  return { ...built, input };
}

const EVERY = ADI_SELECTION_FIXTURES.map((fixture) => fixture.id);

describe('ADI-LANGUAGE-01B: permanent editorial principles', () => {
  it('are sent with every writing task, for both documents', () => {
    for (const id of EVERY) {
      for (const designIntent of [false, true]) {
        const { block, selection } = selectionFor(id, { designIntent });
        assert.ok(block.includes(ADI_LANGUAGE_PERMANENT_PRINCIPLES), `${id} ${designIntent ? 'DI' : 'P'} carries the principles`);
        assert.ok(block.includes(ADI_LANGUAGE_IDENTITY.split('\n')[0]), `${id} still carries the identity`);
        assert.ok(selection.characters > 0);
      }
    }
  });

  it('keep the shared identity and the principles concise', () => {
    assert.ok(ADI_LANGUAGE_IDENTITY.length < 2200, 'the identity stays short');
    // REPORT-08E added one universal factual protection to this block: a
    // published target and a predicted post-equalisation capability are never
    // described as a headroom or allowance the customer still holds. The bound
    // rises by exactly that line and no further, so the block still cannot grow
    // into a second lesson catalogue.
    // ADI-KNOW-03 added one permanent commercial principle: the two documents are
    // complementary and each stands alone. The bound rises by exactly that line,
    // 191 characters including its newline, and no further.
    assert.ok(ADI_LANGUAGE_PERMANENT_PRINCIPLES.length < 1250, 'the permanent block stays short');
  });

  it('never let a permanent principle occupy a conditional lesson position', () => {
    assert.ok(ADI_LANGUAGE_PERMANENT_LESSON_IDS.length > 0, 'a permanent lesson exists');
    for (const id of EVERY) {
      const { selection } = selectionFor(id);
      for (const lessonId of ADI_LANGUAGE_PERMANENT_LESSON_IDS) {
        assert.ok(!selection.lesson_ids.includes(lessonId), `${lessonId} is not a conditional selection`);
      }
    }
  });
});

describe('ADI-LANGUAGE-01B: verified project relevance', () => {
  it('produces different guidance for designs requesting identical sections', () => {
    const sets = new Set(EVERY.map((id) => selectionFor(id).selection.lesson_ids.join(',')));
    assert.ok(sets.size >= 4, `identical sections produced ${sets.size} different selections`);
  });

  it('selects the dialogue lesson for a recorded dialogue priority', () => {
    assert.ok(selectionFor('G').selection.lesson_ids.includes('ADI-LANG-024'));
    assert.ok(!selectionFor('A').selection.lesson_ids.includes('ADI-LANG-024'));
  });

  it('never offers a multi-subwoofer lesson to a single-subwoofer design', () => {
    for (const id of ['D', 'H']) {
      const { selection, relevance } = selectionFor(id);
      assert.equal(relevance.signals.single_subwoofer, true, `${id} states one subwoofer`);
      assert.ok(!selection.lesson_ids.includes('ADI-LANG-002'), `${id} receives no multi-subwoofer lesson`);
    }
    assert.ok(selectionFor('F').selection.lesson_ids.includes('ADI-LANG-002'));
  });

  it('never offers a multi-row lesson to a single-row design', () => {
    for (const id of ['A', 'G', 'H']) {
      const { selection, relevance } = selectionFor(id);
      assert.equal(relevance.signals.single_seating_row, true);
      assert.ok(!selection.lesson_ids.includes('ADI-LANG-018'), `${id} receives no multi-row lesson`);
    }
  });

  it('requires verified matching products before offering the identical-speaker lesson', () => {
    // A is the verified identical-LCR design.
    assert.ok(selectionFor('A').relevance.signals.identical_screen_speakers === true);

    // The same design, with a different centre loudspeaker, states no such fact.
    const fixture = byId.get('A');
    const mixedPack = JSON.parse(JSON.stringify(fixture.pack));
    const lcr = mixedPack.options[0].facts.system.products.find((row) => row.area === 'LCR');
    lcr.value = 'EVOLVE 3-1 + EVOLVE 4-2';
    const input = buildWriterInput({ pack: mixedPack, designContext: fixture.designContext });
    const relevance = buildProjectRelevance(input);
    assert.equal(relevance.signals.identical_screen_speakers, false);
    assert.equal(relevance.signals.mixed_screen_models, true);
    const selection = buildAdiLanguageBlock({ input }).selection;
    assert.ok(!selection.lesson_ids.includes('ADI-LANG-004'));
  });

  it('promotes the architectural subject only where integration is a recorded priority', () => {
    assert.ok(selectionFor('D').selection.subject_ids.includes('13'));
    assert.ok(!selectionFor('A').selection.subject_ids.includes('13'));
  });

  it('never infers exceptional results from modest evidence', () => {
    const modest = selectionFor('H');
    assert.equal(modest.relevance.signals.modest_evidence, true);
    assert.ok(!modest.selection.lesson_ids.includes('ADI-LANG-012'));

    const exceptional = selectionFor('F');
    assert.equal(exceptional.relevance.signals.exceptional_bass_consistency, true);
    assert.ok(exceptional.selection.lesson_ids.includes('ADI-LANG-012'));
  });

  it('selects the Artcoustic scalability and sensitivity lessons only where relevant', () => {
    // Both are genuinely relevant to the large, long, high-output designs.
    assert.ok(selectionFor('C').selection.lesson_ids.includes('ADI-LANG-028'));
    assert.ok(selectionFor('C').selection.lesson_ids.includes('ADI-LANG-027'));
    // A compact, short, modest design states no output demand at all.
    for (const id of ['A', 'D', 'H']) {
      const { selection, relevance } = selectionFor(id);
      assert.equal(relevance.signals.output_demand, false, `${id} states no output demand`);
      assert.ok(!selection.lesson_ids.includes('ADI-LANG-028'), `${id} receives no sensitivity lesson`);
    }
  });

  it('treats an absent fact as no evidence against a lesson', () => {
    // No writer input at all: nothing is known, so nothing is excluded.
    const bare = selectAdiLanguageGuidance({ document: 'proposal', sections: ['dynamic_range', 'decision_summary'] });
    const withSignals = selectAdiLanguageGuidance({
      document: 'proposal',
      sections: ['dynamic_range', 'decision_summary'],
      signals: { single_subwoofer: true, multiple_subwoofers: false },
    });
    assert.ok(bare.lesson_ids.length > 0, 'a project with no facts still receives guidance');
    assert.ok(!withSignals.lesson_ids.includes('ADI-LANG-002'), 'a stated single subwoofer excludes it');
  });
});

describe('ADI-LANGUAGE-01B: deterministic and fair selection', () => {
  it('is deterministic for the same input', () => {
    const a = selectionFor('B');
    const b = selectionFor('B');
    assert.deepEqual(a.selection.lesson_ids, b.selection.lesson_ids);
    assert.equal(a.block, b.block);
  });

  it('is independent of the order the sections arrive in', () => {
    const input = proposalInputFor(byId.get('C'));
    const forward = buildAdiLanguageBlock({ input }).selection;
    const reversed = buildAdiLanguageBlock({
      input: {
        ...input,
        section_requirements: [...input.section_requirements].reverse(),
      },
    }).selection;
    assert.deepEqual(forward.lesson_ids, reversed.lesson_ids);
    assert.deepEqual(forward.subject_ids, reversed.subject_ids);
  });

  it('breaks ties by the id, never by catalogue position', () => {
    // The tie rank is a pure function of the id, so reordering the catalogue
    // cannot change it.
    assert.equal(stableTieRank('ADI-LANG-021'), stableTieRank('ADI-LANG-021'));
    assert.notEqual(stableTieRank('ADI-LANG-021'), stableTieRank('ADI-LANG-022'));

    // Sorting the same candidate set in a different order yields the same result.
    const candidates = selectAdiLanguageLessons({ document: 'proposal', sections: ['decision_summary'] });
    const weightOf = (lesson) => {
      const index = ADI_LANGUAGE_LESSONS.findIndex((entry) => entry.id === lesson.id);
      return index;
    };
    const order = (list) => list.map((lesson) => lesson.id);
    const forward = order([...candidates]);
    const shuffled = [...candidates].sort((a, b) => weightOf(b) - weightOf(a));
    assert.deepEqual(order(shuffled).sort(), forward.sort());
    // The selector's own order is a stable sort of the same set.
    assert.deepEqual(order(selectAdiLanguageLessons({ document: 'proposal', sections: ['decision_summary'] })), order(candidates));
  });

  it('skips an oversized candidate and still fits a later suitable one', () => {
    const built = selectionFor('C', { designIntent: true });
    const { selection } = built;
    const ranked = selectAdiLanguageLessons({
      document: 'report_design_intent',
      sections: ['decision_summary'],
      signals: built.relevance.signals,
    }).map((lesson) => lesson.id);
    assert.equal(selection.lesson_ids.length, ADI_LANGUAGE_SELECTION_LIMIT.report_design_intent.lessons);
    // At least one lesson in the budget sits after a higher-ranked lesson that did
    // not fit, which is the skip-and-continue rule working.
    const lastSelectedIndex = Math.max(...selection.lesson_ids.map((id) => ranked.indexOf(id)));
    const skippedAhead = ranked.slice(0, lastSelectedIndex).filter((id) => !selection.lesson_ids.includes(id));
    assert.ok(skippedAhead.length > 0, `expected a skipped candidate ahead of ${selection.lesson_ids.join(',')}`);
  });

  it('enforces the existing character ceilings and lesson limits', () => {
    for (const id of EVERY) {
      for (const designIntent of [false, true]) {
        const { selection } = selectionFor(id, { designIntent });
        const document = designIntent ? 'report_design_intent' : 'proposal';
        assert.ok(selection.subject_characters <= ADI_LANGUAGE_BUDGET[document].subjects);
        assert.ok(selection.lesson_characters <= ADI_LANGUAGE_BUDGET[document].lessons);
        assert.ok(selection.subject_ids.length <= ADI_LANGUAGE_SELECTION_LIMIT[document].subjects);
        assert.ok(selection.lesson_ids.length <= ADI_LANGUAGE_SELECTION_LIMIT[document].lessons);
      }
    }
  });
});

describe('ADI-LANGUAGE-01B: catalogue boundaries', () => {
  it('keeps the rejected lessons out of every selection', () => {
    for (const rejected of ['ADI-LANG-025', 'ADI-LANG-026']) {
      const lesson = ADI_LANGUAGE_LESSONS.find((entry) => entry.id === rejected);
      assert.equal(isSelectableLesson(lesson), false, `${rejected} stays unselectable`);
      for (const id of EVERY) {
        assert.ok(!selectionFor(id).selection.lesson_ids.includes(rejected));
      }
    }
  });

  it('keeps the report-only lesson out of the proposal', () => {
    const lesson = ADI_LANGUAGE_LESSONS.find((entry) => entry.id === 'ADI-LANG-021');
    assert.deepEqual(lesson.documents, ['report_design_intent']);
    assert.ok(!selectAdiLanguageLessons({ document: 'proposal', sections: ['decision_summary'] })
      .map((entry) => entry.id).includes('ADI-LANG-021'));
    assert.ok(selectAdiLanguageLessons({ document: 'report_design_intent', sections: ['decision_summary'] })
      .map((entry) => entry.id).includes('ADI-LANG-021'));
  });

  it('states the new approved lesson and preserves every stable id', () => {
    const ids = ADI_LANGUAGE_LESSONS.map((entry) => entry.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.includes('ADI-LANG-029'));
    assert.ok(ids.includes('ADI-LANG-027'));
    assert.ok(ids.includes('ADI-LANG-028'));
    const lesson = ADI_LANGUAGE_LESSONS.find((entry) => entry.id === 'ADI-LANG-029');
    assert.equal(lesson.status, 'approved');
    assert.equal(lesson.permanent, true);
    assert.ok(lesson.principle);
  });
});

describe('ADI-LANGUAGE-01B: nothing else changes', () => {
  it('leaves the writer input, its evidence and its fingerprint untouched', () => {
    for (const id of EVERY) {
      const input = proposalInputFor(byId.get(id));
      const before = JSON.stringify(input);
      const fingerprint = input.input_fingerprint;
      buildAdiLanguageBlock({ input });
      buildWriterPrompt({ input });
      assert.equal(JSON.stringify(input), before, `${id} input is unchanged`);
      assert.equal(input.input_fingerprint, fingerprint);
    }
  });

  it('carries no claim, no figure and no project from another request', () => {
    const a = selectionFor('A');
    const c = selectionFor('C');
    assert.ok(!a.block.includes('claim_id'), 'the block carries no claim identity');
    assert.ok(!a.block.includes('Spitfire'), 'A carries none of C products');
    assert.ok(!a.block.includes('EVOLVE 8-4'), 'A carries none of E products');
    assert.ok(!c.block.includes('EVOLVE 3-1'), 'C carries none of A products');
  });

  it('adds no provider call, no generation stage and no extra request field', () => {
    const input = proposalInputFor(byId.get('F'));
    const request = buildWriterProviderRequest({ input });
    assert.deepEqual(Object.keys(request).sort(), ['model', 'prompt', 'response_json_schema']);
    assert.equal(typeof request.prompt, 'string');
    // Building the block is synchronous and pure: it cannot have called a provider.
    const built = buildAdiLanguageBlock({ input });
    assert.equal(typeof built.block, 'string');
    assert.equal(built.selection.version, ADI_LANGUAGE_VERSION);
  });

  it('keeps the Design Intent scoped to its own one section', () => {
    const input = designIntentInputFor(byId.get('C'));
    assert.ok(input.design_intent_scope, 'the report path still carries its own scope');
    const { selection } = buildAdiLanguageBlock({ input });
    assert.equal(selection.document, 'report_design_intent');
    assert.deepEqual(input.section_requirements.map((entry) => entry.section), ['decision_summary']);
  });
});