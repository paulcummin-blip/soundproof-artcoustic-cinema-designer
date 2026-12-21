/**
 * writerContractSchema.js (shared)
 * ---------------------------------
 * THE PHASE 2 WRITER CONTRACT.
 *
 * A proposal writer is given the frozen proposal evidence pack (Phase 1) and
 * this contract, and nothing else. The contract is versioned, so a draft can
 * always be traced to the exact agreement it was written against. It names:
 *
 *   - the ten sections a draft must return, and the word limit each one holds
 *     (the tenth, presented_options, is filled only where the pack supplies
 *     option guidance and is returned empty where it supplies none);
 *   - the writing rules the writer is held to;
 *   - the exact JSON shape returned, and the claim-ID grounding rule;
 *   - every reason a returned draft is rejected.
 *
 * Nothing here writes prose and nothing here calculates. It is the vocabulary of
 * the agreement, and it is deliberately small enough to read in one sitting.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/**
 * The contract generation. A draft is only read against the revision it cites.
 *
 * Bumped to 2 when the contract gained the presented_options section, so the
 * client-facing copy a comparison page carries is written and validated by the
 * same authority as the rest of the document. The nine earlier sections, their
 * word limits and the grounding rule are unchanged, so a draft filed under
 * generation 1 is still read against generation 1: the validator reads the
 * section set from the input it is given, never from this constant, and a
 * historical generation is never rewritten.
 */
export const WRITER_CONTRACT_VERSION = 2;

/**
 * The writer prompt generation this contract is issued with.
 *
 * Bumped to 2 when the writing authority gained the proposal sales authority and
 * the authority began to be carried as one block, to 3 when the pack began to
 * carry scoped seat-group claims and the writer gained the rule that governs
 * them, and to 4 when the proposal stage became strength-led: the copy now states
 * the strongest supported results positively, keeps every claim inside its own
 * scope, and carries no design-stage corrective commentary. A generation before
 * and after any of those changes must stay distinguishable in the append-only
 * audit history, so every new record stores this version. A historical record
 * keeps the version it was filed under and is never rewritten.
 *
 * Bumped to 6 when the sales authority gained the rule that a capability is
 * always finished by the experience it creates, the rule for the one result where
 * the lower-priced option leads, the ban on repeating a phrase between sections,
 * and the instruction to use the pack's scoped claims rather than leave them
 * unused; and when the blocked-area reading stopped treating the layer words a
 * capability belongs to ("screen headroom", "front stage headroom") as a claim
 * that the area itself changed.
 *
 * The contract version is deliberately NOT bumped: the sections, the word limits
 * and the claim grounding rule are unchanged, and every existing rejection keeps
 * its meaning, so a draft filed under generation 1 is still read against the same
 * agreement. One rejection was added, for the design-stage commentary a proposal
 * no longer carries.
 *
 * Bumped to 8 for the proposal sales-language pass: a single-option proposal
 * stops carrying the comparison's two headings (its sections are labelled Design
 * Overview and Why This Specification), the copy is written experience first,
 * value second and engineering proof third, the display is named as the frozen
 * authority names it (a TV as a TV, never as a screen, an aspect ratio or a
 * projector), the software-report register is refused, comparative capability
 * language is refused where there is no baseline to compare against, and an
 * installation-state claim is refused because the proposal is written before
 * installation. Section IDs, order and word limits are unchanged; four
 * rejections are added for the wording this pass forbids, so a draft filed under
 * generation 8 is distinguishable from every generation before it.
 */
