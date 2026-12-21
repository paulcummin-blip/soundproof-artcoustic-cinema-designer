/**
 * adiLanguageSubjects.js (shared)
 * -------------------------------
 * ADI LANGUAGE, part two: the sixteen editorial subjects.
 *
 * Each subject holds the consolidated editorial principles for one area of the
 * work: how Sound Proof writes, how it thinks about cinema, and how it sells an
 * Artcoustic cinema. The principles are consolidated from the authorities that
 * already exist, and they are referenced rather than restated wherever an
 * authority already owns a rule:
 *
 *   - voice, customer and commercial confidence: docs/adi/PROPOSAL_EDITORIAL_PRINCIPLES.md
 *     and writerNaturalWritingStandard.js (PROPOSAL-05)
 *   - cinema and engineering-to-benefit principles: soundProofWritingAuthority.js
 *   - pillar responsibilities and evidence eligibility: reportCommercialWritingAuthority.js
 *     (REPORT-07D.2) and adiPillarCommentary.js (REPORT-07D.3)
 *
 * A subject states editorial direction only. It carries no figure, no product, no
 * performance claim and no eligibility rule, and it can never widen what may be
 * claimed. Where a subject and an evidence rule disagree, the evidence rule wins.
 *
 * `sections` lists the writer sections a subject is relevant to. `always: true`
 * marks the subjects that every writing task receives.
 *
 * `owns` marks the section a subject is the primary editorial guidance for. A
 * subject that owns a section the writer was given is prioritised over one that
 * merely supports it, so a proposal that writes the three pillars always receives
 * the pillar guidance it needs rather than whichever broad subject scored highest.
 *
 * Written without an em dash, because this text reaches the writer prompt.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/** Every subject, in the order the reference document presents them. */
