/**
 * adiLanguageLessons.js (shared)
 * ------------------------------
 * ADI LANGUAGE, part three: THE EDITORIAL LESSON CATALOGUE.
 *
 * Every lesson here is one piece of accumulated editorial knowledge: a passage
 * that read less well, the direction Sound Proof would rather it took, and the
 * reason. The reason is the part that matters. A lesson teaches judgement, and it
 * is never a sentence to reproduce.
 *
 * STATUS
 *   approved    an authorised lesson. Selectable by the writers.
 *   illustrative a lesson whose preferred direction is a shape, not wording.
 *               Selectable.
 *   proposed    recorded but not yet authorised. Never selectable.
 *   rejected    wording that must never be produced. Never selectable as guidance;
 *               it is retained so the behaviour is recognised and tested.
 *   superseded  replaced by a later lesson. Never selectable.
 *
 * Only approved and illustrative lessons can reach a writer. The selector in
 * selectAdiLanguageGuidance.js enforces that, and the regression suite proves it.
 *
 * SCOPE
 *   documents  which documents the lesson applies to.
 *   sections   which writer sections it is relevant to. An empty list means it
 *              applies wherever the subject does.
 *   conditions the evidence or configuration a lesson depends on. A condition
 *              describes when the lesson is worth applying; it never authorises a
 *              claim. Eligibility is REPORT-07D.3's and the claim validator's job.
 *
 * A lesson carries no figure, no product and no performance claim, and it can
 * never widen what may be claimed. Where a lesson and an evidence rule disagree,
 * the evidence rule wins.
 *
 * HOW A LESSON IS ADDED
 * "Add this to ADI Language" means: capture the observation, identify the preferred
 * direction, extract the transferable principle, establish its scope and
 * conditions, check it against the existing lessons, approve it, and add it here
 * with a revision entry. See docs/ADI_LANGUAGE.md.
 *
 * Written without an em dash, because this text reaches the writer prompt.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

const BOTH = Object.freeze(['proposal', 'report_design_intent']);

/** One lesson's first revision, recorded so the catalogue is always traceable. */
function v1(source, note = null) {
  return { revision: 1, recorded: '2026-12-21', source, ...(note ? { note } : {}) };
}

/**
 * THE CATALOGUE, in reference order. Stable ids are never renumbered: a new lesson
 * takes the next free id, and a replaced lesson is marked superseded rather than
 * removed, so a historical generation can always be traced to what it read.
 */
