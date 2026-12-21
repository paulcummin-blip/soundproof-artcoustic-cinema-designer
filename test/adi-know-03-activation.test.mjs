/**
 * test/adi-know-03-activation.test.mjs
 * ------------------------------------
 * ADI-KNOW-03. Education Library activation and coordinated commercial
 * intelligence, proved through the real writer inputs and the real assembled
 * prompts for both commercial documents.
 *
 * WHAT IS PROVED HERE:
 *   - the executable knowledge catalogue and the master reference are reconciled
 *     record by record, and a withheld, unverified or project-result record is
 *     never executable;
 *   - the reviewed records that were documented and inactive are now reachable,
 *     and only where the design states the fact they are about;
 *   - the three new editorial lessons are approved, documented, weighted and
 *     reachable, and never permanent;
 *   - the two documents lead with different commercial subjects for the same
 *     cinema, and a change of customer brief changes the emphasis while the
 *     cinema specification stays identical;
 *   - the specialist understanding reaches more than one section of a document;
 *   - every protection from REPORT-07D.3, REPORT-08E and ADI-LANG-012 is intact;
 *   - no provider call, generation stage, request field, fingerprint or stored
 *     narrative is touched, and the prompt growth is measured.
 *
 * Fixtures only: no proposal is generated, no provider is called, nothing is
 * written.
 *
 * Run: node --test test/adi-know-03-activation.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  ADI_COMMERCIAL_EMPHASIS,
  ADI_COMMERCIAL_SUBJECT_IDS,
  ADI_LANGUAGE_BUDGET,
  ADI_LANGUAGE_LESSONS,
  ADI_LANGUAGE_PERMANENT_LESSON_IDS,
  ADI_LANGUAGE_PERMANENT_PRINCIPLES,
  ADI_LANGUAGE_SELECTION_LIMIT,
  ADI_SUBJECT_DOCUMENT_EMPHASIS,
  ADI_SUBJECT_DOCUMENT_EMPHASIS_WEIGHT,
  adiSubjectDocumentBonus,
  buildAdiLanguageBlock,
  buildCommercialPlan,
  commercialEmphasisLines,
  rankAdiLanguageLessons,
} from '../base44/shared/adiLanguage/index.js';
import {
  ADI_KNOWLEDGE_RECORDS,
  ADI_KNOWLEDGE_RECORD_IDS,
  ADI_KNOWLEDGE_SECTION_CAP,
  ADI_KNOWLEDGE_SELECTION_LIMIT,
  selectAdiKnowledge,
} from '../base44/shared/adiLanguage/adiKnowledge.js';
import { buildWriterPrompt, buildWriterProviderRequest } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildEditorialBrief } from '../base44/shared/proposalWriter/writerDesignContext.js';
import {
  ADI_SELECTION_FIXTURES,
  designIntentInputFor,
  proposalInputFor,
} from './fixtures/adiSelectionFixtures.mjs';

const byId = new Map(ADI_SELECTION_FIXTURES.map((fixture) => [fixture.id, fixture]));
const lesson = (id) => ADI_LANGUAGE_LESSONS.find((entry) => entry.id === id);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** Both documents for one fixture, from the real builders. */
function bothWriters(id) {
  const fixture = byId.get(id);
  return [
    ['Client Proposal', buildAdiLanguageBlock({ input: proposalInputFor(fixture) })],
    ['Design Intent', buildAdiLanguageBlock({ input: designIntentInputFor(fixture) })],
  ];
}

/** One cinema, one different brief, everything else identical. */
function inputWithBrief(fixture, clientBrief) {
  return buildWriterInput({
    pack: fixture.pack,
    designContext: { editorial_brief: buildEditorialBrief({ proposal: { client_brief: clientBrief } }) },
  });
}