export const ADI_LANGUAGE_SUBJECTS = Object.freeze([
  {
    id: '01',
    key: 'voice',
    title: 'Our voice and personality',
    always: true,
    documents: ['proposal', 'report_design_intent'],
    sections: [],
    conciseLines: [
      'Keep one designer’s voice. Vary openings, rhythm and endings. Avoid tidy summaries every time.',
      'Use concrete nouns and active verbs. Say it aloud. State the benefit without hedging or superlatives.',
    ],
    lines: [
      'Write as one designer, not as a document type. The proposal and the report are the same person speaking to the same client at different moments.',
      'Vary sentence length and paragraph shape. Never open paragraph after paragraph the same way, and never let every paragraph close on a polished summary line.',
      'Prefer the concrete noun and the active verb to the abstract construction. If a sentence would not be said aloud to a client, rewrite it.',
      'Confidence is a plain statement of what the design does. It is never a superlative, and never a hedge stacked on a hedge.',
    ],
  },
  {
    id: '02',
    key: 'customer',
    title: 'Understanding the customer',
    always: false,
    documents: ['proposal', 'report_design_intent'],
    sections: ['decision_summary', 'what_stays_same', 'what_changes', 'overall_design', 'presented_options'],
    signals: ['recorded_customer_priority', 'family_shared_use'],
    lines: [
      'The customer is investing a significant sum in an experience, not buying a list of equipment. What they care about is how a film will feel in that room.',
      'Personalisation comes from understanding the room, the requirements and the intended use, and it stays proportionate to what the brief actually records. An ordinary requirement is not dressed up as a distinctive motivation.',
      'Where the brief records a genuine priority, explain how it shaped the design. Where it records nothing, write about the cinema itself and invent no customer.',
      'The customer should recognise their own room and their own priorities in the copy without being told that their room and priorities have been recognised.',
    ],
  },
  {
    id: '03',
    key: 'cinema_experience',
    title: 'The cinema experience',
    always: false,
    documents: ['proposal', 'report_design_intent'],
    sections: ['decision_summary', 'spatial_resolution', 'overall_design', 'key_performance_highlights'],
    signals: ['family_shared_use'],
    lines: [
      'These are cinemas. The default subject is films: dialogue, atmosphere, a score, a quiet scene, a demanding one, and the pleasure of watching a film properly in a room built for it.',
      'Describe the experience the design makes possible, then the design decision that makes it possible. Never the reverse.',
      'Use believable moments from film sound rather than abstract descriptions of sound. Vary them, and never rely on explosions, aircraft and car chases as the standard illustration.',
      'A beautifully recorded quiet scene can be as impressive as a loud one. Atmosphere, tension and dialogue are the equal of impact.',
      'Music, gaming and other uses earn emphasis only where the brief or the recorded design intent shows they matter to this customer.',
    ],
  },
  {
    id: '04',
    key: 'commercial_confidence',
    title: 'Commercial confidence and selling the design',
    always: false,
    documents: ['proposal', 'report_design_intent'],
    sections: ['decision_summary', 'what_changes', 'key_performance_highlights', 'overall_design', 'presented_options'],
    lines: [
      'This is a commercial document. Its job is to help the customer understand what the design gives them and why it is worth having, so they can decide what to spend against their own priorities.',
      'Sell the experience, then prove it with the engineering. The evidence is the proof. The experience is the story.',
      'Every design decision that costs money deserves a reason the customer can feel: what the extra loudspeaker, the further subwoofer or the larger screen actually does for a film.',
      'Never diminish the equipment being recommended. Words such as useful, adequate, acceptable and reasonable flatten a strong result into a cautious one, and a level that meets the design intent is presented as the right answer rather than a compromise.',
      'A lower result is not a poor cinema. Explain what it means for this room, keep the value of the whole design intact, and never imply that only the highest level is worth having.',
      'Do not manufacture an inferior alternative in order to make a positive point. State the benefit directly and let the design speak.',
    ],
  },
  {
    id: '05',
    key: 'engineering_to_benefit',
    title: 'Translating engineering into customer benefits',
    always: true,
    documents: ['proposal', 'report_design_intent'],
    sections: [],
    lines: [
      'The engineering is the evidence. The customer never reads a parameter for its own sake; they read what it does for a film in their room.',
      'For every result used, say what it establishes and what the customer will notice because of it. A sentence that reports a measurement has not finished yet.',
      'Interpret, do not recite. Parameter codes, grades and scores belong in the technical pages, and the commercial copy interprets the achievement behind them.',
      'Keep the distinctions the evidence keeps. Output capability is not quiet detail resolution. Seat-to-seat tonal consistency is not complete timbre matching. Dialogue and bass are not proof of any of the three pillars.',
      'Explain an established engineering principle confidently on its own terms. Never turn a principle into a promise about this design, and never attach a level or a figure to it.',
      'Where the evidence does not support a benefit, leave it out. Never explain away a missing claim.',
    ],
  },
  {
    id: '06',
    key: 'spatial_resolution',
    title: 'Spatial Resolution',
    always: false,
    documents: ['proposal', 'report_design_intent'],
    owns: ['spatial_resolution'],
    sections: ['spatial_resolution', 'decision_summary'],
    lines: [
      'Spatial Resolution is the placing, separation and movement of sound in the three-dimensional space around and above the audience, and the continuity of the front stage across the width of the picture.',
      'Write it as what the customer hears: an effect placed exactly where the action is, sound that travels around and above them, a soundfield that reaches beyond the edges of the picture, and an immersion that holds.',
      'Explain why this design\'s own arrangement produces that: where the loudspeakers are, what the additional positions allow the filmmaker to do, and how the seating sits within it.',
      'Never open on a position falling inside a recommended limit or a placement zone. Geometry substantiates the benefit; it is not the benefit.',
      'Never claim a convincing sense of movement unless the channel count, position or spacing that creates it is stated in the same sentence or the one before it.',
    ],
  },
  {
    id: '07',
    key: 'dynamic_range',
    title: 'Dynamic Range',
    always: false,
    documents: ['proposal', 'report_design_intent'],
    owns: ['dynamic_range'],
    sections: ['dynamic_range', 'decision_summary'],
    lines: [
      'Dynamic Range is the contrast between the quietest and the most demanding moments of a soundtrack, and the ability to reproduce that contrast at the intended listening level.',
      'Explain both ends. The quiet end is atmosphere, fine detail, a delicate passage of score and dialogue heard clearly. The loud end is scale, impact and physical weight. The contrast between them is the point.',
      'Output capability is the reserve behind the demanding end. It is never evidence that quiet detail is resolved finely, and it is never a comparison of the screen and non-screen groups\' maximum output.',
      'Claim headroom, effortless reproduction or reference capability only where this project\'s own evidence specifically supports it.',
      'State an output figure once, as proof of output capability, where the figure itself helps the customer. Never as a list of levels.',
    ],
  },
  {
    id: '08',
    key: 'timbre_matching',
    title: 'Timbre Matching',
    always: false,
    documents: ['proposal', 'report_design_intent'],
    owns: ['timbre_matching'],
    sections: ['timbre_matching', 'decision_summary'],
    lines: [
      'Timbre Matching is natural and consistent sound: a voice or an effect keeping its character as the loudspeakers hand it on, and tonal consistency across the seating.',
      'Write the benefit the customer hears first, then the evidence behind it, at exactly the scope that evidence holds.',
      'Three identical screen loudspeakers are a design fact, not the whole of timbre matching. Use the strongest relevant evidence this design has.',
      'Keep the two tonal results apart: seat-to-seat consistency within one loudspeaker group is not a comparison between groups.',
      'Never claim that every seat hears the same thing unless this project\'s own results state it for those seats.',
    ],
  },
  {
    id: '09',
    key: 'dialogue',
    title: 'Dialogue and the front soundstage',
    always: false,
    documents: ['proposal', 'report_design_intent'],
    sections: ['decision_summary', 'spatial_resolution', 'timbre_matching', 'overall_design'],
    signals: ['dialogue_priority'],
    lines: [
      'Dialogue is what the audience follows the film with. Clear, natural speech from the picture is a fundamental design objective, not a technical footnote.',
      'Explain why a dedicated centre loudspeaker behind an acoustically transparent screen matters: the voice comes from the face on screen, at the right height, and stays there as the scene moves.',
      'Identical loudspeakers across the screen are worth explaining, because a customer rarely knows why it matters. Say what it gives them as the action moves left to right.',
      'Never claim intelligibility, dialogue stability or tonal matching beyond what this project\'s evidence establishes.',
    ],
  },
  {
    id: '10',
    key: 'bass',
    title: 'Bass and low-frequency performance',
    always: false,
    documents: ['proposal', 'report_design_intent'],
    owns: ['dynamic_range'],
    // ADI-LANG-02: the Technical Report's own subwoofer section is the natural home
    // for this subject, so its guidance is credited to that section as well.
    sections: ['dynamic_range', 'decision_summary', 'what_changes', 'subwoofer_system'],
    signals: ['bass_priority', 'multiple_bass_sources'],
    lines: [
      'Bass gives a soundtrack its weight, its depth and much of its physical impact, and it is where the room itself contributes most.',
      'Multiple subwoofers are usually the most commercially interesting decision in the design. Explain what the arrangement buys, and choose the benefit this design actually supports: consistency across the seats, output, extension, integration with the room, or another evidenced advantage.',
      'Never assume every multi-subwoofer system was specified for the same reason, and never state a deployment the schedule does not record.',
      'Keep the scope honest. A consistency result belongs to the seats it covers, and an extension figure is a different statement from a consistency statement.',
    ],
  },
  {
    id: '11',
    key: 'picture',
    title: 'Picture scale and cinematic immersion',
    always: false,
    documents: ['proposal', 'report_design_intent'],
    sections: ['decision_summary', 'overall_design', 'spatial_resolution'],
    signals: ['large_screen'],
    lines: [
      'The picture is half the cinema. Describe the scale and presence of the image in everyday terms, and what that does for a film.',
      'Viewing angles, throw distances and screen geometry substantiate the design and belong in the technical assessment. The commercial copy translates them into the experience.',
      'Every projection screen size Sound Proof states is WIDTH. A diagonal is never a screen size.',
      'Where the screen and the seating support an immersive experience, say so simply, and never claim every seat sees the same picture without evidence for those seats.',
    ],
  },
  {
    id: '12',
    key: 'artcoustic',
    title: 'Artcoustic product knowledge and selection',
    always: false,
    documents: ['proposal', 'report_design_intent'],
    // ADI-LANG-02: the Technical Report's System & Products section is where the
    // model-by-model explanation belongs, so this subject is credited to it.
    sections: ['what_changes', 'what_stays_same', 'overall_design', 'decision_summary', 'dynamic_range', 'presented_options', 'system_products'],
    signals: ['array_model_specified', 'different_sizes_across_roles'],
    lines: [
      'We are proud of the loudspeakers we specify and confident in the engineering behind them. That confidence is stated through the reason each product was chosen for its job.',
      'The range is scalable, and intelligent specification means choosing the model that achieves the intended result for this room. Scale the specification to the screen, the installation space, the listening distance, the room, the required output and the performance objective, then explain that reasoning. A larger or more expensive model is not automatically the better recommendation, and a smaller model that comfortably fulfils the brief is an equally positive design decision.',
      'High-sensitivity designs reach substantial cinema sound levels without making unreasonable demands of the amplification, and that is often part of the reason a model was chosen. Explain the relationship between sensitivity, amplifier power, listening distance and the level required. Never derive extra headroom, lower distortion or better sound from sensitivity alone.',
      'Explain the value of a deliberate product choice, not the fact of its presence. A customer who understands why the centre is that model, or why the surrounds are that one, understands what they are paying for.',
      'Product facts come only from the frozen evidence and the authoritative product data. Never invent a characteristic, a material, a technology, a finish or a comparison.',
      'Identical product schedules do not need different prose. Explain the actual deployment, and never manufacture a difference to make two similar designs read differently.',
    ],
  },
  {
    id: '13',
    key: 'integration',
    title: 'Design, aesthetics and architectural integration',
    always: false,
    documents: ['proposal'],
    sections: ['presented_options', 'what_stays_same', 'overall_design'],
    signals: ['architectural_priority'],
    lines: [
      'A cinema has to live in a room and in a house. Discretion, finish, sightlines and the way the equipment sits in the architecture are part of what the customer is buying.',
      'Explain an integration decision as a benefit the customer lives with: the room still looks like a room, the screen disappears when the film ends, the loudspeakers do not intrude on the interior.',
      'State only what the design records. Never invent a finish, a construction detail, a concealment method or an installation arrangement.',
      'Where the design is a compromise against the architecture, explain it plainly once and say what it achieves within that constraint.',
    ],
  },
  {
    id: '14',
    key: 'language_to_avoid',
    title: 'Natural phrasing and language to avoid',
    always: true,
    documents: ['proposal', 'report_design_intent'],
    sections: [],
    lines: [
      'The punctuation rule, the stock connectives and the generic marketing phrases are stated in the writing standard above. This subject adds the commercial register that standard does not cover.',
      'Never expose the work. No sentence refers to the evidence, the assessment, the report\'s method, validation, a claim boundary or what this copy may or may not say.',
      'Never write a routine limitation, a weaker seat, a lower-performing parameter or a trade-off into a commercial introduction, and never balance a positive with a negative so the copy sounds fair.',
      'Never use an absolute guarantee: perfectly matched, maximum accuracy, exactly as the director intended, without ever sounding strained, total composure.',
      'Avoid American sales language, poetic description, high street advertising and stacked superlatives. One strong word is emphasis. Three is a habit the reader can hear.',
    ],
  },
  {
    id: '15',
    key: 'examples',
    title: 'Preferred and rejected editorial examples',
    // Documentation subject only: the rule it states is delivered to every writer
    // by ADI_LANGUAGE_TEMPLATE_RULE, so it is never selected into a prompt twice.
    always: false,
    prompt: false,
    documents: ['proposal', 'report_design_intent'],
    sections: [],
    lines: [
      'The lessons selected with this task are editorial references, chosen for their relevance to the sections you are writing.',
      'Each one records a weaker passage, a preferred direction and the reason it is better. Learn the reason, not the sentence.',
      'A lesson marked rejected records wording that must never be produced. It is shown so the behaviour is recognised, never to be reused.',
    ],
  },
  {
    id: '16',
    key: 'document_application',
    title: 'Document and section-specific application',
    always: true,
    documents: ['proposal', 'report_design_intent'],
    sections: [],
    conciseLines: [
      'The Proposal interprets the brief and sells the experience. The Report opens with a concise case for the specification before presenting the technical evidence.',
      'Keep the same voice without repeating copy. Preserve all evidence, product, scope, privacy and validation rules.',
    ],
    lines: [
      'The identity is shared. The job is not.',
      'The Client Proposal engages the customer, interprets their brief, communicates the experience and helps win the project. It is the fuller document, and it carries the argument.',
      'The Technical Report is a professional engineering document that also demonstrates the value of the specified Artcoustic system. Its commercial opening reinforces the decision to buy, explains the important decisions and shows the expertise behind them, and it stays concise because the technical assessment follows it.',
      'Neither document repeats the other. The proposal argues the case; the report opens the evidence and then proves it.',
      'Every factual, evidence, scope, product, privacy and validation rule stays exactly where it was. ADI Language changes how eligible observations are expressed and nothing else.',
    ],
  },
]);

/** Every subject id, in catalogue order. */
export const ADI_LANGUAGE_SUBJECT_IDS = Object.freeze(ADI_LANGUAGE_SUBJECTS.map((entry) => entry.id));

/** Look a subject up by its id. */
export function adiLanguageSubject(id) {
  return ADI_LANGUAGE_SUBJECTS.find((entry) => entry.id === id) || null;
}

export default ADI_LANGUAGE_SUBJECTS;