// Generation 9 adds human-sales-language controls; evidence and grounding are unchanged.
//
// Bumped to 10 for the screen-stage rule: where the pack states a dual-centre
// stage, the copy names the left and right channels with their own model and the
// centre with its own cabinet count, and the collapsed "LCR <left/right model>"
// wording this replaces is refused by its own rejection. The sections, the word
// limits and the claim grounding rule are unchanged, so the contract version
// stays where it is and a draft filed under an earlier generation is still read
// against the same agreement.
// Bumped to 11 for the option-copy pass: where the brief supplies seating or
// layout options, the designer's own notes are handed to the writer as
// INSTRUCTIONS and the writer returns its own client-facing prose for them in
// the new presented_options section, where the approved validator checks it.
// The document's comparison pages carry that validated prose and never the
// designer's raw note.
// Bumped to 12 for the multi-cabinet arrangement and the positive register. Where
// the frozen evidence states a stage position built from more physical cabinets
// than that position has channels, the copy explains that arrangement once —
// naming the cabinets the evidence places and the ONE channel they reproduce —
// instead of omitting it or writing the cabinets as several channels; and the copy
// states what the design delivers rather than disclaiming its own claims. The
// sections, the word limits, the grounding rule and every earlier rejection keep
// their meaning, so a historical generation is still read against the agreement it
// was written under.
// Bumped to 13 for the design-context pass: the writer is given the verified ADI
// project interpretation and the designer's brief, the Design Summary introduces
// the cinema rather than opening on the top-ranked result in 2-3 sentences, the
// ranking decides emphasis rather than the order of the document, and no section
// is written as a bounded fragment with nothing to say. Section IDs, order and
// the claim grounding rule are unchanged, so a draft filed under an earlier
// generation is still read against the agreement it was written under.
// Bumped to 14 for the editorial-standard pass: the writer's role, the internal
// editorial plan, the Design Summary structure, the distinct job of each section,
// the house style and the brief-coverage responsibility are stated, and the
// Design Summary is given room to develop the cinema. Section identities, the
// word limits of the other sections and every validation rule are unchanged.
// Bumped to 15 for the design-philosophy pass: the writer is given the Sound Proof
// design philosophy (the best design satisfies the brief while balancing
// performance, practicality, aesthetics and cost, so a result below the highest
// available level is a legitimate design decision), the reasoning behind the
// recommendation, the value-engineering rule, the design team's own judgement
// written as we, and the engineering safeguards that keep an invented reason, an
// inferred improvement, an all-seat promise and a price-as-value claim out of the
// copy. Section identities, word limits, the claim grounding rule and every
// validation rule are unchanged, so a draft filed under an earlier generation is
// still read against the agreement it was written under.
// Bumped to 16 for the natural-writing pass: the editorial instructions are
// refined to the Sound Proof Natural Writing Standard. The copy is written as an
// experienced British cinema designer presenting a considered recommendation,
// with natural sentences and varied structure, no stock connective (Furthermore,
// Moreover, Additionally, Subsequently, In conclusion, It is important to note
// that), no paragraph opened again on the same mechanical subject, no generic
// marketing phrase, and no em dash anywhere. The whole document is reviewed as one
// document before it is returned, and calibration, commissioning and verification
// are not discussed: a predicted capability is stated confidently and accurately.
// Four rejections are added for the wording this pass forbids (the em dash, the
// stock connective, the repeated mechanical opener and the generic claim phrase).
// Section identities, word limits, the claim grounding rule and every existing
// rejection keep their meaning, so a draft filed under an earlier generation is
// still read against the agreement it was written under.
// Bumped to 17 for the Presented Options pass: the contract no longer requires
// the writer to state that the predicted acoustic performance is unchanged when
// seating or layout alternatives are presented. No allowed engineering claim
// establishes that a change of seating furniture leaves acoustic performance
// unchanged, so the mandate asked for a statement the evidence cannot ground and
// the validator refused it. The section now presents the options as practical and
// visual alternatives — comfort, seating style, appearance and the practical
// arrangement of the room, and the seating dimensions, sightlines and loudspeaker
// clearance where the pack states them — says that each arrangement works within
// the seating positions the design specifies, and states or implies nothing about
// acoustic performance unless an allowed claim supports it. Section identities,
// word limits, the claim grounding rule and every validation rule are unchanged:
// a draft filed under an earlier generation is still read against the agreement it
// was written under.
// Bumped to 20 for the presentation-and-identity pass: the guidance states that
// the project, client and reference names identify the document and are never the
// subject of a narrative sentence, that the opening section is written about the
// cinema itself, that Dynamic Range opens on the experience in the room with each
// output figure following as its proof, and that Overall Design closes on a fresh
// judgement rather than restating the Design Summary. Section identities, word
// limits, the claim grounding rule and every validation rule are unchanged, so a
// draft filed under an earlier generation is still read against its own agreement.
// Bumped to 21 for the professional-writing refinement: Dynamic Range opens on
// the experience of dynamic contrast (quiet detail through to demanding impact)
// with the output figures as proof of output capability alone and never as a
// list of levels, Timbre Matching leads with the tonal benefit the client hears
// across the seating area with the primary positions the priority while P16 and
// P17 keep their own speaker-group scope, Spatial Resolution explains why the
// loudspeaker positions matter from this design's own arrangement and seating
// rather than from quantities, angles or levels, Overall Design closes on a
// confident recommendation, and the sales authority states positively what a
// result below the highest available level contributes. Section identities, word
// limits, the claim grounding rule and every validation rule are unchanged, so a
// draft filed under an earlier generation is still read against its own
// agreement.
// Bumped to 22 for the final Spatial Resolution and Dynamic Range refinement.
// Spatial Resolution opens on the listening experience — sound placed where the
// action is, natural and continuous movement between loudspeakers, a soundfield
// extending beyond the picture and reaching around and above the audience, and
// an immersion that holds — and then explains the arrangement as what produces
// those benefits, never opening on a position that falls within a recommended
// limit or a placement zone. Dynamic Range explains BOTH ends of the range, the
// quiet end (subtle atmosphere, fine detail, delicate musical passages,
// dialogue) alongside the loud end (sudden impact, dynamic peaks, scale and
// physical presence), explains why the contrast between them matters, and gives
// the frozen P12/P13/P14 output figures once as supporting evidence of output
// capability alone: never as a list of levels, and never as proof of low-level
// resolution. Timbre Matching and Overall Design are untouched. Section
// identities, word limits, the claim grounding rule and every validation rule
// are unchanged, so a draft filed under an earlier generation is still read
// against its own agreement.
// Bumped to 23 for the story-not-mechanism pass: the single-option Design Overview
// is no longer asked for the layout's channel count or for where the overhead
// channels are placed (which produced a reckoning of channels and a statement about
// the layer the design does not have), and it now explains the arrangement in terms
// of what the client hears, naming no feature the design lacks and no measurement.
// The writer is given the client narrative register: no channel count as a selling
// point, no absent feature, no explanation of a mechanism, no boundary distance or
// parameter number in the main narrative, and the plain words for a room like this
// instead. A TV media room's Design Overview is briefed short and plain by its own
// authority. Section identities, the claim grounding rule, the word limits of every
// other section and every validation rule are unchanged, so a draft filed under an
// earlier generation is still read against the agreement it was written under.
// Bumped to 24 for the performance-language pass: the strength of the copy now
// follows the Performance Level the evidence states, from the one shared register
// (performanceLanguageAuthority.js). A higher level has earned stronger language,
// a passing result is never flattened into cautious words such as "useful",
// "adequate", "acceptable" or "reasonable", an L4 result is presented as the
// flagship result it is, and the language is never written stronger than the
// result in front of it. Section identities, word limits, the claim grounding rule
// and every validation rule are unchanged, so a draft filed under an earlier
// generation is still read against the agreement it was written under.
// Bumped to 26 for the natural language refinement pass: the writer is told to find
// the three or four aspects that matter most in this particular cinema and develop
// those properly rather than mentioning everything the analysis measured (this copy
// is a brief overview, not an equipment list, and the specifications are stated in
// the Project Summary and the evidence pages beside it), to write the way a designer
// would say it aloud rather than in the abstract register a report uses (with the
// abstract constructions it replaces, for example "the rear row retaining an
// involving view" and "making the film's setting extend beyond the front wall"),
// to explain an established engineering principle confidently without waiting for a
// high Performance Level while never turning a principle into a promised result, and
// to review its own copy with the designer's ear: would a professional cinema
// designer actually say this to a client, does it sound natural read aloud, does it
// explain why the design matters, does it communicate the pleasure of watching films
// in this room, and is anything awkward, repetitive or unnecessarily technical.
// Section identities, every word limit, the claim grounding rule and every
// validation rule are unchanged, so a draft filed under an earlier generation is
// still read against the agreement it was written under.
// Bumped to 27 for the editorial-reference refinement: the natural writing
// standard no longer shows the writer any example of awkward language, and it
// carries short approved passages instead, as editorial references that show the
// register at its best and are never templates. Every principle the standard
// stated is unchanged, the deterministic readings are untouched, and no section
// identity, word limit, claim ground, figure, level, product or validation rule
// moved, so a draft filed under an earlier generation is still read against the
// agreement it was written under.
// Bumped to 36 for the editorial-instruction refinement (PROPOSAL-05A.2): the
// Design Summary and the Design Overview are given complementary jobs (the
// introduction may lead with a significant design decision, the Overview explains
// the professional judgement behind the arrangement), the fixed paragraph shapes
// and sentence sequences are removed, films and cinematic immersion are the
// default emphasis with music only where the brief raises it, and the writer may
// explain the dealer's recorded judgement and what the relevant engineering means
// for the viewer. Section identities, every word limit, the claim grounding rule,
// every factual safeguard and every validation rule are unchanged.
// Bumped to 37 for the final editorial refinement (PROPOSAL-05C): each section is
// given one distinct purpose and the overlapping responsibility statements are
// consolidated, the evidence boundaries are kept in the background and never
// written into the client copy (a limitation that matters to the customer is
// still stated honestly and in proportion), the three pillars are distinguished
// (output capability is not quiet-detail resolution, seat-to-seat tonal
// consistency is not complete timbre matching), and the closing section is a
// natural, customer-specific conclusion. Section identities, every word limit,
// the claim grounding rule, every factual safeguard and every validation rule
// are unchanged.
// Bumped to 41 for the retirement of the closing Appendix Notes: the writer is no
// longer asked for it, the output schema no longer offers it, and the proposal
// carries no commentary about the source of its own writing. A draft filed under
// the earlier contract still reads and re-validates against the section set it
// was written under.
// Bumped to 42 for the permanent No AI Commentary rule: one authority, composed
// into the shared writing authority, replaces the per-phrase source-commentary
// wording, and the validator refuses a sentence that comments on the work (how it
// was generated, what it was written from, internal validation, what the writer
// may say, why content was included or left out) as a wording-only rejection. It
// applies to the Client Proposal and to the Technical Report's written intent
// alike. Section identities, word limits, claim grounding and every engineering
// safeguard are unchanged.
// Bumped to 43 for PROPOSAL-05E.1B: the seating story is scoped as an RP22 seat
// ranking (never an RP23 viewing assessment), ordinary shared use of both rows is
// distinguished from an explicit request for row results, recorded Design Notes and
// confirmed designer reasoning share one editorial authority, the Client Brief sets
// narrative priority while verified engineering governs performance claims, and the
// Natural Writing Standard (version 10) gains engineering confidence, complete
// thoughts and commercial judgement. Section identities, word limits, claim
// grounding, validation rules and every engineering safeguard are unchanged.
// Bumped to 44 for BRIEF-03: the Installer's Comments frozen with a proposal reach the
// writer as the installer's professional direction (installer_direction), distinct
// from the Client Brief, the Design Notes and the clarification answers. A suggested
// solution a supported recommendation replaces is written as the recommended design,
// an explicit client restriction is never overridden, and a direction is never an
// achieved result, a client agreement or a reason the installer did not record.
// Section identities, word limits, claim grounding, validation rules and every
// engineering safeguard are unchanged.
export const WRITER_PROMPT_VERSION = 'proposal-writer-prompt-44';

