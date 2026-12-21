import { selectAdiKnowledge } from './adiKnowledge.js';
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
 *   - the identity, the example rule and the permanent editorial principles are
 *     always sent, in full;
 *   - the subjects that apply to this document and to the sections the writer was
 *     actually given are sent, in priority order, until a character budget is
 *     reached;
 *   - the approved lessons that match those sections AND this cinema's own
 *     verified characteristics are sent, best match first, until their own
 *     budget is reached.
 *
 * ADI-LANGUAGE-01B. Selection used to consider the document and the section names
 * only, so every cinema requesting the same sections received the same guidance.
 * It now also reads a compact, allow-listed relevance summary built from facts the
 * writer was already given (projectRelevance.js). A lesson may require a verified
 * characteristic, and may be excluded by one. An absent fact never excludes
 * anything: only a stated fact can.
 *
 * FAIRNESS. A candidate that does not fit the remaining budget is skipped, and a
 * later candidate that does fit is still considered. Ties are broken by a stable
 * hash of the lesson's own id, never by catalogue position, so reordering the
 * catalogue cannot create a permanent selection advantage and no lesson gains one
 * from when it was written. Nothing here is random and nothing depends on a clock.
 *
 * COVERAGE. ADI-KNOW-03. The score measured breadth (how many sections a lesson
 * lists) and incidence (how many characteristics it happens to match), and nothing
 * credited a lesson's own declared requirement. Guidance whose eligibility is the
 * STRENGTH CLASSIFICATION of this project's own published evidence is therefore
 * penalised twice: it lists few sections, and its condition is met only by the
 * designs that genuinely qualify, so it ranked behind broader lessons in the same
 * theme and the evidence it governs was interpreted by generic guidance alone.
 * Meeting that classification now counts as one verified characteristic. It is a
 * score and never a guarantee: the lesson still earns its place against the rest of
 * the catalogue, a design that does not state the classification gets nothing, and
 * no ceiling changes.
 *
 * It changes no evidence rule. Every eligibility, scope, product, privacy and
 * validation rule stays exactly where it was: the lessons shape how an eligible
 * observation is expressed and never widen what may be claimed. Selection informs
 * the writer; it never authorises a claim and never requires that a subject appears
 * in the finished narrative.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import {
  ADI_LANGUAGE_IDENTITY,
  ADI_LANGUAGE_PERMANENT_PRINCIPLES,
  ADI_LANGUAGE_TEMPLATE_RULE,
  ADI_LANGUAGE_VERSION,
} from './adiLanguageIdentity.js';
import { ADI_LANGUAGE_SUBJECTS } from './adiLanguageSubjects.js';
import { ADI_LANGUAGE_LESSONS, adiLanguageLessonWeight, isSelectableLesson } from './adiLanguageLessons.js';
import {
  ADI_EVIDENCE_CLASSIFICATION_SIGNALS,
  ADI_PRIORITY_RELEVANCE_SIGNALS,
  buildProjectRelevance,
} from './projectRelevance.js';
// ADI-KNOW-03. WHICH COMMERCIALLY INTERESTING SUBJECTS THIS DESIGN OFFERS, and
// which document leads with each one. The plan distributes editorial emphasis
// between the two complementary documents; it states no fact, authorises no claim
// and requires no subject to appear.
import {
  adiSubjectDocumentBonus,
  buildCommercialPlan,
  commercialEmphasisLines,
} from './commercialSubjects.js';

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
 *
 * ADI-LANG-02: the report now asks for SIX commercial sections in one request —
 * the Design Intent and the five that follow it — so its subject budget and its
 * subject limit are sized to give each section its own specialist guidance. The
 * lesson budget and the lesson limit are unchanged: three lessons remain the
 * ceiling for any one task, whatever its document.
 */
export const ADI_LANGUAGE_BUDGET = Object.freeze({
  [ADI_LANGUAGE_DOCUMENT.PROPOSAL]: { subjects: 9000, lessons: 3600 },
  [ADI_LANGUAGE_DOCUMENT.REPORT_DESIGN_INTENT]: { subjects: 7000, lessons: 3400 },
});

/** How many subjects and lessons a single task may ever receive, per document. */
export const ADI_LANGUAGE_SELECTION_LIMIT = Object.freeze({
  [ADI_LANGUAGE_DOCUMENT.PROPOSAL]: { subjects: 10, lessons: 3 },
  [ADI_LANGUAGE_DOCUMENT.REPORT_DESIGN_INTENT]: { subjects: 8, lessons: 3 },
});

/** How much one verified project characteristic is worth against one section match. */
export const ADI_LANGUAGE_RELEVANCE_WEIGHT = 45;

