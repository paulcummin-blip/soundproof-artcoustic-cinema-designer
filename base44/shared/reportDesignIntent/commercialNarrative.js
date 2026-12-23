/**
 * commercialNarrative.js (shared, PROJECT REPORT ONLY)
 * ----------------------------------------------------
 * ADI-LANG-02. THE SIX COMMERCIAL SECTIONS OF THE TECHNICAL REPORT, written
 * together in ONE existing writer request.
 *
 * The report has always carried commercial copy, but only the Design Intent was
 * written by ADI: the three pillar observations were pre-authored paragraphs
 * selected from a library, and the System & Products and subwoofer explanations
 * were assembled sentences. This module states the sections the report now asks
 * ADI to write as one coordinated narrative, and the brief each one is written
 * to.
 *
 * WHAT IS NOT NEW HERE:
 *   - no second provider call: all six sections travel in the one writer input the
 *     Design Intent request already builds, and are returned in the one draft;
 *   - no second writing authority: the shared Sound Proof writing authority, the
 *     ADI Language block and the ADI Knowledge selection are the same ones;
 *   - no second evidence path: every section cites the same frozen pack's claims;
 *   - no planning stage: the writer is told what each section is for and decides
 *     how to distribute the story, exactly as it does for a proposal.
 *
 * WHY THE BRIEFS ARE CONTENT BRIEFS. Each section is told what it explains and
 * what it must never claim, and is left to organise its own sentences. The
 * pre-authored report paragraphs no longer dictate the normal generated wording;
 * they remain the deterministic fallback where no accepted narrative exists.
 *
 * THE THREE PILLARS KEEP THEIR REPORT-07D.3 AUTHORITY. Their briefs restate the
 * eligibility rule the validator already enforces: a claim is supported only by
 * the specific result or verified design fact that establishes its own subject,
 * P17 is coverage and never tonal equivalence, and a maximum-output figure is
 * never evidence of quiet detail. The brief narrows what may be said; it never
 * widens it.
 *
 * REPORT-08E IS PRESERVED. The subwoofer brief forbids describing the difference
 * between the target and the predicted post-EQ capability as unused playback
 * headroom, spare output or an EQ allowance, and the report's own permanent
 * protections are untouched.
 *
 * THE DESIGN INTENT KEEPS THE REPORT'S OWN BRIEF (ADI-LANG-02, item 1). Its
 * requirement is the accepted report-only brief in designIntentBrief.js, not the
 * Client Proposal's `decision_summary` requirement: the proposal's text speaks of
 * a proposal and of a Design Overview section the report does not have, and it
 * invites a recommendation opening the report's own brief forbids. The report
 * brief is therefore carried whole, and only the coordinated conciseness rule is
 * appended to it. No original editorial protection is dropped or weakened.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { DESIGN_INTENT_REQUIREMENT, DESIGN_INTENT_TARGET_WORDS } from './designIntentBrief.js';

/** Identifies this coordinated-narrative revision without touching stored records. */
export const COMMERCIAL_NARRATIVE_VERSION = 'report-commercial-narrative-2026-12-21';

/** The Design Intent's own section id, kept so stored narratives stay readable. */
export const DESIGN_INTENT_SECTION = 'decision_summary';

/** The two sections the Technical Report asks for and the Client Proposal never does. */
export const REPORT_ONLY_SECTION_IDS = Object.freeze(['system_products', 'subwoofer_system']);

