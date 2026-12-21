/**
 * ADI Language (shared)
 * ---------------------
 * Sound Proof's single shared editorial authority for intelligent customer-facing
 * text.
 *
 * One identity, sixteen editorial subjects and a cumulative catalogue of approved
 * editorial lessons, selected per writing task and sent to the existing proposal
 * and Design Intent writers. It governs HOW eligible observations are expressed.
 *
 * It never decides what is true (ADI Engineering Evidence) and never decides what
 * is worth saying (ADI Commercial Intelligence, which REPORT-07D.3's eligibility
 * rules and PROPOSAL-05's strength selection own).
 *
 * The human-readable reference is docs/ADI_LANGUAGE.md.
 */

export {
  ADI_LANGUAGE_AUTHORITY,
  ADI_LANGUAGE_IDENTITY,
  ADI_LANGUAGE_PERMANENT_PRINCIPLES,
  ADI_LANGUAGE_TEMPLATE_RULE,
  ADI_LANGUAGE_VERSION,
} from './adiLanguageIdentity.js';

export {
  ADI_ARRAY_MODEL_KEYS,
  ADI_ARRAY_MODELS,
  ADI_EVIDENCE_CLASSIFICATION_SIGNALS,
  ADI_PRIORITY_RELEVANCE_SIGNALS,
  ADI_RELEVANCE_SIGNAL_IDS,
  buildProjectRelevance,
} from './projectRelevance.js';

// ADI-KNOW-03. The commercial subject plan: which of this design's own achievements
// are worth leading with, and which document leads with each one.
export {
  ADI_COMMERCIAL_EMPHASIS,
  ADI_COMMERCIAL_EMPHASIS_WEIGHT,
  ADI_COMMERCIAL_SUBJECT_IDS,
  ADI_COMMERCIAL_SUBJECTS,
  ADI_SUBJECT_DOCUMENT_EMPHASIS,
  ADI_SUBJECT_DOCUMENT_EMPHASIS_WEIGHT,
  adiSubjectDocumentBonus,
  buildCommercialPlan,
  commercialEmphasisLines,
} from './commercialSubjects.js';

export {
  ADI_LANGUAGE_SUBJECT_IDS,
  ADI_LANGUAGE_SUBJECTS,
  adiLanguageSubject,
} from './adiLanguageSubjects.js';

export {
  ADI_LANGUAGE_LESSON_IDS,
  ADI_LANGUAGE_LESSON_WEIGHTS,
  ADI_LANGUAGE_LESSONS,
  ADI_LANGUAGE_SELECTABLE_STATUSES,
  adiLanguageLesson,
  adiLanguageLessonWeight,
  isSelectableLesson,
} from './adiLanguageLessons.js';

export {
  ADI_LANGUAGE_BUDGET,
  ADI_LANGUAGE_DOCUMENT,
  ADI_LANGUAGE_PERMANENT_LESSON_IDS,
  ADI_LANGUAGE_RELEVANCE_WEIGHT,
  ADI_LANGUAGE_SELECTION_LIMIT,
  adiLanguageDocumentFor,
  adiLanguageSections,
  buildAdiLanguageBlock,
  rankAdiLanguageLessons,
  selectAdiLanguageGuidance,
  selectAdiLanguageLessons,
  selectAdiLanguageSubjects,
  stableTieRank,
} from './selectAdiLanguageGuidance.js';