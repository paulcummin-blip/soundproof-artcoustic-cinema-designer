/**
 * selectAdiLanguageGuidance.js (shared)
 * -------------------------------------
 * ADI LANGUAGE, part four: HOW THE RIGHT GUIDANCE REACHES THE RIGHT WRITING TASK.
 *
 * The catalogue is designed to grow. Sending all of it with every request would
 * cost time and money and would push the writer towards the examples instead of
 * towards this project's own evidence, which is the one thing ADI Language exists
 * to prevent.
 *
 * So selection is deterministic, cheap and bounded:
 *
 *   - the identity and the example rule are always sent, in full;
 *   - the subjects that apply to this document and to the sections the writer was
 *     actually given are sent, in priority order, until a character budget is
 *     reached;
 *   - the approved lessons that match those sections are sent, best match first,
 *     until their own budget is reached.
 *
 * A lesson or a subject that does not fit the budget is simply not sent. It stays
 * in the catalogue, available to a task it does fit. That is what lets the library
 * grow substantially without the prompt growing with it: the budget is the ceiling,
 * not the library size.
 *
 * Nothing here is random, nothing depends on a clock, and the same document and
 * section set always produce the same selection, so a generation can always be
 * traced to the guidance it was given.
 *
 * It changes no evidence rule. Every eligibility, scope, product, privacy and
 * validation rule stays exactly where it was: the lessons shape how an eligible
 * observation is expressed and never widen what may be claimed.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { ADI_LANGUAGE_IDENTITY, ADI_LANGUAGE_TEMPLATE_RULE, ADI_LANGUAGE_VERSION } from './adiLanguageIdentity.js';
import { ADI_LANGUAGE_SUBJECTS } from './adiLanguageSubjects.js';
import { ADI_LANGUAGE_LESSONS, isSelectableLesson } from './adiLanguageLessons.js';

/** The documents ADI Language governs today. */
export const ADI_LANGUAGE_DOCUMENT = Object.freeze({
  PROPOSAL: 'proposal',
  REPORT_DESIGN_INTENT: 'report_design_intent',
});

/**
 * The character budgets. They are a ceiling on prompt growth, not a target: a
 * larger catalogue does not produce a larger prompt once the budget is reached.
 *
 * Measured in characters of the block's own subject and lesson sections, so the
 * limits mean the same thing however the text is later refined.
 */
export const ADI_LANGUAGE_BUDGET = Object.freeze({
  [ADI_LANGUAGE_DOCUMENT.PROPOSAL]: { subjects: 9000, lessons: 3200 },
  [ADI_LANGUAGE_DOCUMENT.REPORT_DESIGN_INTENT]: { subjects: 5200, lessons: 2400 },
});

/** How many subjects and lessons a single task may ever receive, per document. */
export const ADI_LANGUAGE_SELECTION_LIMIT = Object.freeze({
  [ADI_LANGUAGE_DOCUMENT.PROPOSAL]: { subjects: 10, lessons: 3 },
  [ADI_LANGUAGE_DOCUMENT.REPORT_DESIGN_INTENT]: { subjects: 6, lessons: 3 },
});

/** The document ADI Language is being composed for, from the writer input. */
export function adiLanguageDocumentFor({ isDesignIntent = false } = {}) {
  return isDesignIntent
    ? ADI_LANGUAGE_DOCUMENT.REPORT_DESIGN_INTENT
    : ADI_LANGUAGE_DOCUMENT.PROPOSAL;
}

/** The section ids a selection is made against: a de-duplicated list of strings. */
export function adiLanguageSections(sections = []) {
  const seen = new Set();
  const list = [];
  for (const entry of Array.isArray(sections) ? sections : []) {
    const id = typeof entry === 'string' ? entry.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    list.push(id);
  }
  return list;
}

function matchesDocument(entry, document) {
  return Array.isArray(entry.documents) && entry.documents.includes(document);
}

/**
 * How relevant one entry is to the sections this writer was given.
 *
 * A subject that OWNS a section the writer was given outranks one that merely
 * supports it, so a proposal that writes the three pillars always receives the
 * pillar guidance rather than whichever broad subject happened to list the most
 * sections. Everything else is counted by the sections it matches.
 */
function sectionScore(entry, sections) {
  const listed = Array.isArray(entry.sections) ? entry.sections : [];
  if (listed.length === 0) return 0;
  const matched = listed.filter((id) => sections.includes(id)).length;
  const owned = (Array.isArray(entry.owns) ? entry.owns : []).filter((id) => sections.includes(id)).length;
  return (owned * 10) + matched;
}

/** The text one subject contributes to a prompt. */
function subjectText(subject) {
  return [`${subject.id}. ${subject.title}`, ...subject.lines.map((line) => `- ${line}`)].join('\n');
}

/** The text one lesson contributes to a prompt. */
function lessonText(lesson) {
  const lines = [`${lesson.id} (${lesson.title})`];
  if (lesson.less_desirable) lines.push(`  Weaker: ${lesson.less_desirable}`);
  if (lesson.preferred) lines.push(`  Preferred direction: ${lesson.preferred}`);
  lines.push(`  Why it is better: ${lesson.lesson}`);
  lines.push(`  Principle: ${lesson.principle}`);
  if (lesson.conditions) lines.push(`  Applies when: ${lesson.conditions}`);
  return lines.join('\n');
}