/**
 * THE SIX SECTIONS, in the order the report reads them.
 *
 * `section` is the writer section id. `label` is the heading the designer sees in
 * the review panel and the name used in every record. `optional` means the
 * section is legitimately empty when this design has no eligible observation: it
 * is then omitted from the document rather than filled with praise.
 *
 * WHERE THE BUDGETS COME FROM (ADI-LANG-02, page capacity). The first revision
 * assigned these numbers during implementation; they are now derived from the
 * space each section's page actually has, measured in millimetres by
 * src/test/reportPageWordBudget.mjs from the printing components themselves.
 *
 *   - THE THREE PILLARS SHARE ONE PAGE with the parameter rows and the RP22
 *     Performance Overview. That page is a print FLOW, not a fixed box: it is
 *     marked data-print-flow, so when a composition does not fit, the existing
 *     REPORT-05B continuation authority moves WHOLE sections to a continuation
 *     page, repeating the page heading and never shrinking, clipping or
 *     splitting anything. A pillar is one section, so a pillar's heading, its
 *     results and its observation always travel together.
 *   - A PILLAR'S HARD LIMIT IS THE PAGE CAPACITY OF THE LIGHTEST COMPOSITION.
 *     With one stated parameter per pillar — the shortest design this page ever
 *     prints — 103.8 mm is left for the three observations, which is 34.6 mm and
 *     therefore 75 words each. 75 is the hard limit for that reason: at the hard
 *     limit the lightest composition still prints on ONE page, so the writer can
 *     never add a page to a short design by writing more. A heavier composition
 *     (two or three stated parameters per pillar, or seat-scoped rows whose pills
 *     wrap) leaves less room than the observations need; the page then continues
 *     and carries its sections over whole. Nothing is dropped, and no eligible
 *     observation is suppressed to save a page.
 *   - THE DESIGN INTENT KEEPS ITS 200 WORD LIMIT, which is the limit the
 *     single-section Design Intent was already written and accepted to, and its
 *     page has always carried it.
 *   - SYSTEM & PRODUCTS and THE SUBWOOFER SYSTEM each share their page with a
 *     schedule, a viewing-geometry table or the P14 and P18 assessments. Both are
 *     set close to the copy those pages already print today (about 60 to 70
 *     words), because that is the length those pages are composed for.
 *
 * The targets are GUIDANCE, NOT QUOTAS: see COMMERCIAL_CONCISENESS_RULE. The hard
 * limits are the page protection and are not negotiable.
 */
export const COMMERCIAL_SECTIONS = Object.freeze([
  {
    section: DESIGN_INTENT_SECTION,
    key: 'design_intent',
    label: 'Design Intent',
    target: DESIGN_INTENT_TARGET_WORDS,
    word_limit: 200,
    optional: false,
  },
  {
    section: 'spatial_resolution',
    key: 'spatial_resolution',
    label: 'Spatial Resolution',
    target: '45 to 70',
    word_limit: 75,
    optional: true,
  },
  {
    section: 'dynamic_range',
    key: 'dynamic_range',
    label: 'Dynamic Range',
    target: '45 to 70',
    word_limit: 75,
    optional: true,
  },
  {
    section: 'timbre_matching',
    key: 'timbre_matching',
    label: 'Timbre Matching',
    target: '45 to 70',
    word_limit: 75,
    optional: true,
  },
  {
    section: 'system_products',
    key: 'system_products',
    label: 'System & Products',
    target: '50 to 80',
    word_limit: 110,
    optional: true,
  },
  {
    section: 'subwoofer_system',
    key: 'subwoofer_system',
    label: 'The Subwoofer System',
    target: '55 to 85',
    word_limit: 110,
    optional: true,
  },
]);

/** Every commercial section id, in reading order. */
export const COMMERCIAL_SECTION_IDS = Object.freeze(COMMERCIAL_SECTIONS.map((entry) => entry.section));

/** One section definition by writer id, or null. */
export function commercialSection(sectionId) {
  return COMMERCIAL_SECTIONS.find((entry) => entry.section === sectionId) || null;
}

/** One section definition by record key, or null. */
export function commercialSectionByKey(key) {
  return COMMERCIAL_SECTIONS.find((entry) => entry.key === key) || null;
}

/**
 * THE COORDINATION RULE: stated once, beside the six sections, because it is the
 * whole point of writing them together.
 */
export const COMMERCIAL_COORDINATION_RULE = [
  'THESE SIX SECTIONS ARE ONE DOCUMENT, WRITTEN TOGETHER. You are given all six at once so you can decide which section carries which story before you write any of them.',
  'Allocate each commercially interesting observation to the section whose subject it actually is, and explain it there once. A significant achievement may be introduced briefly in the Design Intent and explained properly in its own section; it is never explained twice. The same product reason, client benefit, illustrative example or engineering result does not reappear in two sections, and no sentence of ten or more words is repeated.',
  'Do not open the sections on the same sentence shape, and do not introduce a section with a generic definition of its subject. Six sections that each begin "The ..." and each close on a benefit are six paragraphs, not a document.',
  'Where this design genuinely achieves something impressive in a section\'s own subject, say so plainly and move on. Do not manufacture a limitation, a compromise or a negative comparison to sound balanced, and do not add praise a section has no evidence for.',
  'Every section must cite the claim IDs that establish what it says. A section with no eligible observation for this design is returned with an EMPTY text string and an empty claim_ids list: it is then left out of the document entirely. Never write a sentence announcing that no strength was found, and never fill an empty section with general praise.',
  'The Client Proposal is a separate document written for its own purpose from the same evidence. Do not write a proposal, do not summarise the report, and do not explain the assessment, the software or the writing process.',
].join(' ');

