/**
 * test/adi-lang01-language-authority.test.mjs
 * -------------------------------------------
 * ADI-LANG-01 — the shared ADI Language authority.
 *
 * What is proved here:
 *
 *   - one catalogue, one identity, sixteen subjects, stable lesson ids and a
 *     status for every lesson;
 *   - only approved and illustrative lessons can ever reach a writer, and the
 *     rejected and proposed ones never can;
 *   - selection is deterministic, document-scoped and bounded, so the catalogue
 *     can grow without the prompt growing with it;
 *   - the Client Proposal and the Technical Report Design Intent each receive
 *     their own relevant guidance from the same shared authority;
 *   - the block reaches the prompt both writers are actually called with, and it
 *     is written without an em dash;
 *   - the writer input is untouched, so no evidence fingerprint, stored narrative
 *     or issued document can be invalidated by an editorial revision.
 *
 * Fixtures only: no proposal is generated, no provider is called, nothing is
 * written.
 *
 * Run: node --test test/adi-lang01-language-authority.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  ADI_LANGUAGE_IDENTITY,
  ADI_LANGUAGE_LESSONS,
  ADI_LANGUAGE_LESSON_IDS,
  ADI_LANGUAGE_PERMANENT_PRINCIPLES,
  ADI_LANGUAGE_SELECTABLE_STATUSES,
  ADI_LANGUAGE_TEMPLATE_RULE,
  ADI_LANGUAGE_SUBJECT_IDS,
  ADI_LANGUAGE_SUBJECTS,
  ADI_LANGUAGE_VERSION,
  ADI_LANGUAGE_BUDGET,
  ADI_LANGUAGE_DOCUMENT,
  ADI_LANGUAGE_SELECTION_LIMIT,
  buildAdiLanguageBlock,
  isSelectableLesson,
  selectAdiLanguageGuidance,
  selectAdiLanguageLessons,
  selectAdiLanguageSubjects,
} from '../base44/shared/adiLanguage/index.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { WRITER_CONTRACT_VERSION, WRITER_PROMPT_VERSION } from '../base44/shared/proposalWriter/writerContractSchema.js';

const PROPOSAL_SECTIONS = [
  'decision_summary',
  'what_stays_same',
  'key_performance_highlights',
  'spatial_resolution',
  'dynamic_range',
  'timbre_matching',
  'overall_design',
];

const EM_DASH = '\u2014';

/** The smallest input buildWriterPrompt will accept, for the wiring check only. */
function fixtureInput({ designIntent = false } = {}) {
  const sections = designIntent ? ['decision_summary'] : PROPOSAL_SECTIONS;
  return {
    contract_version: WRITER_CONTRACT_VERSION,
    prompt_version: WRITER_PROMPT_VERSION,
    evidence_pack: { pack_fingerprint: 'fp-adi-lang-01', schema_version: 4, options: [] },
    evidence: { mode: designIntent ? null : 'single', options: [] },
    section_structure: { proposal_mode: designIntent ? null : 'single', labels: {} },
    section_requirements: sections.map((section) => ({ section, title: section, word_limit: 200, requirement: 'x' })),
    word_limits: Object.fromEntries(sections.map((section) => [section, 200])),
    allowed_claims: [],
    blocked_claims: [],
    output: { sections: [] },
    editorial_brief: {},
    design_interpretation: null,
    ...(designIntent
      ? { design_intent_scope: { report: 'Project Report', section: 'decision_summary', brief_version: 'fixture' } }
      : {}),
  };
}