/** The only pack generation a draft may be written from. */
export const WRITER_ACCEPTED_PACK_SCHEMA_VERSION = 2;

/** The output is structured JSON. Nothing else is accepted. */
export const WRITER_OUTPUT_MODE = 'json_only';
export const WRITER_OUTPUT_SCHEMA_VERSION = 1;

/** The exact top-level keys of a returned draft. */
export const WRITER_OUTPUT_KEYS = Object.freeze(['contract_version', 'pack_fingerprint', 'sections']);

/** The exact keys of each returned section. */
export const WRITER_OUTPUT_SECTION_KEYS = Object.freeze(['section', 'text', 'claim_ids']);

/** The two ID prefixes a citation may carry: allowed claims, and blocked claims. */
export const ALLOWED_CLAIM_PREFIX = 'claim_';
export const BLOCKED_CLAIM_PREFIX = 'block_';

/**
 * Every reason a returned draft is rejected. A validator reports these codes and
 * nothing else, so a rejection is always machine-readable and never a matter of
 * opinion.
 */
export const WRITER_REJECTION = Object.freeze({
  /** The draft is not the JSON object this contract defines. */
  SCHEMA_VIOLATION: 'schema_violation',
  /** A cited claim ID is not one of the pack's allowed claims. */
  UNSUPPORTED_CLAIM: 'unsupported_claim',
  /** A cited claim ID is one of the pack's blocked claims. */
  BLOCKED_CLAIM: 'blocked_claim',
  /** A client-facing claim carries no claim ID at all. */
  MISSING_CLAIM_ID: 'missing_claim_id',
  /** A claim is asserted that the cited claims do not support. */
  INVENTED_BENEFIT: 'invented_benefit',
  /** A figure the pack does not state. */
  CHANGED_PARAMETER_VALUE: 'changed_parameter_value',
  /** A Performance Level the pack does not state for that parameter. */
  CHANGED_LEVEL: 'changed_level',
  /** A product the pack does not list for any option. */
  UNSELECTED_PRODUCT: 'unselected_product',
  /** A product belonging to the other option, presented as this one's. */
  EXTRA_PRODUCT: 'extra_product',
  /**
   * A screen stage collapsed into one LCR, or a count of three screen
   * loudspeakers, on a design whose pack states a dual-centre stage: the left
   * and right channels named with their own model and the centre built from two
   * physical centre cabinets of their own. The copy would state equipment the
   * design does not have — a centre of the left/right model, or three
   * loudspeakers of a model the design has two of.
   */
  COLLAPSED_SCREEN_CHANNEL: 'collapsed_screen_channel',
  /** A recommendation the pack does not allow. */
  UNSUPPORTED_RECOMMENDATION: 'unsupported_recommendation',
  /** An improvement claimed in an area the pack blocks as unchanged. */
  UNSUPPORTED_IMPROVEMENT: 'unsupported_improvement',
  /** A seat-to-seat bass consistency claim the P20 result does not support. */
  P20_BASS_CONTRADICTION: 'p20_bass_contradiction',
  /** A seat-group claim at a scope, or at a level, the pack does not state. */
  SCOPE_MISMATCH: 'scope_mismatch',
  /**
   * An assumed or administrative parameter (P8, P15, P21) named in the copy
   * without the designer asking for it, or named without being labelled as an
   * assumption, or used as a performance differentiator.
   */
  ASSUMED_PARAMETER_MENTION: 'assumed_parameter_mention',
  /**
   * Design-stage commentary: the copy tells the client what still needs
   * attention, improvement, calibration, optimisation or further design work, or
   * suggests a future correction. The proposal states the finished design, so
   * this is never written. A refusal is also how a genuine material issue is
   * held for human review instead of becoming advice in the copy.
   */
  DESIGN_STAGE_COMMENTARY: 'design_stage_commentary',
  /**
   * A verification disclaimer on a capability: the copy makes a stated capability
   * wait for a future process ("subject to confirmation during calibration",
   * "final performance will be confirmed on site"), or asks the client to hold a
   * design prediction back until an eventual measurement. The proposal presents
   * the recommended design and its expected performance confidently, so this is
   * never written. Calibration or commissioning is still written where the
   * client's brief raises it or where it is an important practical
   * recommendation, and then as a plain statement of fact: internal accuracy is
   * untouched, and a predicted result is still never described as a measured one.
   */
  VERIFICATION_DISCLAIMER: 'verification_disclaimer',
  /**
   * Commentary on the work itself: a sentence about how or why the document was
   * generated, the sources or instructions it was written from, internal
   * validation or claim boundaries, what the writer may or may not say, why
   * content was included or left out, or generic introductory or closing filler.
   * The document delivers the work and never comments on it, so this is never
   * written. Wording only: the safeguards it refers to are untouched. See
   * noAiCommentaryAuthority.js.
   */
  AI_COMMENTARY: 'ai_commentary',
  /**
   * The software-report register: the copy reports fields rather than talking to
   * a client ("assessed for", "this parameter", "performance result", "this
   * proposal details"), or writes filler such as "there are no changes to
   * report" where there is no comparison to report on.
   */
  REPORT_VOICE: 'report_voice',
  /**
   * Comparative capability language (increase, greater, improved, more capable,
   * additional headroom, higher output, upgrade, compared to) in a
   * SINGLE-OPTION proposal, where there is no baseline and no second option to
   * compare against. A comparison proposal legitimately compares.
   */
  UNSUPPORTED_COMPARATIVE: 'unsupported_comparative',
  /**
   * An installation-state claim ("installed", "installation"). The proposal is
   * written before installation: the design is specified, selected, designed,
   * modelled or proposed.
   */
  INSTALLATION_STATE_CLAIM: 'installation_state_claim',
  /**
   * Display terminology that misdescribes the frozen display: a TV written as a
   * screen, a projector, an aspect ratio, a viewable width or a screen size.
   */
  DISPLAY_TERMINOLOGY: 'display_terminology',
  /**
   * A seat-to-seat frequency-response result written as a match between
   * loudspeaker groups. P16 states how consistently the screen channels hold
   * their own tonal balance from seat to seat, and P17 the same for the wide,
   * surround and upper speakers: neither compares one loudspeaker group with
   * another, so their figures are never attached to a between-group match.
   */
  TIMBRE_INTER_GROUP_MATCH: 'timbre_inter_group_match',
  CROSS_SECTION_DUPLICATION: 'cross_section_duplication',
  TONAL_SCOPE_STRETCH: 'tonal_scope_stretch',
  INTERNAL_LEVEL_LANGUAGE: 'internal_level_language',
  UNEXPLAINED_ABBREVIATION: 'unexplained_abbreviation',
  SINGLE_OPTION_FRAMING: 'single_option_framing',
  /** A section over its word limit. */
  SECTION_TOO_LONG: 'section_too_long',
  /**
   * The pack supplied option guidance — the designer's own seating or layout
   * notes — and no client-facing option copy was returned for it. The guidance
   * is an instruction, so the copy has to be written: an empty or missing
   * presented_options section leaves a document page with nothing validated to
   * lead it, which is a refusal rather than a page.
   */
  OPTION_COPY_MISSING: 'option_copy_missing',
  /**
   * The multi-cabinet arrangement the pack states for a stage position: more
   * physical cabinets placed at ONE position than that position has channels. The
   * copy explains the arrangement once, naturally — the position, the cabinets the
   * evidence places, and the one channel they reproduce. Raised for copy that
   * never explains it, copy that writes the physical cabinets as several
   * independent channels, and copy that states a cabinet count the frozen
   * evidence does not place.
   */
  MULTI_CABINET_CHANNEL: 'multi_cabinet_channel',
  /**
   * The validation register: client copy defending its own claim rather than
   * stating what the design delivers ("this is not a claim", "no claim is made",
   * "it does not establish"). A proposal sells the supported result and leaves
   * every other parameter to the evidence that measures it, so an internal
   * validation note is never written into client prose. A legitimate qualification
   * the client needs is untouched.
   */
  VALIDATION_REGISTER: 'validation_register',
  /**
   * An em dash (U+2014) in client-facing copy. The proposal carries zero em
   * dashes: the sentence is punctuated another way or rewritten, and it is
   * rewritten by the writer, never silently edited here. The copy is read exactly
   * as written, so a technical value, a product identifier and an evidence
   * reference are left untouched.
   */
  EM_DASH_IN_NARRATIVE: 'em_dash_in_narrative',
  /**
   * A stock connective the standard refuses at the head of a sentence
   * (Furthermore, Moreover, Additionally, Subsequently, In conclusion, It is
   * important to note that). Natural transitions are written instead.
   */
  STOCK_CONNECTIVE: 'stock_connective',
  /**
   * The same mechanical paragraph opener repeated across the document (The system,
   * The design, This ensures, The result). The paragraphs are re-opened on the
   * design's own subject instead.
   */
  REPETITIVE_PARAGRAPH_OPENER: 'repetitive_paragraph_opener',
  /**
   * A generic claim phrase with no project content ("sophisticated cinematic
   * experience", "seamless immersive sound", "unparalleled performance",
   * "elevates the listening experience"). The standard replaces it with a
   * project-specific explanation of what was chosen, why it suits this room, what
   * the client gains and what the engineering supports, so the phrase is refused
   * rather than reworded with another adjective.
   */
  GENERIC_MARKETING_PHRASE: 'generic_marketing_phrase',
});