/**
 * ADI-KNOW-03. How much one positively satisfied EVIDENCE-CLASSIFICATION requirement
 * is worth: one verified characteristic.
 *
 * The score credited the characteristics a lesson names, but nothing credited a
 * requirement it declares, so guidance gated on the strength of this project's own
 * published evidence could only be ranked as though the gate did not exist. Those two
 * signals classify how good the results are, and no lesson can express them any other
 * way, so meeting one counts once. Configuration requirements are deliberately not
 * credited: every configuration fact already has its own signal a lesson can name.
 */
export const ADI_LANGUAGE_EVIDENCE_COVERAGE_CREDIT = ADI_LANGUAGE_RELEVANCE_WEIGHT;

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
 * A stable, order-independent tie rank derived from the entry's own id.
 *
 * Catalogue position is deliberately not used: a lesson added today must not be
 * permanently disadvantaged against one added a year ago, and reordering the file
 * must change nothing. The hash is deterministic for a given id.
 */
export function stableTieRank(id) {
  const text = String(id || '');
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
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

/**
 * How many of the entry's own relevance signals this cinema states as true.
 *
 * A signal is only counted when the project states it. An absent fact scores
 * nothing and excludes nothing.
 */
function relevanceScore(entry, signals) {
  if (!signals) return 0;
  const listed = Array.isArray(entry.signals) ? entry.signals : [];
  return listed.reduce((total, id) => {
    if (signals[id] !== true) return total;
    // A recorded customer priority or an exceptional published result counts for
    // three structural signals, so this customer's own priority outranks a lesson
    // that merely matches more section names.
    return total + (ADI_PRIORITY_RELEVANCE_SIGNALS.includes(id) ? 3 : 1);
  }, 0);
}

/**
 * Whether this cinema's stated characteristics allow the entry at all.
 *
 * `requires` excludes the entry only when the project STATES the signal false.
 * `excludes` excludes it only when the project STATES the signal true. An unknown
 * project therefore receives the full eligible set, exactly as before this change.
 */
function passesRelevanceGates(entry, signals) {
  if (!signals) return true;
  for (const id of (Array.isArray(entry.requires) ? entry.requires : [])) {
    if (signals[id] === false) return false;
  }
  for (const id of (Array.isArray(entry.excludes) ? entry.excludes : [])) {
    if (signals[id] === true) return false;
  }
  return true;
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
 * The sections a lesson can chiefly serve, as a writer reads them. ADI-KNOW-03.
 *
 * The label is a presentation aid only: it tells the writer which section of this
 * particular task the guidance below is most useful in. It adds no rule, and a
 * lesson is never withheld because its section was not requested.
 */
const SECTION_LABEL = Object.freeze({
  decision_summary: 'Decision Summary',
  overall_design: 'Overall Design',
  spatial_resolution: 'Spatial Resolution',
  dynamic_range: 'Dynamic Range',
  timbre_matching: 'Timbre Matching',
  // ADI-LANG-02: the two sections the Technical Report asks for and the Client
  // Proposal never does. Presentation aid only.
  system_products: 'System & Products',
  subwoofer_system: 'The Subwoofer System',
  key_performance_highlights: 'Key Performance Highlights',
  what_changes: 'What Changes',
  what_stays_same: 'What Stays the Same',
  presented_options: 'Presented Options',
});

/**
 * The section one lesson chiefly serves: the first section it names that this
 * writer was given. A lesson that names no requested section is general.
 */
function primaryLessonSection(lesson, wanted) {
  const listed = Array.isArray(lesson.sections) ? lesson.sections : [];
  return listed.find((id) => wanted.includes(id)) || 'general';
}

/**
 * The subjects that apply to this task, in priority order.
 *
 * The always-on subjects come first so the shared identity is never crowded out
 * by a specialist subject, then the subjects whose sections this writer was given.
 */
export function selectAdiLanguageSubjects({ document, sections = [], signals = null } = {}) {
  const wanted = adiLanguageSections(sections);
  return ADI_LANGUAGE_SUBJECTS
    .map((subject) => ({
      subject,
      score: subject.always === true
        ? 1000
        : sectionScore(subject, wanted) + (relevanceScore(subject, signals) * 5),
    }))
    .filter((entry) => entry.subject.prompt !== false)
    .filter((entry) => matchesDocument(entry.subject, document))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => (b.score - a.score) || (stableTieRank(a.subject.id) - stableTieRank(b.subject.id)))
    .map((entry) => entry.subject);
}

/**
 * The approved lessons that apply to this task, best match first.
 *
 * Rejected, proposed and superseded lessons can never be returned: the filter is
 * the catalogue's own isSelectableLesson, so there is no second list to keep in
 * step with it. Permanent principles are delivered by the permanent block and are
 * never returned here, so they cannot occupy a conditional position.
 *
 * @param {Object} input
 * @param {string} input.document
 * @param {Array<string>} [input.sections]
 * @param {Object|null} [input.signals] — the project's verified relevance signals
 */
function evidenceCoverageCredit(lesson, signals) {
  if (!signals) return 0;
  const required = Array.isArray(lesson.requires) ? lesson.requires : [];
  const classified = required.some((id) => ADI_EVIDENCE_CLASSIFICATION_SIGNALS.includes(id) && signals[id] === true);
  if (!classified) return 0;
  // Only where the project states that result as one of its own strongest, so guidance
  // for a merely notable design never crowds out equally specific guidance.
  const named = Array.isArray(lesson.signals) ? lesson.signals : [];
  const answersPriority = named.some((id) => ADI_PRIORITY_RELEVANCE_SIGNALS.includes(id) && signals[id] === true);
  return answersPriority ? ADI_LANGUAGE_EVIDENCE_COVERAGE_CREDIT : 0;
}

/**
 * The approved lessons that apply to this task, best match first, with the
 * evidence-coverage position applied.
 *
 * Rejected, proposed and superseded lessons can never be returned: the filter is
 * the catalogue's own isSelectableLesson, so there is no second list to keep in
 * step with it. Permanent principles are delivered by the permanent block and are
 * never returned here, so they cannot occupy a conditional position.
 *
 * @param {Object} input
 * @param {string} input.document
 * @param {Array<string>} [input.sections]
 * @param {Object|null} [input.signals] — the project's verified relevance signals
 * @returns {{lessons: Array<Object>, coverage_lesson_id: string|null}}
 */
export function rankAdiLanguageLessons({ document, sections = [], signals = null } = {}) {
  const wanted = adiLanguageSections(sections);
  const ranked = ADI_LANGUAGE_LESSONS
    .map((lesson) => ({
      lesson,
      score: sectionScore(lesson, wanted),
      relevance: relevanceScore(lesson, signals),
    }))
    .filter((entry) => isSelectableLesson(entry.lesson))
    .filter((entry) => entry.lesson.permanent !== true)
    .filter((entry) => matchesDocument(entry.lesson, document))
    .filter((entry) => passesRelevanceGates(entry.lesson, signals))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      // ADI-KNOW-03. The document bonus lets the two complementary documents lead
      // with different subjects for the same cinema: picture scale, the experience
      // and how the system fits the room in the Client Proposal; dynamic range in
      // the Technical Report. It sharpens guidance that is ALREADY responding to a
      // stated fact about this cinema, so a subject's document preference can never
      // promote a lesson this design states nothing about, and it is smaller than
      // one verified characteristic.
      const documentBonus = (entry) => (entry.relevance > 0
        ? adiSubjectDocumentBonus(entry.lesson.subject, document)
        : 0);
      const totalA = (a.score * 10)
        + (a.relevance * ADI_LANGUAGE_RELEVANCE_WEIGHT)
        + (adiLanguageLessonWeight(a.lesson.id) * 3)
        + documentBonus(a)
        + evidenceCoverageCredit(a.lesson, signals);
      const totalB = (b.score * 10)
        + (b.relevance * ADI_LANGUAGE_RELEVANCE_WEIGHT)
        + (adiLanguageLessonWeight(b.lesson.id) * 3)
        + documentBonus(b)
        + evidenceCoverageCredit(b.lesson, signals);
      return (totalB - totalA) || (stableTieRank(a.lesson.id) - stableTieRank(b.lesson.id));
    })
    .map((entry) => entry.lesson);

  // ADI-KNOW-03. Guidance that answers this project's own strongest published evidence
  // steps ahead of broader guidance on the same subject, because it states that subject
  // more specifically for this evidence and the two would otherwise spend two of the
  // three positions saying the same thing. The displaced lesson is demoted, never
  // discarded: it is still offered if the coverage lesson cannot be sent.
  const coverage = ranked.find((lesson) => evidenceCoverageCredit(lesson, signals) > 0) || null;
  if (!coverage) return { lessons: ranked, coverage_lesson_id: null };
  const limit = (ADI_LANGUAGE_SELECTION_LIMIT[document] || {}).lessons || 3;
  const contenders = ranked.slice(0, limit);
  const redundant = contenders.includes(coverage)
    ? [...contenders].reverse().find((lesson) => lesson !== coverage && lesson.subject === coverage.subject) || null
    : null;
  if (!redundant) return { lessons: ranked, coverage_lesson_id: coverage.id };
  const without = ranked.filter((lesson) => lesson !== redundant);
  return {
    lessons: [...without.slice(0, limit), redundant, ...without.slice(limit)],
    coverage_lesson_id: coverage.id,
  };
}