/**
 * CONCISENESS. The word targets are guidance for how much room a section has, not
 * a length to be filled. A commercially useful observation can be complete in
 * forty words, and a section that has said what it needs to say stops there.
 */
export const COMMERCIAL_CONCISENESS_RULE = [
  'WORD TARGETS ARE GUIDANCE, NOT QUOTAS. Each section is given a target range because that is roughly how much room it has on the page; it is not a length to be filled.',
  'Write the observation and stop. Where the engineering explanation is already complete in forty words, forty words is the right answer: a short, complete section is better than a padded one, and a section is never extended to reach the bottom of its range.',
  'Do not pad with a restatement of the section\'s own opening, a second example making the same point, a generic closing sentence about the cinema experience, or praise the evidence does not carry. The hard maximum is a page protection and is never approached deliberately.',
].join(' ');

/**
 * The report-only scope block, read where the writer reads its contract. It
 * replaces the single-section scope rule the Design Intent request used.
 */
export const COMMERCIAL_NARRATIVE_SCOPE_RULE = [
  'In all six sections leave P14 output figures, targets and numerical margins to the assessment. Never sell the difference as spare capacity. Explain only supported listening benefits and preserve material limitations.',
  'This is the Technical Report commercial narrative: six sections of one engineering document, requested and returned together.',
  'Return all six section IDs. Where a section has no eligible observation for this design, return it with an empty text string.',
  'The published technical results, the parameter assessments, the schedules, the drawings and the graphs are written by the report itself and are not yours to restate: these six sections explain the design, they do not evidence it.',
].join(' ');

/* ─────────────────────────── THE SIX BRIEFS ─────────────────────────── */

/**
 * A. Design Intent — the report's own accepted brief, imported above.
 *
 * There is deliberately no second brief for this section here. DESIGN_INTENT_REQUIREMENT
 * already states the purpose the block serves, the project facts it is written from,
 * the plain register, the words it never uses, the length it may run to and every
 * factual protection the report has accumulated. A second, shorter brief beside it
 * would either repeat it or, worse, contradict it: an earlier draft of this file
 * asked the writer to lead with "the reason for the recommendation", which the
 * report's own brief forbids as an opening. One authority, quoted whole.
 */

/** B. Spatial Resolution. */
const SPATIAL_RESOLUTION_REPORT_BRIEF = [
  'Where specified, give the surround and overhead models a sentence each. Explain how their positions serve a film pan around or above the seats. Attribute angular spacing to layout alone.',
  'THE SPATIAL RESOLUTION section explains the commercially interesting contribution of the loudspeaker layout this design actually has: the screen soundstage, any front wides, the surrounds, the rear surrounds and the overhead allocation, where the design specifies them.',
  'Relate the arrangement to the way a film soundtrack builds its environment and places sound around the audience, and explain the benefit of the additional channels this design genuinely has. Never infer precision from a channel count, and never reuse the stock aircraft, rain or passing-car example: explain this layout in this room.',
  'This section is placement and what it gives the listener. The picture, the seating distance and the viewing angles belong to the design description, and the tonal and dynamic subjects have their own sections.',
].join(' ');

/** C. Dynamic Range. */
const DYNAMIC_RANGE_REPORT_BRIEF = [
  'Give the screen model and the non-screen models separate, self-contained sentences. Name each selected model alongside a practical reason for its choice at the listening position. Keep graded results separate and use only verified product features.',
  'THE DYNAMIC RANGE section explains the ability of the specified system to reproduce the contrasts, transients, scale and impact of film sound, using the strongest published output evidence this design has and the contribution of the products that carry it.',
  'Do not reduce the section to a comparison of maximum SPL figures between loudspeaker groups, and never infer quiet-detail performance from maximum output: the quiet end is described as the design\'s aim, and the demanding end is what the capability evidence establishes.',
  'The subwoofer system has its own section, so do not repeat the detailed bass explanation here. A limitation that genuinely matters to this customer is stated once, plainly, in proportion.',
].join(' ');