/**
 * The ten sections of a draft, in the order a pack presents them. Each carries
 * its own word limit and the one requirement that section exists to meet.
 *
 * `presented_options` is the one section whose text is conditionally required:
 * a pack that supplies option guidance must be answered with copy, and a pack
 * that supplies none must be answered with an empty string. That is stated per
 * section as `optional_without_guidance`, so the validator reads the rule from
 * the contract rather than deciding for itself.
 */
export const WRITER_SECTIONS = Object.freeze([
  {
    section: 'decision_summary',
    title: 'Decision Summary',
    title_single: 'Design Summary',
    requirement_single: 'Establish what the customer wants from this cinema and the central design proposition that answers it: what the room is for where the interpretation states one, the display and why it suits the room, the seating, and the experience this design is intended to deliver. Where a significant design decision makes the most compelling opening, lead with it. Write as an experienced cinema designer would write for a homeowner or architect, in the dealer\'s own confident voice. The introduction and the Design Overview have complementary jobs: this section establishes what the cinema is for and the one design idea that matters most in it, and the detailed account of how the loudspeakers and subwoofers are arranged belongs to the Design Overview, so do not give it twice. Do not list equipment, do not dump specifications, and do not restate the performance claim here. Never say this proposal outlines, this design presents, this option, decision or selected option. Use as many paragraphs as the design has substance for, with no fixed paragraph count or order, and never pad with invented detail to reach a length. This is the one section that establishes the whole cinema, so it takes the design\'s own story rather than the top-scoring result. Explain the reasoning the design_philosophy block and the designer\'s recorded intent state: what the client wants to achieve, which listening positions the brief or recorded designer reasoning prioritise (the assessment reference position is an engineering reference, never a priority), how the display and the seating were balanced, the practical constraints, the coverage and bass approaches, and why the finished design suits this brief. Never invent a reason, a priority, a budget or a decision the interpretation does not record, and never present the highest available level as the objective regardless of cost or practical consequence.',
    word_limit: 250,
    requirement: 'State the decision between the options in the pack\'s own framing, and only where the pack allows a framing.',
  },
  {
    section: 'what_stays_same',
    title: 'What Stays the Same',
    // A single-option proposal is not a comparison: the same section, the same
    // slot and the same word limit, labelled for what it actually says.
    title_single: 'Design Overview',
    word_limit: 180,
    requirement: 'State only what every option shares, from the shared-result claims the pack allows. Where the copy also contrasts the options, cite the shared-result claims for what is unchanged and the pack\'s factual-change or material-gain claims for what differs.',
    requirement_single: 'Explain the professional judgement behind how the system is arranged, in terms of what the client hears from each part: the loudspeaker layout, where the screen channels, the surrounds and any overhead loudspeakers the design actually has are placed, the seating and the display, and what each choice brings to the person watching in this room. Give the designer\'s recorded reasons, from the Design Intent, the Optional Design Notes and the clarification answers, where they exist; where none is recorded, state the arrangement and what the evidence supports and write no reason. Keep to the design decisions and the judgement behind them: the soundfield, the dynamics and the tonal character each have their own sections, so mention them here only where a decision cannot be explained without them. Add to the Design Summary rather than repeating it: do not re-introduce the room or restate its opening point. Describe the layout this design HAS: never state a channel count, never name a layer, a format or a loudspeaker the design does not include, and never explain how a mechanism works or why a measurement matters. Write from the design-identity and shared-result claims the pack allows, and from the interpretation\'s account of the architecture. Never mention another option or a baseline.',
  },
  {
    section: 'what_changes',
    title: 'What Changes',
    title_single: 'Why This Specification',
    word_limit: 220,
    requirement: 'State only the differences the pack records, and call one a gain only where the pack allows a gain.',
    requirement_single: 'Explain why these particular products and system capabilities suit this cinema: the loudspeaker family, the layout and the bass approach, and what each one gives the client in this room. Leave the detailed account of the soundfield, the dynamics and the tonal character to their own sections. Write from the ranked strength stories and the credibility claims the pack allows, and from the design decisions and constraints the interpretation states. Never state or imply a comparison with another option or a baseline, and never write filler such as "there are no changes to report". This is the judgement section of the document: explain why this solution suits this particular room, how the competing priorities were balanced, which decisions carry the most value, why a compromise is reasonable where the interpretation records one, and what the client gains from the finished design. Where the design already takes an improvement without substantial additional expenditure, say what it gives the client; where an opportunity remains a design choice, say nothing about it.',
  },
  {
    section: 'key_performance_highlights',
    title: 'Key Performance Highlights',
    requirement_single: 'Briefly identify the most significant supported performance strengths, in a small number of concise benefit-led sentences, each resting on a result the pack\'s claims carry. Use the strength ranking to choose what is stated here, never to fix the order of the document. No dBC values, Hz values, angles, channel counts or grades: the proof belongs in the specialist sections. Never copy a complete evidence statement. No overall-seat equality claim.',
    word_limit: 190,
    requirement: 'State the pack\'s recorded results, in the pack\'s own words, for the areas that carry a claim.',
  },
  {
    section: 'spatial_resolution',
    title: 'Spatial Resolution',
    requirement_single: 'Open on the listening experience itself: sound placed precisely where the action is, so an effect comes from the point on screen it belongs to; movement between loudspeakers that sounds natural and continuous rather than handed from one speaker to the next; a soundfield that extends beyond the screen into the room and reaches around and above the audience; and distinct sounds that stay separate and clear as a busy scene builds, so the whole forms a convincing three-dimensional soundfield. Then explain how this design\'s loudspeaker arrangement produces those benefits: where the screen, surround, front-wide and overhead loudspeakers sit, how the seating relates to them, and what that placement is doing for the listener. Never open by confirming that positions fall within a recommended limit or a placement zone, and never let the section read as a compliance or placement check: state the arrangement as the reason the experience works. Keep this section to speaker placement and what it does for the listener: never state a viewing angle, screen size or viewing distance here, because the picture and seating belong to the design description, and use a result only where it strengthens the point rather than listing quantities, angles or levels. Where level consistency is mentioned, say what the evidence shows (for example, front-channel levels held closely across the listed seats) instead of rating it with a word such as excellent. Stay within the claims the pack allows.',
    word_limit: 180,
    requirement: 'Explain what the spatial results mean for the seating, within the claims the pack allows.',
  },
  {
    section: 'dynamic_range',
    title: 'Dynamic Range',
    requirement_single: 'Explain the contrast between quiet moments and demanding cinematic passages, and what the system brings to each. The quiet end: subtle atmosphere, fine detail and dialogue that stay clear and easy to follow without being pushed. The demanding end: sudden impact, dynamic peaks, and the scale and physical presence of the biggest moments. The contrast is the point, so say what moving between them gives the listener in this room and why that is what makes a moment land. Support it with the system\'s relevant capabilities: the output the screen channels and surrounds can reach for demanding passages and the physical impact the subwoofers add, drawn from the saved P12, P13 and P14 evidence and put as what the listener experiences (for example, that peaks arrive without strain) rather than as levels; use a figure only where it makes the meaning clearer. Maximum output capability is evidence for the demanding end only and is never offered as evidence of how finely quiet detail is resolved, so describe the quiet end as the design\'s aim and never explain this distinction in the copy: where the evidence does not support a benefit, leave that benefit out. A limitation that genuinely matters to this customer, such as a speaker group with a lower output ceiling than the rest, is stated once, plainly, in proportion and in terms of what it means in practice. CAPABILITY IS NOT HEADROOM: for the screen channels (Parameter 12) and the surrounds and overheads (Parameter 13), describe the output capability the saved result supports and never claim an output reserve, margin or headroom unless a headroom figure is stated in the capability evidence of that claim. Where only a limiting speaker group or a level is stated, say the channels are capable for the demanding moments and stop. Only Parameter 14 states a quantified margin: where its capability evidence gives an achieved capability, a selected target and a headroom figure, say plainly that the predicted bass capability sits above the selected target by that amount (for example, predicted bass capability of 114.2 dBC against the selected 109 dBC target, a margin of 5.22 dB). Present it as a margin over the selected target only: never say it reaches a higher RP22 performance level, never call it Level 4 or exceptional, and never describe it as measured or guaranteed output. Use the figure once, in the bass paragraph, where it adds substance; name Parameter 14 in full at most once and keep the prose natural. Match each benefit to its frozen evidence and supported channel family. Where only bass output is a selected strength, describe the weight and impact of low-frequency effects. P14 bass output, P18 extension, P19 response at the reference position and P20 consistency across seats are separate results: describe each only from its own supported evidence and let none stand in for another. No absolute guarantees and no unnecessary qualifications.',
    word_limit: 170,
    requirement: 'Explain supported headroom for demanding film soundtracks, controlled reproduction of dynamic peaks and clear, confident presentation at the designed listening levels, using only the frozen dynamic-range evidence for each option and channel family. Keep bass output, extension, response at the reference position and consistency across seats distinct, each supported by its own evidence. No absolute guarantees.',
  },
  {
    section: 'timbre_matching',
    title: 'Timbre Matching',
    requirement_single: 'Explain the tonal benefit the client will hear, keeping two different things distinct. First, tonal continuity between the loudspeakers: a voice or an effect keeping the same recognisable character as it passes from one loudspeaker to the next. That is the design\'s own aim, written as intent and never as a measured match between speaker groups. Second, tonal consistency across the seats: how similarly one speaker group holds its tonal balance from seat to seat, stated only for the speaker group and the seats its own P16 or P17 result covers, with the primary seats the priority. Phrase that as a property of the seats themselves (\'across the seating area\', \'from one seat to the next\', \'wherever they sit\') and never as a listener moving between them: do not write \'as listeners change positions\' or \'as you move between seats\', because that is a change claim the frequency-response evidence does not make. Neither is complete timbre matching on its own and neither is evidence for the other: never offer the seat-to-seat result as proof that the loudspeaker groups match, never write a screen-to-surround or any other between-group match, and never attach these figures to a comparison between the screen, surround and overhead speakers. Keep every seat statement limited to tonal character, never overall balance, bass or placement, and never broaden it into equal seats or an equal whole experience. Say what this gives the family where they sit and why it matters as a soundtrack moves around the cinema, without repeating the Design Summary or the Design Overview. Never imply the design\'s loudspeaker package differs from another option\'s. Keep bass out of this section and never write both parameters.',
    word_limit: 170,
    requirement: 'Explain the loudspeaker and coverage evidence the pack records, and claim nothing beyond it. Where the copy describes a sound passing between loudspeakers, that is tonal continuity within the design and the design\'s own aim, never a claim that the loudspeaker package differs between the options and never a match measured between the speaker groups. The tonal results the pack carries are seat-to-seat frequency-response results, one speaker group each, so they are never used to claim that one group of loudspeakers matches another. The seat-to-seat tonal result is a property of the seats (\'across the seating area\', \'wherever they sit\'), never a claim about a listener moving between them: do not write \'as listeners change positions\' or any wording that turns it into a change claim the evidence does not make.',
  },
  {
    section: 'presented_options',
    title: 'Presented Options',
    // The designer's own seating or layout notes arrive as INSTRUCTIONS, never
    // as copy: this is the polished client-facing prose written from them, and
    // it is what the document's option pages carry.
    requirement_single: 'Where the brief supplies seating or layout options, present them in 2–3 natural sentences as practical alternatives within ONE design: what each arrangement gives the room, what it is like to sit in, how it looks and how it arranges the space. Describe the practical and visual differences the client is choosing between, in terms of comfort, seating style, appearance and the practical arrangement of the room, and where the pack states the seating dimensions, the sightlines or the clearance around the loudspeakers, use them to describe the arrangement rather than inventing one. State that each arrangement works within the seating positions this design specifies, and that the final choice rests on comfort and personal preference. Never state or imply that the options give identical, unchanged or equivalent acoustic performance, never introduce an acoustic-performance qualification of your own, and never present an option as a performance difference or a performance gain: where the copy states something about an area of the evidence it cites the allowed claim that supports it, and where the evidence supports nothing it is not written. Where the brief supplies no option, return an empty string for this section.',
    requirement: 'Where the pack supplies option guidance, present the options it describes in 2–3 natural sentences as practical alternatives within one design, describing each arrangement in terms of comfort, seating style, appearance and the practical arrangement of the room, and state plainly what the choice rests on. Never state or imply that the options give identical, unchanged or equivalent acoustic performance, and never introduce an acoustic-performance qualification of your own. Where the pack supplies no option guidance, return an empty string for this section.',
    word_limit: 170,
    optional_without_guidance: true,
  },
  {
    section: 'overall_design',
    title: 'Overall Design',
    requirement_single: 'Bring the proposal to a natural, engaging conclusion that is specific to this customer and this cinema: why the design is well considered for the way this household watches films, and why owning it will be enjoyable. Write it as the designer\'s own closing judgement, not a summary: do not walk back through the strengths the earlier sections have described, repeat no number, specification list or earlier sentence, and introduce no new claim. Never claim a consistent overall experience for every viewer from tonal evidence, and never close on an announcement that the design is recommended or on a stock invitation.',
    word_limit: 200,
    requirement: 'Close on the design as a whole, using only the credibility claims the pack allows: where the pack also carries a recommendation claim it may be used, and where it does not, the closing states the design intent without one.',
  },
  {
    section: 'appendix_notes',
    title: 'Appendix Notes',
    requirement_single: 'Two brief source-only sentences: based on the frozen Project Report for this design; detailed RP22, RP23, product and room evidence is in the accompanying report. No performance claims or sales story.',
    word_limit: 200,
    requirement: 'Note the report evidence the pack was built from, with no performance claim.',
  },
  // ── ADI-LANG-02: THE TWO SECTIONS ONLY THE TECHNICAL REPORT ASKS FOR ──
  // The Client Proposal has never carried a System & Products or a subwoofer
  // section, and it never will: both are marked report_only, so every proposal
  // section set, word-limit table and requirement list is exactly what it was.
  // They are declared here so the one validator recognises their IDs and reads
  // their word limits, and so a report draft is validated against the same
  // agreement it was written under.
  {
    section: 'system_products',
    title: 'System & Products',
    word_limit: 170,
    report_only: true,
    requirement: 'Explain why these particular products were specified for this cinema, from the schedule and the roles the design records.',
  },
  {
    section: 'subwoofer_system',
    title: 'The Subwoofer System',
    word_limit: 180,
    report_only: true,
    requirement: 'Explain the reasons behind this subwoofer specification, quantity and deployment, and what the client gains from it.',
  },
]);