describe('ADI Language: one catalogue', () => {
  it('carries a versioned identity and sixteen subjects with stable ids', () => {
    assert.ok(ADI_LANGUAGE_VERSION.startsWith('adi-language-'));
    assert.ok(ADI_LANGUAGE_IDENTITY.includes('ADI LANGUAGE'));
    assert.equal(ADI_LANGUAGE_SUBJECTS.length, 16);
    assert.deepEqual(ADI_LANGUAGE_SUBJECT_IDS, ADI_LANGUAGE_SUBJECTS.map((entry) => entry.id));
    assert.equal(new Set(ADI_LANGUAGE_SUBJECT_IDS).size, 16);
    for (const subject of ADI_LANGUAGE_SUBJECTS) {
      assert.ok(subject.title, `${subject.id} has a title`);
      assert.ok(Array.isArray(subject.lines) && subject.lines.length > 0, `${subject.id} states a principle`);
      assert.ok(Array.isArray(subject.documents) && subject.documents.length > 0, `${subject.id} names its documents`);
    }
  });

  it('gives every lesson a stable id, a known subject and a known status', () => {
    const known = new Set(ADI_LANGUAGE_SUBJECT_IDS);
    const statuses = new Set([...ADI_LANGUAGE_SELECTABLE_STATUSES, 'proposed', 'rejected', 'superseded']);
    assert.equal(new Set(ADI_LANGUAGE_LESSON_IDS).size, ADI_LANGUAGE_LESSONS.length, 'ids are unique');
    for (const lesson of ADI_LANGUAGE_LESSONS) {
      assert.match(lesson.id, /^ADI-LANG-\d{3}$/);
      assert.ok(known.has(lesson.subject), `${lesson.id} names a real subject`);
      assert.ok(statuses.has(lesson.status), `${lesson.id} has a known status`);
      assert.ok(lesson.principle, `${lesson.id} states a transferable principle`);
      assert.ok(lesson.revision?.recorded, `${lesson.id} records its revision`);
    }
  });

  it('never lets a rejected, proposed or superseded lesson reach a writer', () => {
    const notSelectable = ADI_LANGUAGE_LESSONS.filter((lesson) => lesson.status !== 'approved' && lesson.status !== 'illustrative');
    assert.ok(notSelectable.length > 0, 'the catalogue keeps rejected material for recognition');
    for (const lesson of notSelectable) {
      assert.equal(isSelectableLesson(lesson), false, `${lesson.id} is not selectable`);
    }
    for (const document of [ADI_LANGUAGE_DOCUMENT.PROPOSAL, ADI_LANGUAGE_DOCUMENT.REPORT_DESIGN_INTENT]) {
      const ids = selectAdiLanguageLessons({ document, sections: PROPOSAL_SECTIONS }).map((entry) => entry.id);
      for (const lesson of notSelectable) assert.ok(!ids.includes(lesson.id), `${lesson.id} never selected`);
    }
  });
});

