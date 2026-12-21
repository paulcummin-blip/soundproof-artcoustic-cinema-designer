/**
 * commercialSubjects.js (shared)
 * ------------------------------
 * ADI-KNOW-03. WHICH COMMERCIALLY INTERESTING SUBJECTS THIS DESIGN OFFERS, and
 * which document is the natural home for each one.
 *
 * WHY IT EXISTS. The Technical Report and the Client Proposal describe the same
 * cinema to the same customer, and they have different editorial jobs. The report
 * has to carry the engineering credibility, the design reasoning and the product
 * rationale; the proposal has to carry the customer's brief, the experience of
 * watching a film in the finished room and the value of the investment. Until now
 * the writer was told which sections to write and which guidance applied to them,
 * and nothing told it which of this design's own achievements were worth leading
 * with, or which document should lead with them.
 *
 * WHAT IT IS. A deterministic, read-only plan built from facts the writer was
 * already given: the verified relevance signals of the frozen evidence and the
 * approved brief. Every subject here is available only where the design states a
 * fact that qualifies it, so a compact cinema is never told to explain an
 * exceptional bass result, and a single subwoofer is never told to explain a
 * distributed array.
 *
 * WHAT IT IS NOT.
 *   - It is not a claim engine. A subject is a subject, never a statement: the
 *     writer still has to ground every sentence in the allowed claims, and the
 *     claim validator stays authoritative.
 *   - It is not a second commercial authority. Which observations are eligible is
 *     REPORT-07D.3's and PROPOSAL-05's; this only distributes editorial emphasis
 *     between two documents that already have it.
 *   - It is not a requirement. A subject that does not fit the copy is left out,
 *     and the prompt says so.
 *   - It adds no provider request, no generation stage and no writer input field.
 *
 * Written without an em dash, because its text reaches the writer prompt.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/** Where a subject is best developed. */
export const ADI_COMMERCIAL_EMPHASIS = Object.freeze({
  BOTH: 'both',
  REPORT: 'report',
  PROPOSAL: 'proposal',
});

const BOTH = ADI_COMMERCIAL_EMPHASIS.BOTH;
const REPORT = ADI_COMMERCIAL_EMPHASIS.REPORT;
const PROPOSAL = ADI_COMMERCIAL_EMPHASIS.PROPOSAL;

/** How each emphasis is named to a writer. */
const EMPHASIS_LABEL = Object.freeze({
  [BOTH]: 'both documents',
  [REPORT]: 'Technical Report first',
  [PROPOSAL]: 'Client Proposal first',
});

/**
 * THE COMMERCIAL SUBJECTS.
 *
 *   id        stable reference
 *   title     the subject as a writer reads it
 *   emphasis  where it is best developed; BOTH means either document may lead
 *   weight    how central the subject is when it qualifies
 *   signals   the verified facts that make the subject available. A subject with
 *             no signals is a core subject and is always available.
 *   statement the editorial direction, stated once and carrying no fact
 */