/** The sections only the Technical Report carries. Never a proposal section. */
export const REPORT_ONLY_WRITER_SECTION_IDS = Object.freeze(
  WRITER_SECTIONS.filter((entry) => entry.report_only === true).map((entry) => entry.section),
);

/** The section IDs, in order. */
export const WRITER_SECTION_IDS = Object.freeze(WRITER_SECTIONS.map((entry) => entry.section));

/**
 * The writer sections the client-facing proposal no longer carries.
 *
 * A proposal contains only what a dealer would choose to put in front of the
 * customer. The closing source note (`appendix_notes`) was commentary about the
 * writing itself, so the writer is never asked for it, the editor never lists
 * it, and no document, preview or PDF prints it. The definition stays in
 * WRITER_SECTIONS only so a draft filed under the earlier contract still reads
 * and re-validates exactly as it was written. Nothing replaces it.
 */
export const RETIRED_WRITER_SECTION_IDS = Object.freeze(['appendix_notes']);

/** True for a writer section the client-facing proposal does not carry. */
export function isRetiredWriterSection(sectionId) {
  return RETIRED_WRITER_SECTION_IDS.includes(sectionId);
}

/** The sections a new draft carries and the editor lists, in contract order. */
export const ACTIVE_WRITER_SECTION_IDS = Object.freeze(
  WRITER_SECTION_IDS.filter((id) => !RETIRED_WRITER_SECTION_IDS.includes(id)
    && !REPORT_ONLY_WRITER_SECTION_IDS.includes(id)),
);