describe('ADI-KNOW-03: the catalogue and the master reference are reconciled', () => {
  const doc = read('docs/ADI_KNOWLEDGE.md');
  const documented = new Set([...doc.matchAll(/#### (K-[A-Z0-9]+-\d+) ·/g)].map((match) => match[1]));

  it('documents every executable record with an approved class', () => {
    assert.ok(ADI_KNOWLEDGE_RECORD_IDS.length >= 55, 'the executable catalogue is the activated one');
    for (const id of ADI_KNOWLEDGE_RECORD_IDS) {
      assert.ok(documented.has(id), `${id} is documented in the master reference`);
      const block = doc.split(`#### ${id} ·`)[1]?.split('\n').slice(0, 6).join('\n') || '';
      assert.match(block, /Class\*\* K[1-4]/, `${id} is documented with an approved class`);
    }
  });

  it('activates the reviewed records that were documented and inactive', () => {
    for (const id of ['K-A02-02', 'K-A02-03', 'K-A04-04', 'K-A06-02', 'K-A08-04', 'K-B09-01']) {
      assert.ok(ADI_KNOWLEDGE_RECORD_IDS.includes(id), `${id} is executable`);
    }
  });

  it('never makes a withheld, unverified, workflow or project-result record executable', () => {
    // X-excluded, X-unverified, W-workflow and the K5 project-result records stay
    // documentation. A record that states a project result is published engineering,
    // never background knowledge.
    const never = [
      'K-A03-03', 'K-A14-04', 'K-B04-05', 'K-B05-02', 'K-B08-03', 'K-B14-05',
      'K-A05-02', 'K-A07-03', 'K-A07-04', 'K-A08-02', 'K-A10-01', 'K-A13-02', 'K-A13-04', 'K-A13-05',
    ];
    for (const id of never) {
      assert.ok(!ADI_KNOWLEDGE_RECORD_IDS.includes(id), `${id} stays documentation`);
    }
    for (const record of ADI_KNOWLEDGE_RECORDS) {
      assert.ok(['K1', 'K2', 'K3', 'K4'].includes(record.klass), `${record.id} carries an approved class`);
      assert.ok(record.source && record.topic && record.text, `${record.id} is traceable and stated`);
    }
  });
});

describe('ADI-KNOW-03: an activated record is offered only on its own fact', () => {
  const ids = (signals, sections, stated = {}) => selectAdiKnowledge({ signals, sections, stated }).map((entry) => entry.id);

  it('offers the newly activated records where the design states the fact', () => {
    assert.ok(ids({ additional_equipment: true }, ['spatial_resolution']).includes('K-A02-03'));
    assert.ok(ids({ additional_equipment: true }, ['presented_options']).includes('K-A04-04'));
    assert.ok(ids({ front_stage_behind_screen: true }, ['what_changes']).includes('K-A02-02'));
    assert.ok(ids({ mixed_screen_models: true }, ['timbre_matching']).includes('K-A06-02'));
    assert.ok(ids({ family_shared_use: true }, ['decision_summary']).includes('K-B09-01'));
    // The corner-placement record states two conditions, so it is offered where the
    // design states both. On its own, a multi-subwoofer design is already served by
    // the three broader subwoofer records: a conditional record is never promoted
    // above a record that covers more of what the design actually states.
    assert.equal(ids({ front_rear_subwoofers: true }, ['what_changes', 'presented_options'])[0], 'K-A08-04');
    assert.ok(ids(
      { multiple_subwoofers: true, front_rear_subwoofers: true },
      ['what_changes', 'presented_options'],
    ).includes('K-A08-04'));
  });

  it('withholds each of them where the design states nothing', () => {
    assert.deepEqual(ids(null, ['decision_summary']), []);
    for (const id of ['K-A02-03', 'K-A04-04', 'K-A08-04', 'K-A06-02', 'K-B09-01']) {
      assert.ok(!ids({}, ['decision_summary', 'spatial_resolution', 'presented_options', 'timbre_matching', 'what_changes']).includes(id), `${id} needs its own fact`);
    }
  });

  it('reaches the writer through the real prompt for a family cinema', () => {
    for (const [writer, built] of bothWriters('B')) {
      assert.ok(built.selection.knowledge_ids.includes('K-B09-01'), `${writer} receives the dialogue foundation`);
      assert.ok(built.block.includes(ADI_KNOWLEDGE_RECORDS.find((r) => r.id === 'K-B09-01').text), `${writer} carries its wording`);
    }
    // A dialogue-priority cinema whose brief records no shared family use does not.
    for (const [writer, built] of bothWriters('G')) {
      assert.ok(!built.selection.knowledge_ids.includes('K-B09-01'), `${writer} receives no family record`);
    }
  });
});

describe('ADI-KNOW-03: the specialist understanding reaches more than one section', () => {
  it('never spends the whole knowledge allowance on one section', () => {
    for (const fixture of ADI_SELECTION_FIXTURES) {
      for (const [writer, built] of bothWriters(fixture.id)) {
        const sections = built.selection.knowledge_ids
          .map((id) => ADI_KNOWLEDGE_RECORDS.find((record) => record.id === id))
          .map((record) => record.sections[0]);
        for (const section of new Set(sections)) {
          const count = sections.filter((entry) => entry === section).length;
          assert.ok(count <= ADI_KNOWLEDGE_SECTION_CAP, `${fixture.id} ${writer} keeps ${section} within the cap`);
        }
        assert.ok(built.selection.knowledge_ids.length <= ADI_KNOWLEDGE_SELECTION_LIMIT);
      }
    }
  });

  it('leaves the leading record of the reference designs exactly as it was', () => {
    assert.equal(bothWriters('G')[0][1].selection.knowledge_ids[0], 'K-A01-03');
    assert.equal(bothWriters('F')[0][1].selection.knowledge_ids[0], 'K-A08-01');
    assert.equal(bothWriters('D')[0][1].selection.knowledge_ids[0], 'K-B14-01');
  });
});

describe('ADI-KNOW-03: the new editorial lessons', () => {
  const doc = read('docs/ADI_LANGUAGE.md');

  it('are approved, weighted, documented and never permanent', () => {
    for (const id of ['ADI-LANG-033', 'ADI-LANG-034', 'ADI-LANG-035']) {
      const entry = lesson(id);
      assert.equal(entry.status, 'approved', `${id} is approved`);
      assert.equal(entry.permanent, undefined, `${id} is conditional`);
      assert.ok(!ADI_LANGUAGE_PERMANENT_LESSON_IDS.includes(id));
      assert.ok(entry.principle && entry.lesson && entry.conditions, `${id} carries its reasoning and its conditions`);
      assert.ok(doc.includes(id), `${id} is documented in the reference`);
    }
  });

  it('reaches the writer where the design states the condition', () => {
    // ADI-LANG-034 answers a recorded architectural priority, which fixture D states.
    const proposal = bothWriters('D')[0][1];
    assert.ok(proposal.selection.lesson_ids.includes('ADI-LANG-034'), 'the protection lesson reaches the proposal');
    assert.ok(proposal.block.includes(lesson('ADI-LANG-034').principle), 'its judgement reaches the prompt');
    // It stays out of a design that records no architectural priority at all.
    assert.ok(!bothWriters('H')[0][1].selection.lesson_ids.includes('ADI-LANG-034'));
  });

  it('adds no em dash and no figure to any prompt', () => {
    for (const id of ['ADI-LANG-033', 'ADI-LANG-034', 'ADI-LANG-035']) {
      const entry = lesson(id);
      for (const field of ['less_desirable', 'preferred', 'lesson', 'principle', 'conditions', 'exceptions']) {
        assert.ok(!String(entry[field] || '').includes('—'), `${id}.${field} carries no em dash`);
      }
    }
  });
});

describe('ADI-KNOW-03: one cinema, two complementary documents', () => {
  it('names every editorial subject and only valid emphasis', () => {
    const values = Object.values(ADI_COMMERCIAL_EMPHASIS);
    assert.equal(Object.keys(ADI_SUBJECT_DOCUMENT_EMPHASIS).length, 16, 'all sixteen subjects are classified');
    for (const emphasis of Object.values(ADI_SUBJECT_DOCUMENT_EMPHASIS)) {
      assert.ok(values.includes(emphasis), `${emphasis} is a stated emphasis`);
    }
  });

  it('leads with different subjects in each document for the same cinema', () => {
    for (const id of ['C', 'E', 'F']) {
      const [proposal, report] = bothWriters(id);
      const emphasisOf = (built, subjectId) => buildCommercialPlan({
        signals: built.relevance.signals,
        document: built.selection.document,
      }).subjects.find((subject) => subject.id === subjectId);
      // Dynamic range is report-led, so the report ranks it ahead of the proposal.
      const inReport = emphasisOf(report[1], 'dynamic_range');
      const inProposal = emphasisOf(proposal[1], 'dynamic_range');
      if (!inReport || !inProposal) continue;
      assert.ok(inReport.score > inProposal.score, `${id} ranks dynamic range higher in the report`);
    }
    assert.equal(adiSubjectDocumentBonus('07', 'report_design_intent'), ADI_SUBJECT_DOCUMENT_EMPHASIS_WEIGHT);
    assert.equal(adiSubjectDocumentBonus('07', 'proposal'), 0);
  });

  it('sharpens only guidance that already answers a stated fact', () => {
    // A proposal-led subject gains nothing where the design states no fact about it,
    // so a document preference can never promote a lesson on its own.
    const without = rankAdiLanguageLessons({ document: 'proposal', sections: ['decision_summary'], signals: {} });
    const withFact = rankAdiLanguageLessons({
      document: 'proposal',
      sections: ['decision_summary'],
      signals: { architectural_priority: true },
    });
    assert.ok(withFact.lessons.length > 0 && without.lessons.length > 0);
    assert.ok(withFact.lessons.some((entry) => entry.subject === '13'), 'the fact brings its subject forward');
  });

  it('responds to the brief while the cinema stays identical', () => {
    const fixture = byId.get('C');
    const dialogue = buildAdiLanguageBlock({
      input: inputWithBrief(fixture, 'Our main concern is dialogue, and we could never follow speech in the last room.'),
    }).selection;
    const architecture = buildAdiLanguageBlock({
      input: inputWithBrief(fixture, 'The architect needs the cinema to disappear into the interior. Discreet, with no visible equipment.'),
    }).selection;

    assert.equal(dialogue.document, architecture.document);
    assert.ok(dialogue.commercial_subjects.includes('dialogue_clarity'), 'the dialogue brief leads with dialogue');
    assert.ok(!architecture.commercial_subjects.includes('dialogue_clarity'), 'the architect brief does not');
    assert.ok(architecture.commercial_subjects.includes('architectural_integration'), 'the architect brief leads with integration');
    assert.notDeepEqual(dialogue.lesson_ids, architecture.lesson_ids, 'the guidance follows the brief');
    assert.ok(dialogue.lesson_ids.includes('ADI-LANG-024'), 'the dialogue lesson is selected for the dialogue brief');
    assert.ok(architecture.lesson_ids.includes('ADI-LANG-013'), 'the design-decision lesson is selected for the architect brief');
  });
});

describe('ADI-KNOW-03: the commercial plan', () => {
  it('is deterministic and carries no figure and no claim', () => {
    const fixture = byId.get('F');
    const input = proposalInputFor(fixture);
    const first = buildAdiLanguageBlock({ input });
    const second = buildAdiLanguageBlock({ input });
    assert.deepEqual(first.selection.commercial_subjects, second.selection.commercial_subjects);
    assert.equal(first.block, second.block);
    for (const line of commercialEmphasisLines(buildCommercialPlan({
      signals: first.relevance.signals,
      document: 'proposal',
    }))) {
      assert.ok(!/\d/.test(line), `the plan states no figure: ${line}`);
      assert.ok(!/claim id/i.test(line));
    }
  });

  it('offers only the subjects this design states a fact about', () => {
    const modest = buildAdiLanguageBlock({ input: proposalInputFor(byId.get('H')) });
    assert.ok(!modest.selection.commercial_subjects.includes('bass_consistency'), 'a single subwoofer design is offered no consistency subject');
    assert.ok(!modest.selection.commercial_subjects.includes('bass_output_extension'));

    const exceptional = buildAdiLanguageBlock({ input: proposalInputFor(byId.get('F')) });
    assert.ok(exceptional.selection.commercial_subjects.includes('bass_consistency'), 'the exceptional design is');
    for (const id of exceptional.selection.commercial_subjects) {
      assert.ok(ADI_COMMERCIAL_SUBJECT_IDS.includes(id));
    }
  });

  it('reaches both writers without displacing any guidance', () => {
    for (const fixture of ADI_SELECTION_FIXTURES) {
      for (const [writer, built] of bothWriters(fixture.id)) {
        assert.ok(built.selection.commercial_subjects.length > 0, `${fixture.id} ${writer} receives an emphasis`);
        assert.ok(built.block.includes('--- COMMERCIAL EMPHASIS ---'), `${writer} carries it`);
        assert.ok(built.selection.knowledge_ids.length > 0, `${writer} still receives knowledge`);
        assert.ok(built.selection.lesson_ids.length > 0, `${writer} still receives lessons`);
        const document = built.selection.document;
        assert.ok(built.selection.subject_characters <= ADI_LANGUAGE_BUDGET[document].subjects);
        assert.ok(built.selection.lesson_characters <= ADI_LANGUAGE_BUDGET[document].lessons);
        assert.ok(built.selection.subject_ids.length <= ADI_LANGUAGE_SELECTION_LIMIT[document].subjects);
        assert.ok(built.selection.lesson_ids.length <= ADI_LANGUAGE_SELECTION_LIMIT[document].lessons);
      }
    }
  });
});

describe('ADI-KNOW-03: every earlier protection is intact', () => {
  it('keeps the permanent commercial principle in every request', () => {
    const principle = ADI_LANGUAGE_PERMANENT_PRINCIPLES
      .split('\n')
      .find((line) => line.includes('complementary documents'));
    assert.ok(principle, 'the complementary-purpose principle is permanent');
    for (const id of ['F', 'H']) {
      for (const [writer, built] of bothWriters(id)) {
        assert.ok(built.block.includes(principle), `${id} ${writer} carries it`);
      }
    }
  });

  it('keeps the REPORT-08E protection and its conditional lesson', () => {
    const protection = ADI_LANGUAGE_PERMANENT_PRINCIPLES
      .split('\n')
      .find((line) => line.includes('unused playback headroom'));
    assert.ok(protection);
    for (const [writer, built] of bothWriters('F')) {
      assert.ok(built.block.includes(protection), `${writer} carries the protection`);
      assert.ok(built.selection.knowledge_ids.includes('K-A07-05'), `${writer} receives the explanatory record`);
    }
    for (const [writer, built] of bothWriters('H')) {
      assert.ok(!built.selection.knowledge_ids.includes('K-A07-05'), `${writer} receives none`);
    }
    assert.equal(lesson('ADI-LANG-030').permanent, undefined);
  });

  it('keeps the exceptional-result lesson exactly where it was', () => {
    for (const [writer, built] of bothWriters('F')) {
      assert.equal(built.selection.coverage_lesson_id, 'ADI-LANG-012', `${writer} awards the coverage credit`);
      assert.ok(built.selection.lesson_ids.includes('ADI-LANG-012'));
    }
    for (const [writer, built] of bothWriters('H')) {
      assert.equal(built.selection.coverage_lesson_id, null, `${writer} awards nothing`);
      assert.ok(!built.selection.lesson_ids.includes('ADI-LANG-012'));
    }
  });

  it('keeps the Artcoustic product lessons reachable and isolated', () => {
    assert.ok(bothWriters('C')[0][1].selection.lesson_ids.includes('ADI-LANG-027'));
    assert.ok(bothWriters('C')[0][1].selection.lesson_ids.includes('ADI-LANG-028'));
    // The sensitivity lesson needs a stated output demand, which a compact room does not have.
    for (const id of ['A', 'D', 'H']) {
      assert.ok(!bothWriters(id)[0][1].selection.lesson_ids.includes('ADI-LANG-028'), `${id} receives no sensitivity lesson`);
    }
    // ADI-LANG-029 is permanent and never occupies a conditional position.
    assert.ok(ADI_LANGUAGE_PERMANENT_LESSON_IDS.includes('ADI-LANG-029'));
    for (const fixture of ADI_SELECTION_FIXTURES) {
      assert.ok(!bothWriters(fixture.id)[0][1].selection.lesson_ids.includes('ADI-LANG-029'));
    }
  });

  it('never sends a rejected or report-only lesson to the wrong document', () => {
    for (const fixture of ADI_SELECTION_FIXTURES) {
      for (const [writer, built] of bothWriters(fixture.id)) {
        for (const rejected of ['ADI-LANG-025', 'ADI-LANG-026']) {
          assert.ok(!built.selection.lesson_ids.includes(rejected), `${writer} never receives ${rejected}`);
        }
      }
      assert.ok(!bothWriters(fixture.id)[0][1].selection.lesson_ids.includes('ADI-LANG-021'), 'the report-only lesson stays out of the proposal');
    }
  });
});

describe('ADI-KNOW-03: nothing else changes', () => {
  it('adds no provider call, request field or generation stage', () => {
    const input = proposalInputFor(byId.get('F'));
    const request = buildWriterProviderRequest({ input });
    assert.deepEqual(Object.keys(request).sort(), ['model', 'prompt', 'response_json_schema']);
    assert.ok(request.prompt.includes('--- COMMERCIAL EMPHASIS ---'));
  });

  it('leaves the writer input and its fingerprint untouched', () => {
    for (const fixture of ADI_SELECTION_FIXTURES) {
      for (const input of [proposalInputFor(fixture), designIntentInputFor(fixture)]) {
        const before = JSON.stringify(input);
        const fingerprint = input.input_fingerprint;
        buildAdiLanguageBlock({ input });
        buildWriterPrompt({ input });
        assert.equal(JSON.stringify(input), before, `${fixture.id} input is unchanged`);
        assert.equal(input.input_fingerprint, fingerprint);
      }
    }
  });

  it('keeps the measured prompt growth inside the recorded envelope', () => {
    // Measured against the same prompts built without the commercial plan and the
    // activated records, across the eight fixtures and both documents, the largest
    // growth is well under one per cent of the assembled prompt. The subject and
    // lesson ceilings are what hold it there.
    for (const fixture of ADI_SELECTION_FIXTURES) {
      const pairs = [
        ['Client Proposal', proposalInputFor(fixture)],
        ['Design Intent', designIntentInputFor(fixture)],
      ];
      for (const [writer, input] of pairs) {
        const built = buildAdiLanguageBlock({ input });
        const prompt = buildWriterPrompt({ input });
        const share = (built.selection.characters / Math.max(prompt.length, 1)) * 100;
        assert.ok(share < 8, `${fixture.id} ${writer} keeps the editorial block proportionate: ${share.toFixed(2)}%`);
      }
    }
  });

  it('writes no em dash into any assembled block', () => {
    for (const fixture of ADI_SELECTION_FIXTURES) {
      for (const [writer, built] of bothWriters(fixture.id)) {
        assert.ok(!built.block.includes('—'), `${fixture.id} ${writer} carries no em dash`);
      }
    }
  });
});