export const ADI_COMMERCIAL_SUBJECTS = Object.freeze([
  {
    id: 'cinema_experience',
    title: 'The cinema experience',
    emphasis: BOTH,
    weight: 1,
    signals: [],
    statement: 'say what this room is for and what watching a film in it will be like.',
  },
  {
    id: 'picture_scale',
    title: 'Picture scale',
    emphasis: PROPOSAL,
    weight: 2,
    signals: ['large_screen', 'front_projection_screen'],
    statement: 'explain the scale of the picture from where the audience sits.',
  },
  {
    id: 'dialogue_clarity',
    title: 'Dialogue and the picture',
    emphasis: BOTH,
    weight: 3,
    signals: ['dialogue_priority', 'front_stage_behind_screen', 'identical_screen_speakers'],
    statement: 'explain how voices reach the seats and stay with the face on screen.',
  },
  {
    id: 'spatial_resolution',
    title: 'Sound around and above',
    emphasis: BOTH,
    weight: 3,
    signals: ['strong_spatial_resolution', 'additional_equipment'],
    statement: 'explain where sound can travel around and above the seating.',
  },
  {
    id: 'dynamic_range',
    title: 'Dynamic range',
    emphasis: REPORT,
    weight: 2,
    signals: ['strong_dynamic_range', 'output_demand'],
    statement: 'explain the contrast between a quiet scene and a demanding one.',
  },
  {
    id: 'bass_consistency',
    title: 'Bass consistency',
    emphasis: BOTH,
    weight: 3,
    signals: ['exceptional_bass_consistency', 'front_rear_subwoofers', 'bass_priority', 'multiple_subwoofers'],
    statement: 'explain what consistent bass across the seats means here.',
  },
  {
    id: 'bass_output_extension',
    title: 'Bass output and extension',
    emphasis: REPORT,
    weight: 2,
    signals: ['strong_bass_output', 'published_output_assessment'],
    statement: 'keep how loud the bass is and how deep it reaches as two answers.',
  },
  {
    id: 'product_selection',
    title: 'Why these models',
    emphasis: BOTH,
    weight: 2,
    signals: ['specification_scalability', 'different_sizes_across_roles', 'array_model_specified', 'long_listening_distance'],
    statement: 'explain why the models specified suit this room, and never that a larger model is the better one.',
  },
  {
    id: 'architectural_integration',
    title: 'Fitting the room',
    emphasis: PROPOSAL,
    weight: 3,
    signals: ['architectural_priority', 'compact_room'],
    statement: 'explain how the system fits the room and the interior.',
  },
  {
    id: 'shared_audience',
    title: 'Watching together',
    emphasis: PROPOSAL,
    weight: 2,
    signals: ['family_shared_use', 'multiple_seating_rows'],
    statement: 'explain the decisions that serve everyone watching together.',
  },
  {
    id: 'engineering_credibility',
    title: 'Engineering credibility',
    emphasis: REPORT,
    weight: 2,
    signals: ['notable_strength', 'published_output_assessment'],
    statement: 'let the published results carry the engineering credibility.',
  },
]);

/** Every subject id, for the audit and the tests. */
export const ADI_COMMERCIAL_SUBJECT_IDS = Object.freeze(
  ADI_COMMERCIAL_SUBJECTS.map((subject) => subject.id),
);

/**
 * WHICH DOCUMENT LEADS WITH AN EDITORIAL SUBJECT. ADI-KNOW-03.
 *
 * The sixteen editorial subjects of ADI Language are not equally at home in both
 * documents. Picture scale, the experience of watching a film and how the system
 * fits the room are what a client reads a proposal for; dynamic range is where the
 * Technical Report states the engineering credibility that supports the rest. The
 * other twelve belong to either document.
 *
 * This is a weighting, never a rule: a lesson on a proposal-led subject is still
 * offered to the report where the section and the evidence make it relevant, and
 * nothing is ever withheld because of it. It exists so that the same cinema, read
 * for two different purposes, does not receive the same emphasis twice.
 */
export const ADI_SUBJECT_DOCUMENT_EMPHASIS = Object.freeze({
  '01': BOTH,
  '02': PROPOSAL,
  '03': PROPOSAL,
  '04': BOTH,
  '05': BOTH,
  '06': BOTH,
  '07': REPORT,
  '08': BOTH,
  '09': BOTH,
  '10': BOTH,
  '11': PROPOSAL,
  '12': BOTH,
  '13': PROPOSAL,
  '14': BOTH,
  '15': BOTH,
  '16': BOTH,
});

/** How much a lesson whose subject leads in this document is worth. */
export const ADI_SUBJECT_DOCUMENT_EMPHASIS_WEIGHT = 12;

/**
 * The document bonus one editorial subject carries, or 0.
 *
 * @param {string} subjectId
 * @param {string} document — 'proposal' or 'report_design_intent'
 */