/** D. Timbre Matching. */
const TIMBRE_MATCHING_REPORT_BRIEF = [
  'THE TIMBRE MATCHING section explains the supported design decisions and achievements that contribute to consistent reproduction: matching loudspeaker configurations, relevant coverage, extension and consistency evidence, each at the scope its own result covers.',
  'P17 IS COVERAGE EVIDENCE AND NEVER TONAL EQUIVALENCE: it establishes that the intended listening area is covered, not that different loudspeakers sound the same. Never claim that different loudspeakers sound identical, and never state that a voice keeps an identical character as it passes between channels, unless an authority in the evidence says so.',
  'Choose the most meaningful eligible observation for this design. Do not automatically repeat the identical screen loudspeakers whenever the schedule happens to show them: that is a configuration fact, and it earns a place only where it is the strongest thing this design has to say about consistency.',
].join(' ');

/** E. System & Products. */
const SYSTEM_PRODUCTS_REPORT_BRIEF = [
  'Explain one specific choice in this room. Where the screen model and P12 are published, relate the specified loudspeakers to predicted screen-channel output at the reference seat. Mention listening distance only when recorded. An array describes the design and does not guarantee a grade. Preserve shortfalls. For seating results quote verified group minima as Primary Seats — no lower than Level X and Secondary Seats — no lower than Level Y only for fully assessed groups.',
  'THE SYSTEM & PRODUCTS section explains why these particular Artcoustic products were specified for this cinema. The schedule above it already states the models and quantities, so this section explains the thinking behind those choices and why they are worth having.',
  'Consider only what this design\'s own evidence supports: the screen size and listening distance, the required output, the loudspeaker roles, the scalability of the Artcoustic range, sensitivity and amplification, verified array technology, the physical installation and architectural integration, and the customer priorities the brief records.',
  'Recognise the benefits of an approved array model only where that model is specified and the evidence supports the benefit; describe a non-array product positively on its own merits. Never suggest that a larger or more expensive product is automatically preferable, never repeat the schedule as prose, and never manufacture a product-specific reason the evidence does not establish.',
].join(' ');

/** F. The Subwoofer System. */
const SUBWOOFER_SYSTEM_REPORT_BRIEF = [
  'THE SUBWOOFER SYSTEM section explains the reasons behind this particular subwoofer specification, quantity and deployment, and what the client gains from it.',
  'Draw on the eligible relationships this design actually has: the product selection, output capability, equalisation requirements, extension, room behaviour, front and rear deployment, multiple subwoofer positions, the target response, and consistency across the assessed seating. Use the approved equalisation principles where they apply, and where it helps, introduce the significance of the response graphs that follow.',
  'Do not repeat the P14 and P18 assessment figures: the assessment states them in full beside this section. THE REPORT-08E PROTECTION IS ABSOLUTE: the difference between the target and the predicted post-EQ capability is never described as guaranteed unused playback headroom, spare output, a reserve to draw on or a numerical EQ allowance. Do not introduce sixth-order bandpass terminology.',
].join(' ');

/** The report brief for one commercial section, or null. */
export function commercialSectionBrief(sectionId) {
  switch (sectionId) {
    case DESIGN_INTENT_SECTION: return DESIGN_INTENT_REQUIREMENT;
    case 'spatial_resolution': return SPATIAL_RESOLUTION_REPORT_BRIEF;
    case 'dynamic_range': return DYNAMIC_RANGE_REPORT_BRIEF;
    case 'timbre_matching': return TIMBRE_MATCHING_REPORT_BRIEF;
    case 'system_products': return SYSTEM_PRODUCTS_REPORT_BRIEF;
    case 'subwoofer_system': return SUBWOOFER_SYSTEM_REPORT_BRIEF;
    default: return null;
  }
}

/**
 * The section requirements the report writer is given: the contract's own entry
 * for each section (so the grounding rule, the label and the section identity are
 * the contract's), with this report's brief, word limit and optionality in place
 * of the proposal's.
 *
 * A section the contract does not carry is still stated here, from the catalogue
 * above, because the validator reads the section set from the input the writer
 * was given.
 *
 * @param {Array<Object>} contractSections — writer section requirements
 * @returns {Array<Object>}
 */