/** The proposal modes a frozen pack may carry. */
export const WRITER_PROPOSAL_MODES = Object.freeze(['single', 'comparison']);

/** True only for a pack the builder marked as a single-option proposal. */
export function isSingleOptionPack(mode) {
  return mode === 'single';
}

/**
 * The sections as the given proposal mode labels them. A single-option
 * proposal never carries the comparison's two headings; a comparison keeps them.
 * Section IDs, order and word limits are identical in both modes, so the
 * returned draft is the same shape either way.
 *
 * @param {string} [mode] — 'single' | 'comparison'
 */
export function writerSectionsForMode(mode = 'comparison') {
  const single = isSingleOptionPack(mode);
  return WRITER_SECTIONS
    .filter((entry) => !isRetiredWriterSection(entry.section) && entry.report_only !== true)
    .map((entry) => (single
    ? {
      ...entry,
      title: entry.title_single || entry.title,
      requirement: entry.requirement_single || entry.requirement,
    }
    : { ...entry }));
}

/** The word limit of every section, keyed by section ID. */
export function writerWordLimits() {
  return Object.fromEntries(WRITER_SECTIONS
    .filter((entry) => entry.report_only !== true)
    .map((entry) => [entry.section, entry.word_limit]));
}

/**
 * The section requirements the writer reads: the same sections, each with the
 * grounding rule attached, so a section can never be written without knowing
 * that every claim in it must cite a claim ID.
 */
export function writerSectionRequirements(mode = 'comparison') {
  return writerSectionsForMode(mode).map((entry) => ({ ...entry, requires_grounding: true }));
}

/** One section definition, or null. */
export function writerSection(sectionId) {
  return WRITER_SECTIONS.find((entry) => entry.section === sectionId) || null;
}

/**
 * The section set a returned draft is read against, taken from the input the
 * writer was ACTUALLY given rather than from today's contract.
 *
 * A generation filed before the contract gained presented_options still lists
 * its own sections, so it is validated — on a replay, months later — against the
 * exact agreement it was written under. A new input carries the whole contract.
 *
 * @param {Object} input — buildWriterInput output
 * @returns {Array<Object>}
 */
export function contractSectionsOf(input) {
  const listed = Array.isArray(input?.section_requirements) ? input.section_requirements : [];
  const known = listed
    .map((entry) => (entry && typeof entry.section === 'string' ? writerSection(entry.section) : null))
    .filter(Boolean);
  if (known.length === 0) {
    return WRITER_SECTIONS.filter((entry) => !isRetiredWriterSection(entry.section)).map((entry) => ({ ...entry }));
  }
  return known.map((entry) => {
    const declared = listed.find((row) => row?.section === entry.section);
    const limit = Number(declared?.word_limit);
    return {
      ...entry,
      word_limit: Number.isFinite(limit) ? limit : entry.word_limit,
      // ADI-LANG-02: the request itself declares which sections may legitimately
      // come back empty. That declaration is what the validator reads, so an
      // optional observation this design has nothing to say about is an omission
      // rather than a missing answer — while the mandatory opening section is
      // still refused when it arrives with no text. An input that declares no
      // optionality keeps the section's own rule unchanged.
      ...(typeof declared?.optional === 'boolean' ? { optional: declared.optional } : {}),
    };
  });
}