describe('ADI Language: selection', () => {
  it('is deterministic for the same document and sections', () => {
    const a = selectAdiLanguageGuidance({ document: ADI_LANGUAGE_DOCUMENT.PROPOSAL, sections: PROPOSAL_SECTIONS });
    const b = selectAdiLanguageGuidance({ document: ADI_LANGUAGE_DOCUMENT.PROPOSAL, sections: [...PROPOSAL_SECTIONS].reverse() });
    assert.deepEqual(a.subject_ids, b.subject_ids);
    assert.deepEqual(a.lesson_ids, b.lesson_ids);
    assert.equal(a.block, b.block);
  });

  it('sends the specialist subject for the section being written', () => {
    const spatial = selectAdiLanguageSubjects({ document: ADI_LANGUAGE_DOCUMENT.PROPOSAL, sections: ['spatial_resolution'] }).map((entry) => entry.id);
    const bass = selectAdiLanguageSubjects({ document: ADI_LANGUAGE_DOCUMENT.PROPOSAL, sections: ['dynamic_range'] }).map((entry) => entry.id);
    assert.ok(spatial.includes('06'), 'spatial resolution receives its own subject');
    assert.ok(bass.includes('07') || bass.includes('10'), 'dynamic range receives a dynamics or bass subject');
  });

  it('sends all three pillar subjects to a proposal that writes the pillars', () => {
    const ids = selectAdiLanguageSubjects({ document: ADI_LANGUAGE_DOCUMENT.PROPOSAL, sections: PROPOSAL_SECTIONS }).map((entry) => entry.id);
    for (const pillar of ['06', '07', '08']) assert.ok(ids.includes(pillar), `pillar subject ${pillar} is sent`);
  });

  it('gives the Design Intent and the proposal different guidance from one authority', () => {
    const proposal = selectAdiLanguageGuidance({ document: ADI_LANGUAGE_DOCUMENT.PROPOSAL, sections: PROPOSAL_SECTIONS });
    const report = selectAdiLanguageGuidance({ document: ADI_LANGUAGE_DOCUMENT.REPORT_DESIGN_INTENT, sections: ['decision_summary'] });
    assert.notDeepEqual(proposal.subject_ids, report.subject_ids);
    // The shared identity is the same person writing both.
    for (const selection of [proposal, report]) assert.ok(selection.block.includes(ADI_LANGUAGE_IDENTITY.split('\n')[0]));
    // The integration subject is a proposal concern and is never sent to the report.
    assert.ok(!report.subject_ids.includes('13'));
  });

  it('is bounded, so a growing catalogue never becomes a growing prompt', () => {
    for (const document of [ADI_LANGUAGE_DOCUMENT.PROPOSAL, ADI_LANGUAGE_DOCUMENT.REPORT_DESIGN_INTENT]) {
      const selection = selectAdiLanguageGuidance({ document, sections: PROPOSAL_SECTIONS });
      const limit = ADI_LANGUAGE_SELECTION_LIMIT[document];
      assert.ok(selection.subject_ids.length <= limit.subjects);
      assert.ok(selection.lesson_ids.length <= limit.lessons);
      // Far fewer lessons than the catalogue holds: selection, never the whole library.
      assert.ok(selection.lesson_ids.length < ADI_LANGUAGE_LESSONS.length);
      // The budget is the ceiling, not the catalogue: a far larger library still
      // produces this same bounded block. The bound is the fixed blocks (identity,
      // example rule, permanent principles) plus the two budgets plus separators.
      // ADI-LANGUAGE-01B added the permanent principles block, so the bound is
      // derived from the source rather than hard-coded, and still cannot grow with
      // the catalogue.
      const ceiling = ADI_LANGUAGE_IDENTITY.length
        + ADI_LANGUAGE_TEMPLATE_RULE.length
        + ADI_LANGUAGE_PERMANENT_PRINCIPLES.length
        + ADI_LANGUAGE_BUDGET[document].subjects
        + ADI_LANGUAGE_BUDGET[document].lessons
        + 600;
      assert.ok(selection.characters <= ceiling, `${document} block stays bounded (${selection.characters} <= ${ceiling})`);
      assert.ok(selection.subject_characters <= ADI_LANGUAGE_BUDGET[document].subjects);
      assert.ok(selection.lesson_characters <= ADI_LANGUAGE_BUDGET[document].lessons);
    }
  });

  it('carries no em dash, because its text reaches the writer prompt', () => {
    for (const document of [ADI_LANGUAGE_DOCUMENT.PROPOSAL, ADI_LANGUAGE_DOCUMENT.REPORT_DESIGN_INTENT]) {
      const { block } = selectAdiLanguageGuidance({ document, sections: PROPOSAL_SECTIONS });
      assert.equal(block.includes(EM_DASH), false, `${document} block has no em dash`);
    }
    for (const lesson of ADI_LANGUAGE_LESSONS) {
      const text = [lesson.less_desirable, lesson.preferred, lesson.lesson, lesson.principle].filter(Boolean).join(' ');
      assert.equal(text.includes(EM_DASH), false, `${lesson.id} has no em dash`);
    }
  });
});