export const ADI_LANGUAGE_LESSONS = Object.freeze([
  {
    id: 'ADI-LANG-001',
    subject: '11',
    title: 'Communicating picture scale',
    status: 'approved',
    documents: BOTH,
    sections: ['decision_summary', 'overall_design', 'spatial_resolution'],
    signals: ['large_screen'],
    less_desirable: 'The single seating row faces a 120-inch 16:9 projection screen at a 57.5-degree viewing angle, giving the picture a substantial presence in the viewer\'s field of vision.',
    preferred: 'A projected image over three metres wide gives films a wonderful sense of scale and makes the most of the space available in this room.',
    lesson: 'Translate the viewing geometry into the experience the customer will appreciate. The angle substantiates the design and belongs in the technical assessment, where it adds genuine value. The commercial copy says what the size of the image does for a film in this room.',
    principle: 'A measurement is evidence for a benefit. Describe the benefit, and let the measurement live where it can be read properly.',
    conditions: 'The screen size and the seating the design actually records. Never state a width or a diagonal the evidence does not carry.',
    exceptions: 'A viewing angle may appear in the commercial copy where the angle itself is the point the customer needs to understand.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-002',
    subject: '10',
    title: 'Selling multiple subwoofers',
    status: 'approved',
    documents: BOTH,
    sections: ['dynamic_range', 'decision_summary', 'what_changes'],
    requires: ['multiple_subwoofers'],
    signals: ['front_rear_subwoofers', 'bass_priority'],
    less_desirable: 'Two subwoofers at the front and two at the rear distribute bass sources through the room.',
    preferred: 'One of the most worthwhile investments in this cinema is the inclusion of four subwoofers. Their positioning gives us greater control over the bass response throughout the seating area, allowing everyone to appreciate the weight and impact of the soundtrack.',
    lesson: 'Recognise the opportunity to explain why additional equipment is worth specifying. Select the benefit this design actually supports: consistency across the seats, output capability, extension, integration with the room, or another evidenced advantage. Do not assume every multi-subwoofer system was specified for the same reason, and do not claim a benefit the evidence does not state.',
    principle: 'A quantity is a design decision. Explain what the decision buys before describing where the boxes stand.',
    conditions: 'The subwoofer quantity and deployment the schedule records, and the specific bass evidence this design publishes. A front and rear deployment statement needs the schedule\'s own front and rear record.',
    exceptions: 'Where the design\'s benefit is extension or output rather than consistency, say that instead. The arrangement is the same; the reason is not.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-003',
    subject: '07',
    title: 'Communicating dynamic range',
    status: 'approved',
    documents: BOTH,
    sections: ['dynamic_range', 'decision_summary'],
    signals: ['strong_dynamic_range'],
    less_desirable: 'The front stage remains the limiting loudspeaker layer.',
    preferred: 'A great film soundtrack can move from the quietest conversation to an explosion of sound in a fraction of a second. The loudspeakers have been selected to reproduce that contrast and bring the excitement of the soundtrack into the cinema.',
    lesson: 'Describe the experience dynamic performance makes possible: the contrast between a quiet scene and a demanding one, and the composure to carry it. A routine comparison between engineering results does not belong in a commercial introduction. A genuine material shortfall against a requirement the customer has already agreed is stated once, plainly, in its own technical context.',
    principle: 'Lead with the contrast the customer hears. The output figures are proof of the reserve behind it, never the subject itself.',
    conditions: 'Only where this design\'s own evidence supports the output or the composure being described.',
    exceptions: 'A genuine material shortfall against an agreed requirement may be stated once, plainly and in proportion.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-004',
    subject: '09',
    title: 'Explaining identical screen loudspeakers',
    status: 'approved',
    documents: BOTH,
    sections: ['decision_summary', 'timbre_matching', 'spatial_resolution'],
    requires: ['identical_screen_speakers'],
    less_desirable: 'Three matching loudspeakers are installed across the screen channels.',
    preferred: 'One of the advantages of a dedicated cinema is the opportunity to use three identical loudspeakers across the screen. As the action moves across the picture, each channel benefits from the same loudspeaker design.',
    lesson: 'Help the customer appreciate the reason behind a deliberate product choice, because they rarely know why it matters. Use the verified model and quantity evidence. Never turn the fact of three identical loudspeakers into a complete timbre matching claim, and never claim every seat hears the same thing.',
    principle: 'A specification becomes interesting when the customer understands the problem it solves.',
    conditions: 'Three identical screen loudspeakers verified by model and quantity in the frozen evidence.',
    exceptions: 'Where the front stage uses more cabinets than channels, explain the arrangement the evidence records instead.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-005',
    subject: '05',
    title: 'Interpreting engineering achievements',
    status: 'approved',
    documents: BOTH,
    sections: ['key_performance_highlights', 'decision_summary', 'spatial_resolution', 'dynamic_range', 'timbre_matching'],
    signals: ['strong_dynamic_range', 'strong_bass_output', 'exceptional_bass_consistency'],
    less_desirable: 'The strongest results are P2, P4, P9 and P10, with the limiting result at L3.',
    preferred: 'The inclusion of six overhead loudspeakers gives this cinema a particularly convincing sense of height and space, allowing sound to travel above the audience as well as around them.',
    lesson: 'Interpret the achievement. A customer should gain an understanding they could not obtain by reading the numerical results, and the copy should never read as a parameter table. Parameter codes, grades and limiting results stay in the technical pages.',
    principle: 'The numbers are the evidence behind the story, never the story itself.',
    conditions: 'The configuration the evidence records, and the pillar the achievement belongs to. The example\'s overhead count is illustrative and is never carried to another design.',
    exceptions: 'An exceptional result may be named where it genuinely supports a purchasing decision, at exactly the scope the evidence states.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-006',
    subject: '03',
    title: 'Using film sound to explain a design',
    status: 'approved',
    documents: BOTH,
    sections: ['decision_summary', 'spatial_resolution', 'overall_design'],
    less_desirable: 'The soundtrack is organised around the five-seat layout, with a dedicated height layer extending the soundfield.',
    preferred: 'Whether it is the atmosphere of a crowded restaurant, the sound of rain falling above you or the sudden excitement of a car chase, the loudspeaker system has been designed to draw you into the world of the film.',
    lesson: 'Use familiar, believable moments from film sound to explain the value of a technical decision. Vary them intelligently and never rely repeatedly on aircraft, explosions or car chases. Recognise the value of quieter sequences, dialogue, atmosphere and a film score.',
    principle: 'A design decision becomes memorable when it is attached to a moment the customer can picture.',
    conditions: 'Only where the design actually delivers the layer or the effect being described.',
    exceptions: 'None. An illustration never authorises a claim.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-007',
    subject: '04',
    title: 'Commercial confidence without diminishing the design',
    status: 'approved',
    documents: BOTH,
    sections: ['key_performance_highlights', 'overall_design', 'decision_summary'],
    less_desirable: 'The surround and overhead groups also provide useful capability.',
    preferred: 'The additional surround and overhead loudspeakers give the filmmaker considerable freedom to place individual sounds throughout the room, creating an incredibly involving experience.',
    lesson: 'Avoid language that unintentionally diminishes the equipment being recommended. Words such as useful, adequate, acceptable and reasonable flatten a strong result into a cautious one. Enthusiasm comes from understanding the design and its benefits, not from adjectives.',
    principle: 'State what the equipment allows the filmmaker to do. That is more persuasive than any word of praise.',
    conditions: 'The channel allocation the evidence records, and the pillar the equipment belongs to.',
    exceptions: 'A level that meets the design intent is presented as the right answer, not as a compromise and not as a shortfall.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-008',
    subject: '04',
    title: 'Avoiding unnecessary negative comparisons',
    status: 'approved',
    documents: BOTH,
    sections: ['dynamic_range', 'timbre_matching', 'overall_design', 'decision_summary'],
    less_desirable: 'The loudspeakers reproduce the changes in intensity rather than flattening them.',
    preferred: 'The ability to reproduce sudden changes in intensity is a significant part of what makes a film soundtrack so exciting.',
    lesson: 'Explain the benefit directly. Do not manufacture a negative comparison or an inferior alternative merely to make a positive point, and do not define the design by what it is not.',
    principle: 'A strength stated plainly is stronger than a strength propped up against an invented weakness.',
    conditions: 'None beyond the evidence for the benefit itself.',
    exceptions: 'A genuine comparison the design evidence actually assessed may be stated objectively.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-009',
    subject: '12',
    title: 'Justifying the investment in additional equipment',
    status: 'approved',
    documents: BOTH,
    sections: ['what_changes', 'what_stays_same', 'overall_design', 'decision_summary'],
    signals: ['additional_equipment'],
    less_desirable: 'The specification includes front wide loudspeakers and six overhead loudspeakers.',
    preferred: 'The front wides bridge the gap between the screen and the side surrounds, so a sound moving across the front of the room stays continuous rather than jumping to the wall. The overheads place effects above the seating, which is where a modern soundtrack increasingly puts them.',
    lesson: 'Where the dealer has specified additional equipment, recognise the opportunity to explain its purpose: dedicated front wides, six overhead loudspeakers, additional subwoofers, larger screen loudspeakers, or a specialist installation product. The explanation must be relevant to the actual design and supported by the verified product and engineering evidence.',
    principle: 'Every element in a specification is there for a reason. The customer is paying for the reason, not the part number.',
    conditions: 'The actual installed channel allocation and products the evidence records. Product role presence alone does not establish a dedicated channel.',
    exceptions: 'Where the design is deliberately simple, say so, and do not manufacture extra equipment to justify.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-010',
    subject: '03',
    title: 'Cinema first',
    status: 'approved',
    documents: BOTH,
    sections: ['decision_summary', 'overall_design', 'spatial_resolution', 'dynamic_range', 'timbre_matching'],
    less_desirable: 'The system is equally suited to films, concerts, music and gaming.',
    preferred: 'The design is built around films, and that is where it shows: dialogue anchored to the picture, effects placed around and above the seating, and a soundtrack with the weight a cinema needs.',
    lesson: 'Sound Proof is predominantly used to design cinemas. The principal language concerns films, dialogue, soundtracks, atmosphere, cinematic scale, immersion and the enjoyment of watching films. Music listening, concerts, gaming and other uses receive emphasis only where the customer brief or the project context supports them.',
    principle: 'A design that is for everything is for nothing in particular. Say what this cinema is for.',
    conditions: 'The brief, the Optional Design Notes or the recorded design intent showing another use matters to this customer.',
    exceptions: 'A genuinely mixed-use room is written as a mixed-use room, with each use given its own supported reason.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-011',
    subject: '02',
    title: 'Individuality',
    status: 'approved',
    documents: BOTH,
    sections: ['decision_summary', 'overall_design', 'what_changes'],
    less_desirable: 'The room benefits from a well-balanced loudspeaker system that delivers an immersive experience.',
    preferred: 'The room is longer than it is wide, so the side surrounds have real distance to work with. That is what lets a sound travel past the seats instead of appearing beside them.',
    lesson: 'The customer should recognise their room, their requirements and their priorities in the copy. Two designs with the same system format can have entirely different commercial stories. Respond to the actual design decisions, the customer intentions, the constraints and the strengths, and avoid descriptions that could be transferred unchanged to almost any cinema.',
    principle: 'Specificity is the difference between a proposal and a brochure.',
    conditions: 'The room, seating and design facts the evidence records.',
    exceptions: 'Identical product schedules do not need different prose. Explain the actual deployment rather than manufacturing a difference.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-012',
    subject: '05',
    title: 'Exceptional engineering results',
    status: 'approved',
    documents: BOTH,
    sections: ['key_performance_highlights', 'dynamic_range', 'decision_summary'],
    requires: ['notable_strength'],
    excludes: ['modest_evidence'],
    signals: ['exceptional_bass_consistency', 'strong_dynamic_range'],
    less_desirable: 'Bass consistency achieves Level 4.',
    preferred: 'The bass holds together right across the seating, so the impact of a soundtrack is felt the same way wherever you sit.',
    lesson: 'Where an exceptional result genuinely supports a significant purchasing decision, explain the achievement in accessible language, at exactly the scope the evidence states. Do not routinely list parameter codes, scores and grades through the commercial narrative, and do not infer a performance improvement against an alternative design that has not been assessed.',
    principle: 'An achievement earns a sentence when it changes what the customer experiences, and keeps its own scope when it does.',
    conditions: 'The published result at its own scope, and the seats it covers.',
    exceptions: 'A result for some seats is never written as a result for all of them.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-013',
    subject: '05',
    title: 'Explain the decision, do not announce it',
    status: 'approved',
    documents: BOTH,
    sections: ['decision_summary', 'spatial_resolution', 'dynamic_range', 'timbre_matching', 'overall_design'],
    less_desirable: 'This layout optimises immersive performance. The system provides a convincing sense of movement.',
    preferred: 'Fifteen discrete channels give the processor real loudspeaker positions around and above the audience, so an effect moves through the room rather than jumping between widely spaced speakers.',
    lesson: 'A claim of quality is not an explanation. State the mechanism, the arrangement or the design decision that produces the benefit, and let the benefit follow from it.',
    principle: 'The customer believes a mechanism. They discount an adjective.',
    conditions: 'The channel count, positions or spacing the evidence records, stated only where it is the actual mechanism.',
    exceptions: 'None. An unmechanised claim is never acceptable however confident it sounds.',
    revision: v1('soundProofWritingAuthority.js, explain the decision rule'),
  },
  {
    id: 'ADI-LANG-014',
    subject: '14',
    title: 'No future-proofing and no bare foundations',
    status: 'approved',
    documents: BOTH,
    sections: [],
    less_desirable: 'The system provides a strong foundation for future growth and is fully future-proof.',
    preferred: 'If more output is needed later, the natural step would be further up the same loudspeaker family, and the room layout would not have to change.',
    lesson: 'Never write future-proof, designed for future growth or a bare strong foundation. Where an upgrade path genuinely exists, state the specific mechanism: which later addition it supports and what makes it possible today. Where there is no real upgrade path, omit the point.',
    principle: 'A promise about the future is only credible as a description of a mechanism that exists now.',
    conditions: 'A genuinely available upgrade path the design supports.',
    exceptions: 'None.',
    revision: v1('soundProofWritingAuthority.js, AI writing habits rule'),
  },
  {
    id: 'ADI-LANG-015',
    subject: '06',
    title: 'Movement needs a mechanism',
    status: 'approved',
    documents: BOTH,
    // ADI-LANGUAGE-01B: offered where the design's own published spatial results
    // are strong. The signal only ranks this lesson; it authorises no claim.
    sections: ['spatial_resolution', 'decision_summary'],
    signals: ['strong_spatial_resolution'],
    less_desirable: 'The system delivers a convincing sense of movement and a truly immersive soundfield.',
    preferred: 'With surrounds along both side walls and four overheads above the seating, an effect can travel from the screen, past the audience and over their heads without a gap.',
    lesson: 'Never claim a convincing sense of movement, immersion or a soundfield unless the channel count, position or spacing that creates it is stated in the same sentence or the one before it.',
    principle: 'A spatial claim is a description of where the loudspeakers are and what that allows.',
    conditions: 'The positions and channels the evidence records.',
    exceptions: 'None.',
    revision: v1('soundProofWritingAuthority.js, explain the decision rule'),
  },
  {
    id: 'ADI-LANG-016',
    subject: '02',
    title: 'Personalisation stays proportionate',
    status: 'approved',
    documents: BOTH,
    sections: ['decision_summary', 'overall_design'],
    signals: ['recorded_customer_priority', 'family_shared_use'],
    less_desirable: 'This cinema has been created for the family to gather together and share precious evenings of entertainment and memories.',
    preferred: 'The brief asked for a room that works for films on a Friday night and for the children during the day, so the seating is arranged to keep the screen comfortable from both rows.',
    lesson: 'Personalisation comes from understanding the room, the requirements and the circumstances, and explaining why the design suits them. An ordinary requirement is not presented as an unusual motivation. Do not keep returning to the family, their evenings together or their emotional relationship with watching films. Where the customer has a genuinely specific requirement, explain how it shaped the design.',
    principle: 'Personal means specific to this customer, not sentimental about them.',
    conditions: 'A requirement, priority or constraint the brief actually records.',
    exceptions: 'Where the brief itself is warm and personal in tone, a warmer register may be matched without becoming sentimental.',
    revision: v1('PROPOSAL-05, personalisation principle'),
  },
  {
    id: 'ADI-LANG-017',
    subject: '14',
    title: 'Cinema terminology',
    status: 'approved',
    documents: BOTH,
    sections: [],
    less_desirable: 'The image is displayed on a 130-inch screen, and every listening position benefits from the soundfield.',
    preferred: 'The 130-inch screen gives the picture real presence, and the seats nearest the screen still sit comfortably within the viewing angle.',
    lesson: 'Say screen for the physical screen, and picture or image only for what is displayed and its characteristics. Say seats rather than listening positions in ordinary client-facing prose, and dialogue where speech intelligibility is the subject. A projection screen size is always WIDTH, never a diagonal.',
    principle: 'Use the words a designer uses with a client, and never the words a measurement tool uses.',
    conditions: 'None. This is a permanent terminology rule.',
    exceptions: 'Technical pages keep their technical vocabulary.',
    revision: v1('PROPOSAL-05, professional cinema terminology'),
  },
  {
    id: 'ADI-LANG-018',
    subject: '03',
    title: 'One shared experience, not a row comparison',
    status: 'approved',
    documents: BOTH,
    sections: ['decision_summary', 'overall_design', 'timbre_matching', 'dynamic_range'],
    excludes: ['single_seating_row'],
    less_desirable: 'The front row achieves a higher result than the rear row, which is slightly weaker across the assessed parameters.',
    preferred: 'Both rows sit within a comfortable distance of the screen, and the loudspeaker layout covers the whole seating area rather than favouring one part of the room.',
    lesson: 'Where the evidence supports it, describe performance across the listening area as a whole. Do not repeatedly distinguish front from rear rows, or primary from secondary seats, simply because the engineering data does. Discuss an individual seat or group only where there is a genuine design reason or a material difference the customer should understand.',
    principle: 'A cinema is shared. Write the room the audience sits in, not the spreadsheet it was assessed on.',
    conditions: 'Evidence covering the seating area described, at the scope it states.',
    exceptions: 'A genuine difference the customer needs to understand is explained once, plainly, at its own scope.',
    revision: v1('PROPOSAL-05, consider the whole cinema'),
  },
  {
    id: 'ADI-LANG-019',
    subject: '14',
    title: 'Never expose the work',
    status: 'approved',
    documents: BOTH,
    sections: [],
    less_desirable: 'Based on the available evidence, the design supports the claim that the front stage has sufficient headroom.',
    preferred: 'The front stage has the headroom to carry a demanding soundtrack without losing its composure.',
    lesson: 'No sentence may refer to the evidence, the assessment, the report\'s own method, validation, a claim boundary, an instruction, or what this copy may or may not say. A benefit the evidence does not support is left out. It is never explained away.',
    principle: 'The customer is reading about their cinema, not about how the document was produced.',
    conditions: 'None. This is a permanent rule.',
    exceptions: 'None.',
    revision: v1('noAiCommentaryAuthority.js, permanent rule'),
  },
  {
    id: 'ADI-LANG-020',
    subject: '14',
    title: 'Punctuation and connectives',
    status: 'approved',
    documents: BOTH,
    sections: [],
    less_desirable: 'Furthermore, the system delivers substantial headroom, particularly across the front stage.',
    preferred: 'The front stage also carries substantial headroom, which is what a demanding soundtrack asks of it.',
    lesson: 'Never write an em dash anywhere in client-facing copy. Never open a sentence with Furthermore, Moreover, Additionally, Subsequently, In conclusion or It is important to note that. Use a full stop, a comma, or rewrite the sentence.',
    principle: 'A stock connective is a machine\'s way of joining two ideas. A designer joins them with the idea itself.',
    conditions: 'None. This is a permanent rule and it is enforced mechanically.',
    exceptions: 'None.',
    revision: v1('writerNaturalWritingStandard.js, sentence craft'),
  },
  {
    id: 'ADI-LANG-021',
    subject: '04',
    title: 'Sell the cinema, then show why it is true',
    status: 'approved',
    documents: ['report_design_intent'],
    sections: ['decision_summary'],
    less_desirable: 'The design meets the requirements set out in the assessment and performs consistently across the assessed parameters.',
    preferred: 'The result is a room where a quiet, dialogue-led scene holds your attention and a demanding one arrives with real weight. That comes from the loudspeaker arrangement and the bass system working as one.',
    lesson: 'A report the client is reading while considering a significant investment opens as a commercial introduction proved by the engineering. Choose the decisions that make this cinema commercially interesting, say what the client will notice in a film, and connect it to the design choice that makes it possible. The detailed technical assessment that follows stays complete, accurate and impartial.',
    principle: 'The opening earns the reader\'s attention for the evidence that follows.',
    conditions: 'Only the strengths this design\'s own evidence supports.',
    exceptions: 'A genuine material shortfall against an agreed requirement is stated once, plainly.',
    revision: v1('REPORT-07D.2 commercial authority'),
  },
  {
    id: 'ADI-LANG-022',
    subject: '14',
    title: 'Measured vocabulary, not superlatives',
    status: 'approved',
    documents: BOTH,
    sections: [],
    less_desirable: 'The system delivers exceptional, remarkably powerful and incredibly seamless performance throughout.',
    preferred: 'The bass reaches low enough to give a soundtrack its weight, and it stays consistent across the seating.',
    lesson: 'Do not reach for a superlative where a plain word is true. Write strong, close, consistent, useful or clear, and where a result exists write the result itself. Never stack two strong words in one sentence, and never use a superlative in place of a figure the evidence already supplies.',
    principle: 'The evidence is the strongest thing the copy has. Let it carry the emphasis.',
    conditions: 'None.',
    exceptions: 'One strong word in a document is emphasis. It is never three.',
    revision: v1('NATURAL_MEASURED_LANGUAGE_RULE'),
  },
  {
    id: 'ADI-LANG-023',
    subject: '05',
    title: 'A principle is not a promise',
    status: 'approved',
    documents: BOTH,
    sections: ['decision_summary', 'spatial_resolution', 'dynamic_range', 'timbre_matching', 'overall_design'],
    less_desirable: 'Distributing the subwoofers guarantees even bass in every seat.',
    preferred: 'Spreading the subwoofers around the room helps manage the room\'s own low-frequency behaviour, which is why the design places them as it does.',
    lesson: 'An established engineering principle may be explained confidently on its own terms, without waiting for a high Performance Level. It is never turned into a promise about this design: never write that the design delivers the benefit, never invent an improvement, and never guarantee performance the evidence does not state. Where the evidence does state a result, the principle explains it and the result is stated once, at its own scope.',
    principle: 'A principle explains why the approach is right. Only the evidence says what this room achieved.',
    conditions: 'None for the principle. The evidence for any stated result.',
    exceptions: 'None.',
    revision: v1('NATURAL_PRINCIPLE_EXPLANATION_RULE'),
  },
  {
    id: 'ADI-LANG-024',
    subject: '09',
    title: 'Dialogue comes from the picture',
    status: 'approved',
    documents: BOTH,
    sections: ['decision_summary', 'timbre_matching', 'overall_design'],
    requires: ['front_stage_behind_screen'],
    signals: ['dialogue_priority'],
    less_desirable: 'The centre channel reproduces dialogue.',
    preferred: 'Because the centre loudspeaker sits behind the screen, a voice comes from the face on screen rather than from somewhere below or beside it, and it stays there as the scene moves.',
    lesson: 'Dialogue is what the audience follows the film with. Explain why the centre loudspeaker and the acoustically transparent screen matter to that, and never claim intelligibility or dialogue stability the evidence does not establish.',
    principle: 'The most ordinary fact about a cinema is often the one the customer has never had explained.',
    conditions: 'The screen construction and the centre loudspeaker the design records.',
    exceptions: 'Where there is no centre loudspeaker or no acoustically transparent screen, write nothing about it.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-025',
    subject: '12',
    title: 'Rejected: every channel as a dedicated claim',
    status: 'rejected',
    documents: BOTH,
    sections: [],
    less_desirable: 'Every channel in the room is served by its own dedicated Artcoustic loudspeaker, so a soundtrack is reproduced across the whole space rather than concentrated at the screen.',
    preferred: null,
    lesson: 'Rejected. A dedicated channel is established by the installed channel allocation, never by the presence of a product role. Wording that claims every channel is independently served, or that the whole space is covered as a result, overstates what a role count establishes. It must never be produced.',
    principle: 'A role in the schedule is not an installed channel.',
    conditions: 'Never selectable. Retained so the behaviour is recognised and tested.',
    exceptions: 'None.',
    revision: v1('REPORT-07E, superseded deterministic paragraph'),
  },
  {
    id: 'ADI-LANG-026',
    subject: '05',
    title: 'Rejected: a parameter table as a strength',
    status: 'rejected',
    documents: BOTH,
    sections: [],
    less_desirable: 'Spatial Resolution is a genuine strength of this design. The strongest results are P2, P4, P9 and P10, with the limiting result at L3.',
    preferred: null,
    lesson: 'Rejected. A list of parameter codes, grades and a limiting result is the technical assessment, not a commercial observation. It tells the customer nothing they can picture, and it exposes the assessment in a document meant to communicate the cinema.',
    principle: 'The assessment belongs in the technical pages. The commercial copy interprets it.',
    conditions: 'Never selectable. Retained so the behaviour is recognised and tested.',
    exceptions: 'None.',
    revision: v1('REPORT-07E discussion'),
  },
  {
    id: 'ADI-LANG-027',
    subject: '12',
    title: 'The scalability of the Artcoustic range',
    status: 'approved',
    documents: BOTH,
    sections: ['what_changes', 'what_stays_same', 'overall_design', 'decision_summary', 'dynamic_range', 'presented_options'],
    signals: ['different_sizes_across_roles', 'mixed_screen_models', 'long_listening_distance', 'compact_room', 'large_screen'],
    less_desirable: 'The larger, more expensive loudspeaker is the better recommendation because it has the greater output capability.',
    preferred: 'The range allows the loudspeaker specification to be tailored to the size of the screen, the listening distance and the performance required in this cinema, so the models specified here provide the output required at the seats while making efficient use of the space available behind the screen.',
    lesson: 'The Artcoustic range is scalable, and intelligent specification means choosing the model that achieves the intended result for this particular room. Scale the specification to the screen size, the installation space, the listening distance, the room, the required output and the performance objective, then explain that reasoning. A larger or more expensive model is not automatically the better recommendation, and a smaller model that comfortably fulfils the brief is an equally positive design decision. Where a statement is made that a model achieves a particular performance target, it rests on the authoritative product assessment and the published evidence. Never claim unlimited listening distance, universal suitability or a guaranteed target.',
    principle: 'Intelligent specification is choosing the right model for this cinema, not the largest one available.',
    conditions: 'The models, quantities and positions the frozen evidence records, the product assessment that establishes their capability, and the screen size, installation space and listening distance the design records.',
    exceptions: 'Where the design genuinely called for a more capable model to serve a larger screen or a longer listening distance, say so, and say why.',
    revision: v1('Section 1C, scalability of the Artcoustic range'),
  },
  {
    id: 'ADI-LANG-028',
    subject: '12',
    title: 'Artcoustic sensitivity and efficiency',
    status: 'approved',
    documents: BOTH,
    sections: ['what_changes', 'what_stays_same', 'overall_design', 'decision_summary', 'dynamic_range', 'presented_options'],
    requires: ['output_demand'],
    signals: ['output_demand', 'long_listening_distance'],
    less_desirable: 'Because Artcoustic loudspeakers are highly sensitive, the system has greater dynamic headroom, lower distortion and better sound quality than the alternatives.',
    preferred: 'One of the advantages of Artcoustic high-sensitivity loudspeaker designs is their ability to deliver substantial cinema sound levels with relatively modest amplifier power requirements.',
    lesson: 'Sensitivity relates loudspeaker output to amplifier power at a given listening distance, and it is part of the rationale behind an Artcoustic selection. Where the actual specification supports it, explain that a high-sensitivity design reaches the required cinema sound levels without making unreasonable demands of the amplification. Do not derive extra headroom, lower distortion, reduced compression, lower electricity consumption or superior sound quality from sensitivity alone. Never invent a sensitivity figure, an amplifier rating or a comparison, and take every figure from the authoritative product and engineering evidence.',
    principle: 'Sensitivity explains how the required level is reached with the amplification specified. It says nothing more than that.',
    conditions: 'The sensitivity, the amplifier power and the output capability that the authoritative product data and this design\'s own evidence state.',
    exceptions: 'Where the amplification is genuinely modest for the output achieved, that is worth one sentence. It is not worth repeating in every section.',
    revision: v1('Section 1C, Artcoustic sensitivity and efficiency'),
  },
  {
    id: 'ADI-LANG-029',
    subject: '12',
    title: 'Celebrate the specified product on its own merits',
    status: 'approved',
    documents: BOTH,
    // PERMANENT: this principle is delivered with every writing task in the
    // permanent principles block, so it never competes for one of the three
    // conditional lesson positions. The record keeps its stable id, its scope and
    // its history, and the selector never returns it as a conditional lesson.
    permanent: true,
    sections: ['what_changes', 'what_stays_same', 'overall_design', 'decision_summary', 'dynamic_range', 'presented_options'],
    less_desirable: 'This system is an excellent starting point, a straightforward entry into the Artcoustic range that leaves room to grow later.',
    preferred: 'The loudspeakers specified here were chosen for this room, and they do what this cinema asks of them.',
    lesson: 'The purpose of commercial writing is to explain why the selected product is appropriate, desirable and worth the customer investment. Any additional capability may be celebrated where it is relevant and verified. The absence of that capability in another product is never automatically turned into a criticism, a compromise or an implied deficiency. An appropriately specified smaller cinema is a successful and complete cinema in its own right. Avoid suggesting that the specified system is an entry point, a basic solution, a stepping stone, a compromise or a future upgrade opportunity. Apply the principle across loudspeaker models, arrays, cabinet sizes, amplification, subwoofer quantities, speaker layouts, seating arrangements and performance levels. It never overrides the requirement to report a genuine material shortfall against an agreed customer requirement.',
    principle: 'A product is recommended because it suits this cinema. Nothing about that is provisional.',
    conditions: 'Every design. It is a permanent editorial principle, and it authorises no claim.',
    exceptions: 'A genuine material shortfall against an agreed customer requirement is still stated once, plainly.',
    revision: v1('ADI-LANG-01B, commercial positioning of the specified product'),
  },
  {
    id: 'ADI-LANG-030',
    subject: '05',
    title: 'Reserve already spent is not spare output',
    status: 'approved',
    documents: BOTH,
    sections: ['dynamic_range', 'timbre_matching', 'overall_design', 'decision_summary'],
    // REPORT-08E. Relevance only, and narrowly scoped: this lesson is offered where
    // the Parameter 14 assessment published both a selected target and a
    // post-equalisation capability, which is its own stated condition. It is not
    // offered merely because a design owns a subwoofer, and it gates nothing, so a
    // modest result that published the pair still receives it.
    signals: ['published_output_assessment'],
    less_desirable: 'The subwoofers give useful headroom above the selected target, so the system has spare output to draw on when a soundtrack demands it.',
    preferred: 'The subwoofers are specified to meet the selected output target at the reference position, allowing for the equalisation this room needs and the safety margin the assessment applies.',
    lesson: 'A published output capability is assessed after the positive equalisation demand and the applicable safety margin have already been deducted. The difference between that capability and the selected target is therefore not spare playback headroom, spare capacity or a reserve the customer still has in hand, and describing it as one counts the same allowance twice and overstates what is being supplied. State that the selected target is met, and let the published capability stand on its own where the technical page states it. Never derive an output claim from the gap, never attach a figure to it, and never suggest that the output capability is available at the extension frequency: extension and output are separate assessments of the same system.',
    principle: 'An allowance that has already been spent is never described as something still available.',
    conditions: 'Where a selected output target and a predicted post-EQ capability are both published. The level, the target and the capability are stated exactly as published, and the lesson changes wording only.',
    exceptions: 'A genuine shortfall against the selected target is stated plainly, and the conditions the capability was assessed under may be explained.',
    revision: v1('REPORT-08E, subwoofer reserve and equalisation allowance'),
  },
  {
    id: 'ADI-LANG-031',
    subject: '10',
    title: 'Separate how loud from how deep, in plain words',
    status: 'approved',
    documents: BOTH,
    sections: ['dynamic_range', 'timbre_matching', 'overall_design', 'decision_summary'],
    // Relevance only: a design with subwoofers and published bass output reaches
    // this lesson more often. It gates nothing.
    signals: ['multiple_subwoofers', 'strong_bass_output', 'bass_priority'],
    less_desirable: 'The subwoofers deliver deep, powerful bass with plenty of extension and impact throughout the room.',
    preferred: 'The bass reaches the extension this design is assessed at, and there is enough output at the seating to give a soundtrack its weight.',
    lesson: 'How loud the bass will go and how deep it reaches are two separate questions, and each has its own listening consequence. A system can reach a low note quietly, and it can play loudly without reaching that note at all. Explain the two as the two answers they are, in words a customer already understands: the weight behind an explosion, and the low rumble underneath it. Never let one figure stand for both, never join them into a single claim about the bass, and take both from the published evidence at its own scope. Where only one of the two is established, say only that one.',
    principle: 'Impact and reach are different answers, so they are never written as one.',
    conditions: 'Where the published evidence states an output capability, an extension, or both. The wording changes; no figure is derived.',
    exceptions: 'A design assessed at a single bass parameter receives that one answer, stated plainly, with no compensating remark about the other.',
    revision: v1('ADI-KNOW-03, from the Education Library note E-USE-03'),
  },
  {
    id: 'ADI-LANG-032',
    subject: '04',
    title: 'Put the decisions before the expenditure',
    status: 'approved',
    documents: BOTH,
    sections: ['decision_summary', 'presented_options', 'overall_design', 'what_changes'],
    signals: ['architectural_priority'],
    less_desirable: 'Before you commit to the equipment, it is worth considering the room, the seating and the cable routes, which can all still be changed at this stage.',
    preferred: 'The seating and the screen position were settled first, which is why the system suits this room rather than being fitted around it afterwards.',
    lesson: 'A physical choice the customer already understands carries the value of deciding early: where the seats sit, where the screen hangs, where the cables run, how deep the front wall is built. Explain that resolving these on paper costs nothing and constrains everything that follows, and that the system was then chosen for the room that resulted. Keep it to the decision this project actually recorded. Never promise a saving, a discount or a figure, never present early decisions as a reason to postpone anything, and never imply the design work exists to reduce the customer\'s spend.',
    principle: 'The cheapest moment to change the geometry is before it is built.',
    conditions: 'A recorded decision about seating, screen position, front wall construction or services. No cost basis is ever stated.',
    exceptions: 'Where the geometry is fixed by the building, the constraint is explained as the reason for the design, not as a saving.',
    revision: v1('ADI-KNOW-03, from the Education Library note E-VAL-01'),
  },
  {
    id: 'ADI-LANG-033',
    subject: '06',
    title: 'One bounded analogy, and no more',
    status: 'approved',
    documents: BOTH,
    sections: ['spatial_resolution', 'decision_summary'],
    signals: ['strong_spatial_resolution'],
    less_desirable: 'The array works like a spotlight, throwing sound into the room the way light fills a space, so the whole room is covered evenly.',
    preferred: 'The array concentrates its output across the seating rather than spreading it along the walls, which is why the aim matters more than the nominal angle.',
    lesson: 'A familiar comparison can carry one property of a design decision, and it must stop there. The Education Library compares distribution with light to explain where sound is directed, and never uses the comparison to say anything about output, frequency or tonal character. Choose the one property the comparison genuinely explains, state it, and return to the design itself. Never let a comparison become an acoustic model, never extend it to a second property, and never let it stand in place of the assessed result.',
    principle: 'An analogy is a way in, not an explanation. The design is the explanation.',
    conditions: 'Where a distribution, coverage or directivity decision needs introducing. It states no figure and no result.',
    exceptions: 'A design whose evidence already states the result plainly needs no comparison at all.',
    revision: v1('ADI-KNOW-03, from the Education Library note E-ARR-01'),
  },
  {
    id: 'ADI-LANG-034',
    subject: '13',
    title: 'One decision protecting another',
    status: 'approved',
    documents: BOTH,
    sections: ['overall_design', 'what_changes', 'decision_summary'],
    signals: ['architectural_priority'],
    less_desirable: 'The subwoofers are positioned to avoid interfering with the screen assembly.',
    preferred: 'The bass positions were kept clear of the screen wall, so the picture stays as it should while the bass sits where the room wants it.',
    lesson: 'Where the design records one decision taken to protect another part of the cinema, say so: the depth reserved behind the screen, the bass positions kept clear of the fabric, the mounting chosen so the aim survives the finishes. It shows two disciplines considered together rather than equipment listed. State only the decision the record carries, explain what it protects in the customer\'s terms, and claim no immunity from a physical effect and no result that the evidence does not state.',
    principle: 'A considered cinema is one where the parts were thought about together.',
    conditions: 'A recorded decision about clearance, construction, mounting or position that protects another part of the design.',
    exceptions: 'Where no such decision is recorded, the arrangement is described as it stands and no protective intent is invented.',
    revision: v1('ADI-KNOW-03, from the Education Library note E-SCR-02'),
  },
  {
    id: 'ADI-LANG-035',
    subject: '14',
    title: 'Know when the detail adds nothing',
    status: 'approved',
    documents: BOTH,
    sections: ['dynamic_range', 'timbre_matching'],
    less_desirable: 'The processor applies a 4th order Linkwitz-Riley filter at 80 Hz to every channel group before summation across the seating area.',
    preferred: 'The bass is handed to the subwoofers at a point the loudspeakers handle comfortably, which is why the screen channels keep their composure.',
    lesson: 'A technical detail earns its place only when it changes what the customer understands or expects to hear. Where the design records a setting, a filter, a construction or a measurement that makes no difference to the experience being described, leave it out rather than proving it was considered. Keep the detail that explains the decision and drop the detail that only demonstrates the work. This is a judgement about the copy, never permission to omit a material shortfall or an agreed requirement.',
    principle: 'A detail the customer cannot use makes the cinema sound smaller, not more considered.',
    conditions: 'Any section where a recorded technical setting could be described. It removes nothing from the evidence and states no result.',
    exceptions: 'A detail the customer asked about, or one that explains a material limit, is always kept.',
    revision: v1('ADI-KNOW-03, from the Education Library note E-DIA-03 and D10'),
  },
]);