/**
 * The subjects that apply to this task, in priority order.
 *
 * The always-on subjects come first so the shared identity is never crowded out
 * by a specialist subject, then the subjects whose sections this writer was given.
 */
export function selectAdiLanguageSubjects({ document, sections = [] } = {}) {
  const wanted = adiLanguageSections(sections);
  return ADI_LANGUAGE_SUBJECTS
    .map((subject, index) => ({ subject, index, score: subject.always === true ? 1000 : sectionScore(subject, wanted) }))
    .filter((entry) => entry.subject.prompt !== false)
    .filter((entry) => matchesDocument(entry.subject, document))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => (b.score - a.score) || (a.index - b.index))
    .map((entry) => entry.subject);
}

/**
 * The approved lessons that apply to this task, best section match first.
 *
 * Rejected, proposed and superseded lessons can never be returned: the filter is
 * the catalogue's own isSelectableLesson, so there is no second list to keep in
 * step with it.
 */
export function selectAdiLanguageLessons({ document, sections = [] } = {}) {
  const wanted = adiLanguageSections(sections);
  return ADI_LANGUAGE_LESSONS
    .map((lesson, index) => ({ lesson, index, score: sectionScore(lesson, wanted) }))
    .filter((entry) => isSelectableLesson(entry.lesson))
    .filter((entry) => matchesDocument(entry.lesson, document))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => (b.score - a.score) || (a.index - b.index))
    .map((entry) => entry.lesson);
}

/** Fill a list of texts up to a budget, and stop cleanly at the boundary. */
function withinBudget(entries, budget, limit) {
  const taken = [];
  let used = 0;
  for (const entry of entries) {
    if (taken.length >= limit) break;
    const cost = entry.text.length + 2;
    if (used + cost > budget) break;
    taken.push(entry);
    used += cost;
  }
  return { taken, used };
}

/**
 * The whole selection for one writing task: what will be sent, and how big it is.
 *
 * @param {Object} input
 * @param {string} input.document — ADI_LANGUAGE_DOCUMENT
 * @param {Array<string>} [input.sections] — the sections this writer was given
 * @returns {{version, document, subject_ids, subject_titles, lesson_ids, characters, subject_characters, lesson_characters, block}}
 */
export function selectAdiLanguageGuidance({ document = ADI_LANGUAGE_DOCUMENT.PROPOSAL, sections = [] } = {}) {
  const resolved = ADI_LANGUAGE_BUDGET[document] ? document : ADI_LANGUAGE_DOCUMENT.PROPOSAL;
  const budget = ADI_LANGUAGE_BUDGET[resolved];
  const limit = ADI_LANGUAGE_SELECTION_LIMIT[resolved];

  const subjects = withinBudget(
    selectAdiLanguageSubjects({ document: resolved, sections }).map((subject) => ({ subject, text: subjectText(subject) })),
    budget.subjects,
    limit.subjects,
  );
  const lessons = withinBudget(
    selectAdiLanguageLessons({ document: resolved, sections }).map((lesson) => ({ lesson, text: lessonText(lesson) })),
    budget.lessons,
    limit.lessons,
  );

  const subjectBlock = subjects.taken.length > 0
    ? ['--- EDITORIAL SUBJECTS THAT APPLY TO THIS TASK ---', ...subjects.taken.map((entry) => entry.text)].join('\n\n')
    : '';
  const lessonBlock = lessons.taken.length > 0
    ? ['--- EDITORIAL LESSONS FOR THIS TASK ---', ...lessons.taken.map((entry) => entry.text)].join('\n\n')
    : '';

  const block = [
    `${ADI_LANGUAGE_IDENTITY} (version ${ADI_LANGUAGE_VERSION})`,
    '',
    ADI_LANGUAGE_TEMPLATE_RULE,
    ...(subjectBlock ? ['', subjectBlock] : []),
    ...(lessonBlock ? ['', lessonBlock] : []),
    '',
  ].join('\n');

  return {
    version: ADI_LANGUAGE_VERSION,
    document: resolved,
    subject_ids: subjects.taken.map((entry) => entry.subject.id),
    subject_titles: subjects.taken.map((entry) => entry.subject.title),
    lesson_ids: lessons.taken.map((entry) => entry.lesson.id),
    characters: block.length,
    subject_characters: subjects.used,
    lesson_characters: lessons.used,
    block,
  };
}

/**
 * The block a writer prompt carries. This is the one function a prompt builder
 * needs, and it is the only way ADI Language reaches a provider request.
 *
 * @param {Object} input
 * @param {boolean} [input.isDesignIntent] — true for the report Design Intent path
 * @param {Array<string>} [input.sections] — the writer sections the input carries
 * @returns {{block: string, selection: Object}}
 */
export function buildAdiLanguageBlock({ isDesignIntent = false, sections = [] } = {}) {
  const selection = selectAdiLanguageGuidance({
    document: adiLanguageDocumentFor({ isDesignIntent }),
    sections,
  });
  return { block: selection.block, selection };
}

export default selectAdiLanguageGuidance;