/** The ranked lessons alone, in the order they will be offered. */
export function selectAdiLanguageLessons({ document, sections = [], signals = null } = {}) {
  return rankAdiLanguageLessons({ document, sections, signals }).lessons;
}

/** Every permanent principle lesson id, in catalogue order. */
export const ADI_LANGUAGE_PERMANENT_LESSON_IDS = Object.freeze(
  ADI_LANGUAGE_LESSONS.filter((lesson) => lesson.permanent === true).map((lesson) => lesson.id),
);

/**
 * Fill a list of texts up to a budget, and stop cleanly at the boundary.
 *
 * A candidate that does not fit is SKIPPED, not fatal: a shorter later candidate
 * may still fit, so one long lesson can never deny the writer every remaining
 * relevant one.
 */
function withinBudget(entries, budget, limit) {
  const taken = [];
  let used = 0;
  for (const entry of entries) {
    if (taken.length >= limit) break;
    const cost = entry.text.length + 2;
    if (used + cost > budget) continue;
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
 * @param {Object|null} [input.signals] — the project's verified relevance signals
 * @returns {{version, document, subject_ids, subject_titles, lesson_ids, permanent_lesson_ids, characters, subject_characters, lesson_characters, permanent_characters, signals_used, block}}
 */
export function selectAdiLanguageGuidance({
  document = ADI_LANGUAGE_DOCUMENT.PROPOSAL,
  sections = [],
  signals = null,
  stated = {},
} = {}) {
  const resolved = ADI_LANGUAGE_BUDGET[document] ? document : ADI_LANGUAGE_DOCUMENT.PROPOSAL;
  const budget = ADI_LANGUAGE_BUDGET[resolved];
  const limit = ADI_LANGUAGE_SELECTION_LIMIT[resolved];

  const subjects = withinBudget(
    selectAdiLanguageSubjects({ document: resolved, sections, signals }).map((subject) => ({ subject, text: subjectText(subject) })),
    budget.subjects,
    limit.subjects,
  );
  // Keep subject priority and membership independent of knowledge selection.
  const knowledge = selectAdiKnowledge({ sections, signals, stated });
  const lines = [];
  if (knowledge.length) {
    for (const entry of subjects.taken) {
      if (!entry.subject.conciseLines) continue;
      const shorter = subjectText({ ...entry.subject, lines: entry.subject.conciseLines });
      subjects.used += shorter.length - entry.text.length;
      entry.text = shorter;
    }
    const header = 'ADI KNOWLEDGE. Optional background only. Use only supplied claims. Never quote these notes.';
    let available = budget.subjects - subjects.used - header.length - 2;
    for (const item of knowledge) {
      if (item.text.length + 3 > available) continue;
      lines.push(item);
      available -= item.text.length + 3;
    }
    if (lines.length) lines.unshift({ text: header });
  }
  const context = lines.map((item, i) => i ? '- ' + item.text : item.text).join('\n');
  const reserved = context ? context.length + 2 : 0;
  const rankedLessons = rankAdiLanguageLessons({ document: resolved, sections, signals });
  const lessons = withinBudget(
    rankedLessons.lessons.map((lesson) => ({ lesson, text: lessonText(lesson) })),
    budget.lessons,
    limit.lessons,
  );
  // Reported only when the reserved lesson actually fitted the ceiling.
  const coverageLessonId = lessons.taken.some((entry) => entry.lesson.id === rankedLessons.coverage_lesson_id)
    ? rankedLessons.coverage_lesson_id
    : null;

  // ADI-KNOW-03. The commercial emphasis lines are fitted into what the subject
  // budget has left AFTER the subjects and the knowledge, so the plan can never
  // displace guidance: it adds emphasis where there is room and is omitted where
  // there is not. It states no fact about the design and requires no subject to
  // appear, so nothing in the copy depends on it.
  const plan = buildCommercialPlan({ signals, document: resolved });
  const planRoom = budget.subjects - subjects.used - reserved;
  let planText = '';
  let planSubjects = [];
  for (const maxLines of [3, 2, 1]) {
    const candidate = commercialEmphasisLines(plan, { maxLines }).join('\n');
    if (candidate && candidate.length + 2 <= planRoom) {
      planText = candidate;
      planSubjects = plan.subjects.slice(0, maxLines).map((subject) => subject.id);
      break;
    }
  }

  const wantedSections = adiLanguageSections(sections);
  // ADI-KNOW-03. Each selected lesson is labelled with the section it chiefly
  // serves, but only where the task writes more than one section and the label fits
  // the remaining lesson budget. A label therefore never costs a lesson: it is
  // dropped before the guidance it would have described.
  let labelRoom = budget.lessons - lessons.used;
  const presented = lessons.taken.map(({ lesson, text }) => {
    const section = primaryLessonSection(lesson, wantedSections);
    const label = wantedSections.length > 1 && section !== 'general' ? SECTION_LABEL[section] : null;
    const suffix = label ? ` [${label}]` : '';
    if (!suffix || suffix.length > labelRoom) return { lesson, text, section };
    labelRoom -= suffix.length;
    return { lesson, text: text.replace('\n', `${suffix}\n`), section };
  });

  const subjectBlock = subjects.taken.length > 0
    ? ['--- EDITORIAL SUBJECTS THAT APPLY TO THIS TASK ---', ...subjects.taken.map((entry) => entry.text)].join('\n\n')
    : '';
  const lessonBlock = presented.length > 0
    ? ['--- EDITORIAL LESSONS FOR THIS TASK ---', ...presented.map((entry) => entry.text)].join('\n\n')
    : '';

  const block = [
    `${ADI_LANGUAGE_IDENTITY} (version ${ADI_LANGUAGE_VERSION})`,
    '',
    ADI_LANGUAGE_TEMPLATE_RULE,
    '',
    ADI_LANGUAGE_PERMANENT_PRINCIPLES,
    ...(subjectBlock ? ['', subjectBlock] : []),
    ...(planText ? ['', planText] : []),
    ...(context ? ['', context] : []),
    ...(lessonBlock ? ['', lessonBlock] : []),
    '',
  ].join('\n');

  return {
    version: ADI_LANGUAGE_VERSION,
    document: resolved,
    subject_ids: subjects.taken.map((entry) => entry.subject.id),
    subject_titles: subjects.taken.map((entry) => entry.subject.title),
    lesson_ids: lessons.taken.map((entry) => entry.lesson.id),
    lesson_sections: presented.map((entry) => ({ id: entry.lesson.id, section: entry.section })),
    coverage_lesson_id: coverageLessonId,
    permanent_lesson_ids: [...ADI_LANGUAGE_PERMANENT_LESSON_IDS],
    commercial_subjects: planSubjects,
    characters: block.length,
    subject_characters: subjects.used + reserved + (planText ? planText.length + 2 : 0),
    knowledge_ids: lines.slice(1).map(k => k.id),
    knowledge_characters: reserved,
    lesson_characters: budget.lessons - labelRoom,
    permanent_characters: ADI_LANGUAGE_PERMANENT_PRINCIPLES.length,
    signals_used: signals
      ? Object.keys(signals).filter((id) => signals[id] === true)
      : [],
    block,
  };
}

/**
 * The block a writer prompt carries. This is the one function a prompt builder
 * needs, and it is the only way ADI Language reaches a provider request.
 *
 * The sections and the project's relevance signals are read from the input the
 * writer was actually given, so a scoped Design Intent request is selected for its
 * own one section and the same call serves both writers. The input is never
 * mutated: the relevance summary is derived, read-only, and never written back.
 *
 * @param {Object} input
 * @param {boolean} [input.isDesignIntent] — true for the report Design Intent path
 * @param {Array<string>} [input.sections] — the writer sections the input carries
 * @param {Object|null} [input.input] — the writer input, for its own relevance facts
 * @returns {{block: string, selection: Object}}
 */
export function buildAdiLanguageBlock({ isDesignIntent = false, sections = [], input = null } = {}) {
  const explicit = adiLanguageSections(sections);
  const fromInput = input
    ? (Array.isArray(input.section_requirements) ? input.section_requirements : [])
      .map((entry) => entry?.section)
      .filter(Boolean)
    : [];
  const resolvedSections = explicit.length > 0 ? explicit : adiLanguageSections(fromInput);
  const relevance = input ? buildProjectRelevance(input) : { available: false, signals: {}, stated: {} };
  const selection = selectAdiLanguageGuidance({
    document: adiLanguageDocumentFor({
      isDesignIntent: isDesignIntent === true || input?.design_intent_scope != null,
    }),
    sections: resolvedSections,
    stated: relevance.stated,
    signals: relevance.available ? relevance.signals : null,
  });
  return { block: selection.block, selection, relevance };
}

export default selectAdiLanguageGuidance;