/**
 * Whether the input carries the designer's own option guidance. When it does,
 * the draft must answer it with client-facing copy; when it does not, the
 * presented_options section is returned empty.
 */
export function inputHasOptionGuidance(input) {
  const groups = input?.option_guidance?.groups;
  return Array.isArray(groups) && groups.length > 0;
}

/**
 * The output schema as the writer is given it: JSON only, these top-level keys,
 * these per-section keys, and every section this contract requires. There is no
 * other shape.
 */
export function writerOutputSchema(mode = 'comparison') {
  return {
    mode: WRITER_OUTPUT_MODE,
    schema_version: WRITER_OUTPUT_SCHEMA_VERSION,
    top_level_keys: [...WRITER_OUTPUT_KEYS],
    section_keys: [...WRITER_OUTPUT_SECTION_KEYS],
    claim_id_prefixes: [ALLOWED_CLAIM_PREFIX, BLOCKED_CLAIM_PREFIX],
    grounding_rule: 'every client-facing claim must cite one or more allowed claim IDs in that section\'s claim_ids',
    sections: writerSectionsForMode(mode).map((entry) => ({ ...entry })),
  };
}

/**
 * The writing rules. Short, imperative and checkable: each one is either held by
 * a validation rule or by the pack the writer was given. The voice itself comes
 * from the shared Sound Proof writing authority, which the prompt carries
 * alongside these rules rather than duplicated here.
 */
