/**
 * test/adi-know-03-exceptional-coverage.test.mjs
 * ----------------------------------------------
 * ADI-KNOW-03. Exceptional engineering results must reach the commercial writers
 * where the evidence supports them, and must stay absent where it does not.
 *
 * THE DEFECT THIS CLOSES. Selection scored breadth (how many sections a lesson
 * lists) and incidence (how many characteristics it happens to match), and nothing
 * credited a lesson's own declared requirement. Guidance whose eligibility is the
 * strength classification of this project's own published evidence is narrow by
 * construction, so it ranked behind broader lessons in the same theme and the
 * exceptional result was interpreted by generic guidance alone. On the reference
 * four-subwoofer cinema it ranked fourth of twenty-three for the Client Proposal and
 * fourth of twenty-four for Design Intent, against a three-lesson ceiling.
 *
 * THE CORRECTION. Meeting the evidence classification now counts as one verified
 * characteristic, and only where the project states that result as one of its own
 * strongest. The guidance then steps ahead of broader guidance on the same subject,
 * so the position is paid for by redundancy rather than by a different question.
 *
 * WHAT IS PROVED HERE, through the REAL writer inputs and the REAL assembled prompt
 * for both documents:
 *   - the exceptional-results lesson reaches both writers for an exceptional design;
 *   - it stays out of a modest design and out of a design that is merely notable;
 *   - the ceilings, the lesson limit and the prompt shape are unchanged;
 *   - REPORT-08E's permanent protection, conditional ADI-LANG-030 and K-A07-05
 *     delivery are untouched.
 *
 * Fixtures only: no proposal is generated, no provider is called, nothing is written.
 *
 * Run: node --test test/adi-know-03-exceptional-coverage.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ADI_EVIDENCE_CLASSIFICATION_SIGNALS,
  ADI_LANGUAGE_BUDGET,
  ADI_LANGUAGE_LESSONS,
  ADI_LANGUAGE_PERMANENT_LESSON_IDS,
  ADI_LANGUAGE_PERMANENT_PRINCIPLES,
  ADI_LANGUAGE_SELECTION_LIMIT,
  buildAdiLanguageBlock,
  rankAdiLanguageLessons,
  selectAdiLanguageGuidance,
} from '../base44/shared/adiLanguage/index.js';
import { buildWriterPrompt, buildWriterProviderRequest } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import {
  ADI_SELECTION_FIXTURES,
  designIntentInputFor,
  proposalInputFor,
} from './fixtures/adiSelectionFixtures.mjs';
import { packWithLevels } from './fixtures/adiRelevanceFixtures.mjs';

const fixture = (id) => ADI_SELECTION_FIXTURES.find((entry) => entry.id === id);
const lesson = (id) => ADI_LANGUAGE_LESSONS.find((entry) => entry.id === id);

/** The assembled prompt and the ADI Language selection for one writer. */
function assembled(input) {
  const { selection } = buildAdiLanguageBlock({ input });
  return { selection, prompt: buildWriterPrompt({ input }) };
}

/** Both documents for one fixture: the real proposal path and the real report path. */
function bothWriters(id) {
  return [
    ['Client Proposal', assembled(proposalInputFor(fixture(id)))],
    ['Design Intent', assembled(designIntentInputFor(fixture(id)))],
  ];
}

const EXCEPTIONAL = lesson('ADI-LANG-012');
const BROADER_SAME_SUBJECT = lesson('ADI-LANG-005');
const DISTINCT_SUBJECT = lesson('ADI-LANG-002');