describe('ADI Language: Section 1C Artcoustic product knowledge', () => {
  const SECTION_1C_IDS = ['ADI-LANG-027', 'ADI-LANG-028'];

  it('records both lessons as approved Artcoustic product knowledge', () => {
    for (const id of SECTION_1C_IDS) {
      const lesson = ADI_LANGUAGE_LESSONS.find((entry) => entry.id === id);
      assert.ok(lesson, `${id} is in the catalogue`);
      assert.equal(lesson.status, 'approved', `${id} is authorised`);
      assert.equal(lesson.subject, '12', `${id} belongs to Artcoustic product knowledge`);
      assert.ok(lesson.principle, `${id} states its principle`);
      assert.ok(lesson.conditions, `${id} states when it applies`);
      assert.ok(lesson.preferred, `${id} records a preferred direction`);
    }
  });

  it('is offered for the commercial writing Section 1C names, and not elsewhere', () => {
    for (const id of SECTION_1C_IDS) {
      const offered = selectAdiLanguageLessons({
        document: ADI_LANGUAGE_DOCUMENT.PROPOSAL,
        sections: ['what_changes'],
      }).map((entry) => entry.id);
      assert.ok(offered.includes(id), `${id} is offered where product selection is written`);

      const unrelated = selectAdiLanguageLessons({
        document: ADI_LANGUAGE_DOCUMENT.PROPOSAL,
        sections: ['timbre_matching'],
      }).map((entry) => entry.id);
      assert.equal(unrelated.includes(id), false, `${id} is not offered for an unrelated section`);
    }
  });
});

describe('ADI Language: the reference cannot drift from the source', () => {
  it('documents every subject and every lesson the source holds', () => {
    const doc = readFileSync(new URL('../docs/ADI_LANGUAGE.md', import.meta.url), 'utf8');
    assert.ok(doc.includes(ADI_LANGUAGE_VERSION), 'the reference records the authority version');
    for (const subject of ADI_LANGUAGE_SUBJECTS) {
      assert.ok(doc.includes(subject.title), `the reference documents subject ${subject.id}`);
    }
    for (const lesson of ADI_LANGUAGE_LESSONS) {
      assert.ok(doc.includes(lesson.id), `the reference documents ${lesson.id}`);
    }
  });
});

describe('ADI Language: reaches both existing writers', () => {
  it('is composed into the proposal prompt, and leaves the writer input untouched', () => {
    const input = fixtureInput();
    const before = JSON.stringify(input);
    const prompt = buildWriterPrompt({ input });
    assert.ok(prompt.includes('ADI LANGUAGE'), 'the proposal prompt carries ADI Language');
    assert.ok(prompt.includes(ADI_LANGUAGE_VERSION), 'the prompt records the editorial revision it read');
    assert.equal(JSON.stringify(input), before, 'the writer input is not mutated');
    assert.equal('adi_language' in input, false, 'no editorial identity enters the input or its fingerprint');
  });

  it('is composed into the Design Intent prompt, with its own guidance', () => {
    const proposalPrompt = buildWriterPrompt({ input: fixtureInput() });
    const reportPrompt = buildWriterPrompt({ input: fixtureInput({ designIntent: true }) });
    for (const text of [proposalPrompt, reportPrompt]) {
      assert.ok(text.includes('Lead with what the client will hear, see or gain'))
      assert.ok(text.includes('answer an interest expressed in the brief'))
      assert.ok(text.includes('Every benefit needs support from the supplied evidence'))
    }
    assert.ok(reportPrompt.includes('ADI LANGUAGE'), 'the report prompt carries ADI Language');
    const reportBlock = buildAdiLanguageBlock({ isDesignIntent: true, sections: ['decision_summary'] });
    assert.ok(reportPrompt.includes(reportBlock.block.split('\n')[0]));
    assert.notEqual(proposalPrompt.length, reportPrompt.length);
  });

  it('leaves every existing prompt authority in place', () => {
    const prompt = buildWriterPrompt({ input: fixtureInput() });
    for (const anchor of ['SOUND PROOF WRITING AUTHORITY', 'GOVERNING EDITORIAL AUTHORITY', 'THE WRITER INPUT', 'WHAT TO RETURN']) {
      assert.ok(prompt.includes(anchor), `${anchor} survives`);
    }
  });
});