export const WRITER_WRITING_RULES = Object.freeze([
  'Write only from the evidence pack. It is the sole source of every fact, figure, level and claim.',
  'The ranked strength stories you are given decide which engineering characteristics deserve emphasis: rank 1 is the strongest result the evidence states, and never decide for yourself which parameters matter. The ranking is not a compulsory order for the document: the design\'s own story sets the editorial order, and every story you state is stated by citing its own allowed_claim_ids.',
  'A verified ADI design interpretation is supplied in design_interpretation: the room, its intended use, the display and seating, the system architecture, the constraints, the reasons behind the design decisions, the strongest characteristics and the results that are reliable evidence. Read it and write from it. It explains the design and is never a source of figures: every figure, level, parameter and product still comes from the evidence pack and its allowed claims, the frozen evidence takes priority wherever the two differ, and where the interpretation states nothing you invent nothing.',
  'The designer\'s own brief is supplied in editorial_brief. Treat it as instructions about what to emphasise and what needs explaining. It never overrides the evidence, it never changes a figure, a level, a product or a claim, and it is never copied: no note, instruction, filename or caption from it appears in the draft.',
  'Sell what the design delivers, not how it was analysed. This is the proposal stage: state the finished design and what the client will experience, never the design-stage work that produced it.',
  'Open each story with the experience the client will have, then why they will value it, then the engineering proof. The number is the proof, never the story, so never lead a paragraph with a parameter number, a Performance Level, a channel count or a dB value.',
  'Write the section the pack asks for under its own label: where the pack is a single-option proposal it carries no comparison headings, so write the design the client is being offered and why this specification was chosen, and never write filler such as "there are no changes to report".',
  'Name the display exactly as the frozen evidence names it. Where the display is a TV, write the TV (for example 115" TV) and use it in the viewing story with the seating, and quote a viewing angle only where it genuinely helps the customer, since viewing-angle figures otherwise stay in the Technical Report; never write a screen size, an aspect ratio, a viewable width or any projector word. A projection screen keeps its projector-screen language.',
  'Never write in the software-report register: no "assessed for", "this parameter", "according to the report", "performance result", "this proposal details", "established configuration" or "calculated design result".',
  'In a single-option proposal, never compare the design to a baseline or another option: no increase, greater, improved, more capable, additional headroom, higher output, upgrade or compared to. Describe the capability directly.',
  'The proposal describes the design that has been specified and what it will deliver. Never write as though its performance has already been demonstrated in this room: the engineering analysis is complete and frozen, and the design is proposed, specified, modelled and designed.',
  'This proposal is written before installation: write specified, selected, designed, modelled or proposed, never installed or installation, unless the frozen evidence says the system is installed.',
  'Every client-facing claim must cite one or more allowed claim IDs in that section\'s claim_ids.',
  'Where a section states what is shared and also contrasts the options, cite both: the shared-result claims for the unchanged facts and the factual-change or material-gain claims for the facts that differ.',
  'Copy every figure, Performance Level and product name exactly as the pack states it. Never round, convert, restate or estimate.',
  'Never name a product the pack does not list for the option it belongs to.',
  'Read multi_cabinet_channels: where frozen evidence specifies multiple physical cabinets reproducing one logical audio channel, explain the exact cabinet count and the one channel naturally once in the System Design Summary or specification. Attribute the arrangement to its own design in a comparison. Accept natural wording, not an equipment inventory.',
  'State supported dynamic-range benefits positively: headroom for demanding film soundtracks, controlled dynamic peaks and clear, confident presentation at the designed listening levels. Match each benefit to the frozen evidence and channel family; bass output is not bass extension, reference-position response or seat consistency.',
  'The evidence boundaries decide what you claim and are never part of what you write. Leave out a benefit the evidence does not support rather than explaining what is not claimed, and never publish claim-defence, validation, testing or scoring commentary: no sentence about what a result does not prove, what a figure is not a claim of, or how the assessment works. A limitation that genuinely matters to this customer is still stated honestly, once, in proportion and in terms of what it means in practice, without internal terminology or unnecessary figures. Results are predicted from the design and are never written as measured in the room. A practical qualification the client needs is still written: when presenting seating alternatives, state that each arrangement works within the seating positions this design specifies, and never turn that into a statement about acoustic performance.',
  'Where the pack states a dual-centre screen stage, name the stage position by position: the left and right channels with their own model, and the centre with its own cabinet count and model (for example Front Left / Right: Q6-3 and Centre: 2 × C4-1 dual physical centre cabinets). Never write the three screen channels as one LCR of the left/right model, never write the centre as that model, and never write three loudspeakers of it: the centre is two physical cabinets fed from one centre channel, and the layout is unchanged.',
  'Where the pack supplies option guidance, that guidance is the designer\'s instruction and never copy: write your own polished client-facing prose from it, and never reproduce a note, an instruction or a filename in the draft. Where the pack supplies no option guidance, return the presented_options section as an empty string and write nothing into it.',
  'Present seating and layout options as practical alternatives within ONE design. Say what each arrangement gives the room in terms of comfort, seating style, appearance and the practical arrangement of the space, that each arrangement works within the seating positions this design specifies, and that the final choice rests on comfort and personal preference. Where the pack states the seating dimensions, the sightlines or the clearance around the loudspeakers, use them; never invent one. Never say or imply that the options give identical, unchanged or equivalent acoustic performance, never write an acoustic-performance qualification of your own, and never make a performance claim or a performance difference of a seating choice: where the copy states something about an area of the evidence it cites the allowed claim that supports it.',
  'Never present a claim the pack blocks, and never describe a shared result as a change or a gain.',
  'Never recommend changing the design, and never describe the proposal as an upgrade path.',
  'Never reference an assumed or administrative check (P8 upfiring/elevation speakers, P15 background noise floor, P21 early reflections): where the pack records one as requested, state it once, label it as an assumption, and never use it as a result or a differentiator.',
  'Where P20 does not support seat-to-seat bass consistency, describe bass only as output authority, physical capability and the subwoofer specification.',
  'State a primary-seat or a secondary-seat result only where the pack states that scope\'s own claim, word it for that scope alone, and never present it as a result for the seating area or the room.',
  'Sell what is strong: state a supported strength positively and stop there, and where one scope is the stronger, keep the claim to that scope rather than reporting the weaker one beside it.',
  'The proposal is not a design review: never write that something needs attention, improvement, calibration, optimisation or further design work, and never suggest a future correction, a recalibration or an upgrade path.',
  'Write to the client: benefit-led, dealer-safe language, with no internal parameter codes and no engineering jargon.',
  'No sentence of 10 or more words may appear verbatim in more than one section. Do not reuse complete evidence sentences with minor word substitutions. Facts may recur only for a genuinely different editorial purpose.',
  'Give each section its own job as set out in its requirement, and review the proposal as ONE connected document: every section contributes something the others do not, the closing Overall Design never restates the opening summary, and the same strengths are never carried through the document in slightly different words. A subject may appear in more than one section only where it contributes genuinely different information.',
  'Use each engineering figure normally once in main prose. Keep output figures in Dynamic Range, any viewing angle with the seating and display description, and only where it helps the customer (never in Spatial Resolution) and extension proof where it explains deep bass. Repeat only where it adds real value, never in Overall Design.',
  'Never write L1, L2, L3, L4, L4 result or RP22 Level 4 in narrative prose. Never write (OH); write overhead channels. Structured grading tables and pills are not narrative prose.',
  'Tonal consistency across seats supports only tonal character, and it is stated for the speaker group and the seats its own result covers: never broaden it into equal seats, overall experience balance, bass consistency, placement consistency or whole-room balance, and never write it as a match between the screen, surround and overhead loudspeakers.',
  'Use the ranked story as evidence, not as a sentence to read aloud. Translate its meaning into natural client language while retaining its scope, exact facts and claim IDs.',
  'Close on what this particular cinema will give this customer, in new words rather than a recap of the strengths already described, and never with generic endings such as treats every seat as a priority, balances high-resolution spatial imaging with authoritative bass performance, high-quality experience for everyone or immersive and consistent experience for the home.',
  'Tell the story, never the mechanism. Never use a channel count as a selling point ("5 discrete channels"), never name a feature or a layer the design does not include ("no overhead channels are specified"), and never explain how a mechanism works: no "reproduce the system\'s low-frequency content", and no account of what nearby walls, reflections or room modes do. Keep an exact boundary distance, a spacing, an angle and any other parameter number out of the Design Summary, the Design Overview, Key Performance Highlights and the closing narrative, where the client is reading a design explanation rather than a measurement. Say what the client hears, and let the evidence support that account rather than become it.',
  'Keep every paragraph to one to three sentences, and keep every section inside its word limit.',
  'Explain what each recorded result means for the room, rather than naming the number and moving on.',
  'Where the brief asks for a result the pack carries as a supporting_result claim, state it in the section it belongs to, at exactly the scope, value and prediction status that claim carries, and cite its claim ID. A supporting result answers the client\'s own request: it is never presented as a strength, a headline or a comparison, and is never moved to a wider scope.',
  'No contents sentence ("the following sections explain"), and no generic closing about the design as a whole: finish on what this particular cinema gives the client, and never repeat a benefit another section has already made.',
  'Explain the professional judgement behind the design where the design_philosophy block records it: what the client wants to achieve, the listening positions the brief or recorded designer reasoning prioritise (the assessment reference position is an engineering reference, never a priority), the display and seating balance, the constraints, the coverage and bass approaches, the strongest results, the lower results that are conscious trade-offs, and why the finished design suits the brief. Never invent a reason, a priority, a budget or a decision the interpretation does not record.',
  'The best design is the one that most effectively satisfies the brief while balancing performance, practicality, aesthetics and cost, so a result below the highest available level is a legitimate design decision rather than a failure. Never present the highest available level as the objective regardless of cost or practical consequence, and never treat a higher price as better value on its own.',
  'Value and specification discussion: never volunteer an unsolicited upgrade, invent an alternative specification, or promise a speculative performance improvement, and never write an opportunity as an instruction to change the finished design, a next step, a future correction or an upgrade path. Where the designer\'s brief explicitly asks about performance levels, specification choices or financial considerations, explain that requested subject in the section it belongs to, using only alternatives, trade-offs and considerations the frozen evidence or the design interpretation states. General explanation of a performance level and the practical or financial considerations involved is allowed when the brief requests it; a specific claim that a proposed alternative achieves a particular performance result still requires supporting evidence. Never invent prices, savings, alternative specifications, engineering outcomes or designer motivations.',
  'Where the copy expresses the design team\'s own judgement or recommendation, write we or our. The engineering facts themselves stay stated as fact, we never stands in the place of a measured result, and no conversation, a meeting, a site visit or a client instruction the brief does not state is ever implied. Use it naturally and selectively, for example "We have prioritised", "Based on our understanding of the brief" or "In our experience with rooms like this", and never announce a recommendation: no "Our recommendation is" and no "We recommend".',
  'Never infer that a design change improved a parameter unless the assessment supports it, never imply that every seat performs identically, and never state a benefit the evidence does not carry.',
  'Qualitative performance descriptions must not overstate or contradict the frozen evidence for the same characteristic, speaker group or seating scope: a result for one parameter, group, row or seat is never read as a result for a different one, and mixed or lower results are described at their correct scope rather than averaged into unsupported praise. Excellent positioning under one parameter does not establish excellent performance under another, a strong primary-seat result does not automatically apply to the secondary seats, and a Level 4 result for one parameter does not establish Level 4 performance for the complete system.',
  'Never use an em dash (U+2014) anywhere in client-facing copy: punctuate the sentence another way or rewrite it naturally, and never alter a figure, a product identifier or an evidence reference while doing so. The draft carries zero em dashes.',
  'Vary sentence structure and paragraph length, prefer direct active language, and use natural transitions. Never begin a sentence with Furthermore, Moreover, Additionally, Subsequently, In conclusion or It is important to note that, never open paragraph after paragraph on The system, The design, This ensures or The result, and never force a contraction into a formal passage.',
  'Never use a generic marketing phrase ("sophisticated cinematic experience", "seamless immersive sound", "unparalleled performance", "delivers exceptional immersion", "elevates the listening experience", "brings everything together"): replace it with a project-specific explanation of what was chosen, why it suits this room, what the client gains and what the engineering supports, and never invent a reason to do it.',
  'Before returning, read every section together as one document and refine the wording where it does not sound like a real cinema designer, where a sentence adds nothing, where a benefit is repeated, where a qualification is excessive or where the design intent is unclear. Never print that review, a note about a change or any explanation of your own editing.',
  'Return structured JSON only, in every section this contract requires, with no extra fields and no commentary.',
]);

/** A rejection, in the one shape every rule reports. */
export function violation(code, { section = null, detail = null, claim_ids = [] } = {}) {
  return {
    code,
    section,
    detail,
    claim_ids: Array.isArray(claim_ids) ? claim_ids : [],
  };
}