export function adiSubjectDocumentBonus(subjectId, document) {
  const emphasis = ADI_SUBJECT_DOCUMENT_EMPHASIS[String(subjectId || '')];
  if (!emphasis || emphasis === BOTH) return 0;
  return emphasis === documentRole(document) ? ADI_SUBJECT_DOCUMENT_EMPHASIS_WEIGHT : 0;
}

/**
 * A recorded customer priority or an exceptional published result says more about
 * what this copy should be good at than a structural count does, so a subject it
 * qualifies is worth more than one qualified by a count.
 */
const PRIORITY_SIGNALS = Object.freeze([
  'dialogue_priority',
  'family_shared_use',
  'architectural_priority',
  'bass_priority',
  'recorded_customer_priority',
  'exceptional_bass_consistency',
  'modest_evidence',
]);

/** How much a subject's emphasis matching this document is worth. */
export const ADI_COMMERCIAL_EMPHASIS_WEIGHT = 4;

/** A stable, order-independent tie rank derived from a subject's own id. */
function stableRank(id) {
  const text = String(id || '');
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** The emphasis role of a document. */
function documentRole(document) {
  return document === 'report_design_intent'
    ? ADI_COMMERCIAL_EMPHASIS.REPORT
    : ADI_COMMERCIAL_EMPHASIS.PROPOSAL;
}

/**
 * Build the commercial plan for one writer input.
 *
 * @param {Object} input
 * @param {Object|null} input.signals — the verified relevance signals
 * @param {string} [input.document] — the document the plan is built for
 * @returns {{available: boolean, document: string, subjects: Array<Object>}}
 */
export function buildCommercialPlan({ signals = null, document = 'proposal' } = {}) {
  const role = documentRole(document);
  if (!signals) return { available: false, document, subjects: [] };

  const subjects = [];
  for (const subject of ADI_COMMERCIAL_SUBJECTS) {
    const matched = subject.signals.filter((id) => signals[id] === true);
    // A core subject is always available. Every other subject needs a stated fact:
    // a design that does not state one is never told to explain it.
    if (subject.signals.length > 0 && matched.length === 0) continue;
    const evidence = matched.reduce(
      (total, id) => total + (PRIORITY_SIGNALS.includes(id) ? 3 : 1),
      0,
    );
    const emphasisBonus = subject.emphasis === role
      ? ADI_COMMERCIAL_EMPHASIS_WEIGHT
      : subject.emphasis === BOTH
        ? ADI_COMMERCIAL_EMPHASIS_WEIGHT - 1
        : 0;
    subjects.push({
      id: subject.id,
      title: subject.title,
      emphasis: subject.emphasis,
      emphasis_label: EMPHASIS_LABEL[subject.emphasis],
      statement: subject.statement,
      matched,
      score: evidence + subject.weight + emphasisBonus,
    });
  }

  subjects.sort((a, b) => (b.score - a.score) || (stableRank(a.id) - stableRank(b.id)));
  return { available: subjects.length > 0, document, subjects };
}

/**
 * The plan as the few lines a writer reads.
 *
 * Deliberately short: the plan distributes emphasis, and it must never become a
 * second instruction set. It states no fact about the design, carries no figure
 * and requires no subject to appear.
 *
 * @param {Object} plan — buildCommercialPlan output
 * @param {Object} [options]
 * @param {number} [options.maxLines]
 * @returns {Array<string>}
 */
export function commercialEmphasisLines(plan, { maxLines = 3 } = {}) {
  if (!plan || plan.available !== true) return [];
  const chosen = plan.subjects.slice(0, maxLines);
  if (chosen.length === 0) return [];
  return [
    '--- COMMERCIAL EMPHASIS ---',
    'Emphasis only: it authorises no claim, and no subject must appear.',
    ...chosen.map((subject) => `- ${subject.title} (${subject.emphasis_label}): ${subject.statement}`),
  ];
}

export default buildCommercialPlan;