describe('ADI-KNOW-03: an exceptional result reaches both writers', () => {
  it('carries the exceptional-results lesson into the assembled prompt', () => {
    for (const [writer, { selection, prompt }] of bothWriters('F')) {
      assert.equal(selection.coverage_lesson_id, EXCEPTIONAL.id, `${writer} awards the coverage credit`);
      assert.ok(selection.lesson_ids.includes(EXCEPTIONAL.id), `${writer} selects it`);
      assert.ok(prompt.includes(EXCEPTIONAL.id), `${writer} prompt names it`);
      assert.ok(prompt.includes(EXCEPTIONAL.principle), `${writer} prompt carries its judgement`);
      assert.ok(prompt.includes(EXCEPTIONAL.lesson), `${writer} prompt carries its reasoning`);
    }
  });

  it('qualifies it on the published result, not on the product schedule', () => {
    for (const [writer, input] of [
      ['Client Proposal', proposalInputFor(fixture('F'))],
      ['Design Intent', designIntentInputFor(fixture('F'))],
    ]) {
      const { relevance } = buildAdiLanguageBlock({ input });
      assert.equal(relevance.signals.exceptional_bass_consistency, true, `${writer} states the exceptional result`);
      assert.equal(relevance.signals.notable_strength, true, `${writer} states a notable strength`);
      assert.equal(relevance.signals.modest_evidence, false, `${writer} is not a modest reading`);
    }
  });
});

describe('ADI-KNOW-03: it stays absent where the evidence does not justify it', () => {
  it('is withheld from a modest design, in both documents', () => {
    for (const [writer, { selection, prompt }] of bothWriters('H')) {
      assert.equal(selection.coverage_lesson_id, null, `${writer} awards no coverage credit`);
      assert.ok(!selection.lesson_ids.includes(EXCEPTIONAL.id), `${writer} does not select it`);
      assert.ok(!prompt.includes(EXCEPTIONAL.id), `${writer} prompt never names it`);
      assert.ok(!prompt.includes(EXCEPTIONAL.principle), `${writer} prompt never carries its judgement`);
    }
  });

  it('is withheld from a design that is merely notable', () => {
    // A strong published dynamic result is notable, and it is not exceptional: the
    // guidance for exceptional achievements is not awarded for it.
    const input = buildWriterInput({ pack: packWithLevels({ 12: 'L3', 13: 'L3' }) });
    const { selection, prompt } = assembled(input);
    assert.equal(selection.coverage_lesson_id, null, 'no coverage credit on a notable result');
    assert.ok(!selection.lesson_ids.includes(EXCEPTIONAL.id), 'the exceptional lesson is not selected');
    assert.ok(!prompt.includes(EXCEPTIONAL.id), 'the prompt never names it');
  });

  it('reserves nothing when the classification is unstated', () => {
    const bare = selectAdiLanguageGuidance({
      document: 'proposal',
      sections: ['dynamic_range', 'decision_summary'],
    });
    assert.equal(bare.coverage_lesson_id, null);
    const ranked = rankAdiLanguageLessons({
      document: 'proposal',
      sections: ['dynamic_range', 'decision_summary'],
      signals: {},
    });
    assert.equal(ranked.coverage_lesson_id, null);
  });

  it('credits only a positively stated classification', () => {
    // Every evidence-classification signal is a tri-state fact, and only a stated
    // true can award the credit.
    assert.deepEqual([...ADI_EVIDENCE_CLASSIFICATION_SIGNALS], ['notable_strength', 'modest_evidence']);
    const ranked = rankAdiLanguageLessons({
      document: 'proposal',
      sections: ['dynamic_range', 'decision_summary'],
      signals: { notable_strength: false, modest_evidence: true },
    });
    assert.equal(ranked.coverage_lesson_id, null);
  });
});