export function commercialSectionRequirements(contractSections = []) {
  const listed = Array.isArray(contractSections) ? contractSections : [];
  return COMMERCIAL_SECTIONS.map((entry) => {
    const contract = listed.find((row) => row?.section === entry.section) || null;
    const designIntent = entry.section === DESIGN_INTENT_SECTION;
    const brief = commercialSectionBrief(entry.section);
    return {
      ...(contract || {}),
      section: entry.section,
      title: contract?.title || entry.label,
      // The Design Intent carries the report's own brief and the coordinated
      // conciseness rule, and never the Client Proposal's decision_summary
      // requirement: that text is written for a proposal and would conflict with
      // the report brief it would sit beside.
      requirement: [brief, COMMERCIAL_CONCISENESS_RULE, designIntent ? null : contract?.requirement]
        .filter(Boolean).join(' '),
      word_limit: entry.word_limit,
      target_words: entry.target,
      optional: entry.optional,
      requires_grounding: true,
    };
  });
}

/**
 * The commercial narrative a saved record carries, in canonical shape.
 *
 * A record written before this existed carries one `text`: that is the Design
 * Intent, and it is read as such. A record written under this revision carries
 * `sections`, keyed by record key. Nothing is inferred, nothing is regenerated
 * and no missing section is filled from anywhere.
 *
 * @param {Object|null} record — the saved narrative record
 * @returns {{ available: boolean, sections: Object, designIntent: string|null }}
 */
export function readCommercialNarrative(record) {
  const empty = { available: false, sections: {}, designIntent: null };
  if (!record || typeof record !== 'object' || Array.isArray(record)) return empty;
  const stored = (record.sections && typeof record.sections === 'object' && !Array.isArray(record.sections))
    ? record.sections
    : null;
  const sections = {};
  for (const entry of COMMERCIAL_SECTIONS) {
    const value = stored ? stored[entry.key] : null;
    const text = typeof value === 'string' ? value.trim() : '';
    if (text) sections[entry.key] = text;
  }
  const legacy = typeof record.text === 'string' ? record.text.trim() : '';
  if (!sections.design_intent && legacy) sections.design_intent = legacy;
  const designIntent = sections.design_intent || null;
  return {
    available: Object.keys(sections).length > 0,
    sections,
    designIntent,
  };
}

/**
 * The sections a validated draft carries, keyed by record key.
 *
 * Empty text is a legitimate answer for an optional section: it is left out
 * entirely, so the document omits the observation rather than announcing that
 * none was found.
 *
 * @param {Object|null} draft — the validated draft
 * @returns {{ sections: Object, returned: Array<string> }}
 */
export function commercialSectionsFromDraft(draft) {
  const listed = Array.isArray(draft?.sections) ? draft.sections : [];
  const sections = {};
  const returned = [];
  for (const entry of COMMERCIAL_SECTIONS) {
    const row = listed.find((item) => item?.section === entry.section) || null;
    if (!row) continue;
    returned.push(entry.section);
    const text = typeof row.text === 'string' ? row.text.trim() : '';
    if (text) sections[entry.key] = text;
  }
  return { sections, returned };
}

/**
 * THE SECTIONS THE WRITER DID NOT RETURN AT ALL.
 *
 * This distinguishes the two things an apparently short draft can mean, and they
 * are not the same:
 *
 *   - a section PRESENT with empty text is a legitimate omission: this design has
 *     no eligible observation for it, and the document leaves it out;
 *   - a section ABSENT from the response is a response that stopped early. Every
 *     section id is requested together and every one is answered, even when the
 *     answer is empty, so a missing id means the draft is incomplete.
 *
 * An incomplete draft is never accepted as a complete narrative, and it never
 * replaces wording the designer already accepted.
 *
 * @param {Object|null} draft — the draft the writer returned
 * @returns {Array<string>} the requested section ids the draft does not carry
 */
export function missingCommercialSections(draft) {
  const listed = Array.isArray(draft?.sections) ? draft.sections : [];
  const present = new Set(listed.map((row) => row?.section).filter(Boolean));
  return COMMERCIAL_SECTION_IDS.filter((id) => !present.has(id));
}

/**
 * The record's section map, with the Design Intent always present: an accepted
 * narrative that carries no Design Intent is not a narrative this report can
 * show, and the runner refuses it before this is called.
 */
export function commercialSectionsForRecord(sections = {}) {
  const out = {};
  for (const entry of COMMERCIAL_SECTIONS) {
    const text = typeof sections?.[entry.key] === 'string' ? sections[entry.key].trim() : '';
    if (text) out[entry.key] = text;
  }
  return out;
}

export default COMMERCIAL_SECTIONS;