/**
 * THE EDITORIAL WEIGHT of a lesson. ADI-LANGUAGE-01B.
 *
 * When two lessons are equally relevant to the sections and to the cinema, the
 * writer still has to choose which three it receives. That choice must not fall to
 * the order of this file: a lesson added today would then be permanently beaten by
 * one added last year. So the author states, once, how central each lesson is:
 *
 *   3  the lesson the document is usually strongest for (picture scale, bass,
 *      dynamic range, identical screen loudspeakers, dialogue)
 *   2  a frequent, broadly useful commercial lesson
 *   1  a narrower or more situational lesson
 *   0  no declared weight (the default)
 *
 * This is a declared editorial property, not catalogue chronology. It is stable
 * when the catalogue is reordered, and equal weights are still broken by a stable
 * hash of the id, so nothing depends on position.
 */
export const ADI_LANGUAGE_LESSON_WEIGHTS = Object.freeze({
  'ADI-LANG-001': 3,
  'ADI-LANG-002': 3,
  'ADI-LANG-003': 3,
  'ADI-LANG-004': 3,
  'ADI-LANG-005': 2,
  'ADI-LANG-006': 2,
  'ADI-LANG-007': 2,
  'ADI-LANG-008': 1,
  'ADI-LANG-009': 2,
  'ADI-LANG-010': 2,
  'ADI-LANG-011': 2,
  'ADI-LANG-012': 2,
  'ADI-LANG-013': 2,
  'ADI-LANG-014': 1,
  'ADI-LANG-015': 1,
  'ADI-LANG-016': 1,
  'ADI-LANG-017': 1,
  'ADI-LANG-018': 1,
  'ADI-LANG-019': 1,
  'ADI-LANG-020': 1,
  'ADI-LANG-021': 2,
  'ADI-LANG-022': 1,
  'ADI-LANG-023': 1,
  'ADI-LANG-024': 3,
  'ADI-LANG-025': 0,
  'ADI-LANG-026': 0,
  'ADI-LANG-027': 2,
  'ADI-LANG-028': 2,
  'ADI-LANG-029': 3,
  'ADI-LANG-030': 2,
  'ADI-LANG-031': 2,
  'ADI-LANG-032': 2,
  'ADI-LANG-033': 1,
  'ADI-LANG-034': 1,
  'ADI-LANG-035': 1,
});

/** One lesson's declared editorial weight, or 0. */
export function adiLanguageLessonWeight(id) {
  return ADI_LANGUAGE_LESSON_WEIGHTS[id] ?? 0;
}

/** Every lesson id, in catalogue order. */
export const ADI_LANGUAGE_LESSON_IDS = Object.freeze(ADI_LANGUAGE_LESSONS.map((entry) => entry.id));

/** The statuses a writer may ever receive. */
export const ADI_LANGUAGE_SELECTABLE_STATUSES = Object.freeze(['approved', 'illustrative']);

/** Look a lesson up by its stable id. */
export function adiLanguageLesson(id) {
  return ADI_LANGUAGE_LESSONS.find((entry) => entry.id === id) || null;
}

/** True only when a lesson may reach a writer. */
export function isSelectableLesson(lesson) {
  return Boolean(lesson) && ADI_LANGUAGE_SELECTABLE_STATUSES.includes(lesson.status);
}

export default ADI_LANGUAGE_LESSONS;