describe('ADI-KNOW-03: the position is paid for, not added', () => {
  it('keeps the lesson limit and both character ceilings exactly as they were', () => {
    assert.equal(ADI_LANGUAGE_SELECTION_LIMIT.proposal.lessons, 3);
    assert.equal(ADI_LANGUAGE_SELECTION_LIMIT.report_design_intent.lessons, 3);
    assert.equal(ADI_LANGUAGE_BUDGET.proposal.lessons, 3600);
    assert.equal(ADI_LANGUAGE_BUDGET.report_design_intent.lessons, 3400);

    for (const [writer, { selection }] of bothWriters('F')) {
      assert.ok(selection.lesson_ids.length <= 3, `${writer} stays inside the lesson limit`);
      assert.ok(selection.lesson_characters <= ADI_LANGUAGE_BUDGET.proposal.lessons, `${writer} stays inside the budget`);
    }
  });

  it('takes the position from broader guidance on the same subject', () => {
    for (const [writer, { selection }] of bothWriters('F')) {
      assert.equal(BROADER_SAME_SUBJECT.subject, EXCEPTIONAL.subject, 'the two lessons answer the same subject');
      assert.ok(!selection.lesson_ids.includes(BROADER_SAME_SUBJECT.id), `${writer} does not also send the broader lesson`);
      assert.ok(
        selection.lesson_ids.includes(DISTINCT_SUBJECT.id),
        `${writer} keeps guidance on a different subject`,
      );
      // The exceptional lesson is the only one answering its subject: the position it
      // took was freed by the broader lesson, not borrowed from a different question.
      const sameSubject = selection.lesson_ids
        .map((id) => lesson(id))
        .filter((entry) => entry.subject === EXCEPTIONAL.subject);
      assert.deepEqual(
        sameSubject.map((entry) => entry.id),
        [EXCEPTIONAL.id],
        `${writer} sends it alone on its subject`,
      );
    }
  });

  it('leaves every other design exactly as it was', () => {
    // Only a design whose own published evidence states the classification changes.
    for (const entry of ADI_SELECTION_FIXTURES) {
      if (entry.id === 'F') continue;
      const { selection } = assembled(proposalInputFor(entry));
      assert.equal(selection.coverage_lesson_id, null, `${entry.id} earns no coverage credit`);
    }
  });
});

describe('ADI-KNOW-03: REPORT-08E is preserved', () => {
  it('keeps the permanent protection in every writing request', () => {
    const protection = ADI_LANGUAGE_PERMANENT_PRINCIPLES
      .split('\n')
      .find((line) => line.includes('unused playback headroom'));
    assert.ok(protection, 'the block still states the protection');
    for (const id of ['F', 'H']) {
      for (const [writer, { prompt }] of bothWriters(id)) {
        assert.ok(prompt.includes(ADI_LANGUAGE_PERMANENT_PRINCIPLES), `${id} ${writer} carries the block`);
        assert.ok(prompt.includes(protection), `${id} ${writer} carries the protection`);
      }
    }
  });

  it('keeps the equalisation lesson conditional and its knowledge record gated', () => {
    const conditional = lesson('ADI-LANG-030');
    assert.equal(conditional.permanent, undefined, 'ADI-LANG-030 is never a permanent principle');
    assert.ok(!ADI_LANGUAGE_PERMANENT_LESSON_IDS.includes('ADI-LANG-030'));

    for (const [writer, { selection }] of bothWriters('F')) {
      assert.ok(selection.knowledge_ids.includes('K-A07-05'), `${writer} still receives K-A07-05`);
    }
    for (const [writer, { selection }] of bothWriters('H')) {
      assert.ok(!selection.knowledge_ids.includes('K-A07-05'), `${writer} still receives no K-A07-05`);
    }
  });
});

describe('ADI-KNOW-03: nothing else changes', () => {
  it('is deterministic for the same input', () => {
    for (const id of ['F', 'H']) {
      const first = bothWriters(id);
      const second = bothWriters(id);
      for (let index = 0; index < first.length; index += 1) {
        assert.deepEqual(first[index][1].selection.lesson_ids, second[index][1].selection.lesson_ids);
        assert.equal(first[index][1].prompt, second[index][1].prompt);
      }
    }
  });

  it('adds no provider call, no generation stage and no request field', () => {
    const input = proposalInputFor(fixture('F'));
    const request = buildWriterProviderRequest({ input });
    assert.deepEqual(Object.keys(request).sort(), ['model', 'prompt', 'response_json_schema']);
    assert.ok(request.prompt.includes(EXCEPTIONAL.id), 'the one prompt carries the guidance');
  });

  it('leaves the writer input and its fingerprint untouched', () => {
    for (const id of ['F', 'H']) {
      for (const input of [proposalInputFor(fixture(id)), designIntentInputFor(fixture(id))]) {
        const before = JSON.stringify(input);
        const fingerprint = input.input_fingerprint;
        buildAdiLanguageBlock({ input });
        buildWriterPrompt({ input });
        assert.equal(JSON.stringify(input), before, `${id} input is unchanged`);
        assert.equal(input.input_fingerprint, fingerprint);
      }
    }
  });
});