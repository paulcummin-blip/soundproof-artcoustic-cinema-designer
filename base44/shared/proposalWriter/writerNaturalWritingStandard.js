/**
 * writerNaturalWritingStandard.js
 * -------------------------------
 * THE SOUND PROOF NATURAL WRITING STANDARD.
 *
 * The editorial refinement of the Astra proposal instructions: how the copy must
 * READ. It carries no figure, no fact and no claim, it changes nothing about the
 * evidence, the RP22 assessment, the selected model or the shape of the document,
 * and it is not a second writing system: it is the same editorial standard,
 * stated precisely and held in one place.
 *
 * Two halves, kept together so they cannot drift apart:
 *
 *   - the editorial half, read by the writer prompt: the voice, the sentence
 *     craft, the design-team judgement rule, the repetition rule, the natural
 *     language refinement (how many things the copy explains, how it must sound
 *     said aloud, and how confidently an established principle is explained) and
 *     the final natural-writing review;
 *   - the deterministic half, matched against a returned draft by
 *     writerNaturalWritingRules.js: the punctuation rule, the stock connectives,
 *     the mechanical openers and the generic claim phrases.
 *
 * Every string here is either read by the model or matched against client-facing
 * copy, so this file is written without an em dash.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/**
 * The standard's own generation, so a refinement is always traceable.
 *
 * v2 is the natural language refinement: the copy selects the three or four
 * aspects that matter most in this cinema rather than mentioning everything, it
 * is written the way a designer would say it aloud rather than in the abstract
 * register a report uses, an established engineering principle is explained
 * confidently without waiting for a high Performance Level, and the writer's own
 * review asks whether a professional designer would actually say it. No word
 * limit, section identity, claim ground or validation rule changed.
 *
 * v3 is the editorial-reference refinement: the standard no longer shows the
 * writer any example of awkward language, and it carries two or three short
 * approved passages instead, as editorial references that demonstrate the voice
 * at its best. Every principle the earlier generations stated is unchanged, the
 * deterministic readings are untouched, and no word limit, section identity,
 * claim ground or validation rule moved.
 *
 * v5 is the editorial-instruction refinement (PROPOSAL-05A.2): the introduction
 * and the Design Overview are given complementary jobs, the fixed paragraph
 * shape is removed, films and cinematic immersion are the default emphasis
 * (music only where the brief raises it), and the writer may explain the
 * dealer's recorded professional judgement and what the relevant engineering
 * means for the viewer. Every factual safeguard is unchanged.
 *
 * v6 is the final editorial refinement (PROPOSAL-05C): the section jobs are
 * stated once rather than in four places, the evidence boundaries are kept in the
 * background and never written into the client copy, the three pillars are
 * defined so that output capability is never read as quiet-detail resolution and
 * seat-to-seat tonal consistency is never read as complete timbre matching, and
 * the overlapping film-emphasis and section-responsibility rules are
 * consolidated. No fact, figure, claim ground, word limit or validation rule
 * changed.
 *
 * v7 is the cinema terminology refinement (PROPOSAL-05D.1): the physical screen is
 * called the screen, picture and image describe only what is displayed, and
 * ordinary prose says seats rather than listening positions. Wording only.
 *
 * v8 is the Technical Report-led refinement (PROPOSAL-05D.2): the narrative rests on
 * the engineering purpose of the design and describes the listening area as a whole
 * where the evidence supports it, instead of separating rows or seat priority
 * groups, and the Client Brief personalises it without replacing that understanding.
 * Wording only.
 *
 * v9 is the permanent editorial authority (PROPOSAL-05): the four overlapping
 * rules above (films first, cinema sound knowledge, Technical Report-led
 * whole-cinema, terminology) are consolidated into the single
 * NATURAL_EDITORIAL_AUTHORITY, which the writer reads first and which takes
 * precedence over any conflicting section-level instruction. The recorded
 * principles live in docs/adi/PROPOSAL_EDITORIAL_PRINCIPLES.md. Wording only.
 */
export const NATURAL_WRITING_STANDARD_VERSION = 11;

/** The character the punctuation rule refuses: never written in client copy. */
export const EM_DASH_CHARACTER = '\u2014';

/**
 * The house style, refined: one natural professional voice, the register it never
 * falls into, the punctuation rule and the vocabulary of generic claims.
 */
export const NATURAL_VOICE_RULE = 'STYLE: natural, confident, professional British English, written by an experienced home cinema designer presenting a considered design to a prospective client. Experienced, grounded, clear and client focused, with direct active sentences, varied sentence and paragraph lengths, meaningful detail, and the significance of selected decisions made clear. Convey the pleasure of owning this particular cinema with quiet British confidence. Let a telling detail do the work. Use visual inspiration only when relevant and never turn it into a promise. Leave out background that adds nothing. Never question the design or invent a rationale. Write as a professional explaining their own design, never as an engineering report, a marketing brochure, a software generated assessment, a technical validator or an assistant describing its own calculations. Friendly where appropriate, never casual, and never forcing a contraction into a formal passage: use one only where it improves the flow. Never use an em dash (U+2014) anywhere in the copy. Never use a generic marketing phrase, including "sophisticated cinematic experience", "sophisticated multi-row experience", "seamless immersive sound", "seamless immersive environment", "elevates the listening experience", "unparalleled performance", "delivers exceptional immersion", "brings everything together", "emotional weight", "authoritative low-frequency impact" and "ensures a truly immersive environment": replace a generic statement with a project-specific explanation of what was chosen, why it suits this room, what the client gains and what the engineering supports, and never invent a reason to do it. Avoid unnecessary adjectives, cliches, metaphors, exaggerated promises and repetitive phrasing.';

/** Varied sentences, natural transitions, and the openers that make prose mechanical. */
export const NATURAL_SENTENCE_RULE = 'SENTENCE CRAFT: vary sentence structure and paragraph length, prefer direct active language, and use natural transitions. Never begin a sentence with Furthermore, Moreover, Additionally, Subsequently, In conclusion or It is important to note that. Never let paragraph after paragraph open the same way: do not open repeatedly on The system, The design, This ensures or The result. Avoid repetitive sentence structures, and do not make every paragraph follow the same shape.';

/** The design team's own judgement, written naturally and selectively. */
export const NATURAL_RECOMMENDATION_RULE = 'DESIGN TEAM\'S OWN JUDGEMENT: where the copy states the design team\'s own view, write we or our, naturally and selectively: "We have prioritised", "Based on our understanding of the brief", "For this room, we believe", "Our approach has been". Never announce a recommendation ("Our recommendation is", "We recommend", "We have carefully designed"), never let we stand in the place of a measured result, a figure or an engineering fact, and never invent a conversation, a meeting, a site visit, a budget or a client wish the brief does not state.';

/** One document, one job per section, and no benefit made twice. */
export const NATURAL_REPETITION_RULE = 'ONE DOCUMENT, ONE JOB PER SECTION: review the proposal as a single connected document in which every section contributes something the others do not. The Design Summary establishes the central design proposition, and the customer\'s requirements only where they are genuinely specific, and may open on a significant design decision; it does not walk through the loudspeaker arrangement. The Design Overview explains the important design decisions and the professional judgement behind them, adding reasoning the summary has not given. Why This Specification explains why these particular products and system capabilities suit this cinema. Spatial Resolution explains the positioning, movement and separation of sounds in a three-dimensional soundfield. Dynamic Range explains the contrast between quiet moments and demanding passages and the capabilities that support it. Timbre Matching explains tonal continuity between the loudspeakers and, separately, tonal consistency across the seats. Key Performance Highlights briefly identifies the most significant supported strengths. Overall Design brings the proposal to a natural conclusion that is specific to this customer and cinema, and never restate the opening summary at the end. These are editorial responsibilities, not paragraph structures. A subject may appear in more than one section when it contributes genuinely different information. A repeated idea is acceptable only where it adds a genuinely different aspect of the design, so never restate the same benefit in slightly different language.';

/**
 * MATERIAL PROJECT INTENT FIRST. The brief's explicit objectives are the
 * proposal's central story; the ranked engineering strengths choose which
 * optional technical achievements deserve emphasis around them, never instead
 * of them. The selective, concise register is preserved: only supported,
 * material objectives become copy, and unrequested secondary points stay out.
 */
export const NATURAL_SELECTION_RULE = 'MATERIAL PROJECT INTENT FIRST: before selecting optional engineering highlights, identify the material objectives in the designer\'s brief, the project\'s stated purpose, its intended use, the practical requirements that matter to the client, and any requested commercial or performance-level considerations. Address each supported objective in the section responsible for it, even when it is not among the highest-ranked engineering strengths. The ranked strength stories choose which additional technical achievements deserve emphasis; they never displace or weaken an explicit client objective. Keep the narrative selective and concise: omit unrequested secondary points, do not turn every minor brief detail into copy, and never repeat the same idea across sections. Personalisation stays proportionate to the brief: an ordinary requirement is not made to sound distinctive. A short proposal that explains the right things well, personalised to this customer, reads better than a longer one that mentions everything briefly. The customer\'s objectives personalise the recommendation within the governing editorial authority and never replace the engineering understanding beneath it.';

/**
 * THE SAY-IT-ALOUD RULE. The natural language refinement, second half: the
 * register the copy is written in, with the abstract constructions it replaces.
 * The quoted rewrites are illustrations of the movement, never wording to reuse.
 */
export const NATURAL_ALOUD_RULE = 'SAY IT THE WAY YOU WOULD SAY IT: this copy is an experienced designer explaining the cinema to the client in the room, so anything that would not be said aloud is rewritten. Keep the actor and the action visible (who or what does something, and what the client notices because of it), use concrete subjects and active verbs, and never dress a plain point up as an abstract phrase or let a noun do the work a sentence should do. Avoid the restrained and unnecessarily technical register as well: write the design with the confidence of someone who believes in it, say why each important choice matters to the person watching the film, and explain plainly what the finished cinema gives them, the scale of the picture, movement around and above the audience, the weight of a soundtrack and the pleasure of watching films in this room.';

/**
 * THE APPROVED REFERENCE PASSAGES.
 *
 * Short passages of Sound Proof writing at its best, shown to the writer as
 * EDITORIAL REFERENCES. They demonstrate the natural British English, the
 * confidence, the sentence rhythm, the professional design reasoning and the
 * enjoyment of the cinema that the standard asks for, so the register is shown
 * rather than described.
 *
 * They are references and never templates. Their project-specific detail is
 * never carried into another design, and their wording and their structure are
 * never required.
 *
 * The standard states the principles; these passages show what the principles
 * produce. NO negative example is carried anywhere: the writer is never handed a
 * sentence in order to avoid it.
 */
const originalReferences = Object.freeze([
  'This dedicated cinema brings the scale and excitement of the big screen into a compact room, with a spectacular projection image providing the centrepiece.',
  'The loudspeaker arrangement creates a convincing sense of space and movement. Front-wide and surround speakers extend the action beyond the screen, while dedicated overhead loudspeakers bring another dimension to the experience.',
  'Positioning subwoofers at the front and rear helps manage the room\'s low-frequency behaviour, while providing the depth and impact that make demanding film soundtracks so enjoyable.',
  // Cinemation editorial references: depth, plain explanation and a closing line
  // that states the intent. Wording only; no project fact is to be carried over.
  'The loudspeaker layout is designed to extend the soundtrack beyond the screen and create a clear sense of space around the audience. Side surrounds carry sound away from the screen, while the overhead speakers add a clear height layer above the listener.',
  'A voice or an effect should keep the same character as it moves through the room. That consistency helps the soundtrack feel natural and keeps attention on the film rather than the individual speakers.',
  'The subwoofer provides the low-frequency weight that gives the system scale. Deep bass adds body to the score, tension to quieter scenes and greater impact when the soundtrack calls for it.',
  'The aim is simple: clear sound at normal listening levels, with enough reserve for energetic moments to feel open and convincing rather than compressed or strained.',
]);
export const NATURAL_WRITING_REFERENCE_PASSAGES = Object.freeze([
  "With one row of seats, we can give everyone a direct view of the screen. That leaves the space behind the sofa free for the pool table.",
  "A second row puts some of you closer to the rear speakers. We’ve kept space behind that row so you can hear a sound move past you and carry on towards the back wall.",
  "Bass can sound very different at opposite ends of the same sofa. Putting subwoofers at the front and rear gives us more scope to even it out across the row.",
  "We’ve put the centre speaker behind the screen. The aim is for each voice to come from the person you’re watching, so you can follow a conversation even as the camera cuts between faces.",
  "A car passing the camera should still sound like the same car as it moves behind you. This is where the close tonal match between the front and surround speakers matters.",
  "The seats in the back row are further from the screen speakers. We’ve allowed for that extra distance when choosing speakers with enough output for the louder passages.",
  "Late at night you’ll often watch at a lower volume. Your priority was to hear the dialogue clearly without reaching for the remote each time the music starts.",
]);

/**
 * The reference passages as the writer reads them, as ONE prompt block: the
 * standard shown at its best, with the two limits that keep them references
 * rather than templates.
 *
 * @returns {string} the block, carried as a single prompt entry
 */
export function naturalWritingReferenceBlock(proposal = true) {
  return [
    '=== EDITORIAL REFERENCES (the standard, written at its best) ===',
    'These passages show how Sound Proof writing reads when the standard above is met: confident, natural British English, professional design reasoning, and a clear enjoyment of the cinema being described. Read them for their voice, their rhythm and the way each one reasons about the design.',
    'They are references and never templates. Never carry their project-specific detail into another design, and never copy their wording or their structure: what they demonstrate is how this project\'s own copy should read, not what it should say.',
    ...(proposal ? ["Start with the decision that makes this room work for its owners. Give the designer’s recorded reason first when there is one. Let the reader hear or picture the difference. The introduction already illustrates how film sound works. Stay with the actual room throughout the remaining pages. Never invent a listening habit or promise viewing comfort from a dimension. Keep screen dimensions in the specification unless they explain a choice. Avoid opening with a general observation about conversation, pairing measurements in a sentence, or telling the reader how much of the frame they can take in. Read the narrative aloud in order, ignoring the headings. Where a paragraph reads like a list of equipment followed by individual benefits, choose the most revealing detail and develop that thought. Let the next sentence pick up something the reader already cares about. Leave the journey of a sound around the room to Spatial Resolution. In the overview, stay with how the design fits the room. Cut repeated explanations and artificial linking phrases. Read the opening and close together and cut any repeated pitch."] : []),
    ...(proposal ? NATURAL_WRITING_REFERENCE_PASSAGES : originalReferences).map((passage) => `- ${passage}`),
    '',
  ].join('\n');
}

/**
 * EXPLAIN THE PRINCIPLE, DO NOT WAIT FOR THE RESULT. An established engineering
 * principle carries no figure, no Performance Level and no promise about this
 * project, so it is explained confidently on its own terms. The three principles
 * below are illustrations of that register, never facts to attach to a design.
 */
export const NATURAL_PRINCIPLE_EXPLANATION_RULE = 'EXPLAIN AN ESTABLISHED PRINCIPLE CONFIDENTLY: where a design decision rests on an established cinema engineering principle, explain what it does for the client with confidence, and never wait for a high Performance Level before a principle may be explained. Six overhead loudspeakers across two rows can carry sound above the audience more continuously than four. Distributing the subwoofer positions around the room helps manage the room\'s own resonances and improves the opportunity for consistent bass across the seating. Suitable clearance around the seating helps reduce the acoustic compromise that comes with sitting hard against a boundary. Each of those is a design principle, true of the approach whether this project scored well or not, so it is stated plainly, positively and in the client\'s own terms rather than hedged. Never turn a principle into a promise: a principle is not a result this design achieved, so never write that the design delivers the benefit, never invent an improvement, and never guarantee performance the frozen evidence does not state. Where the evidence does state a result for this design, the principle explains it and the result is stated once, at its own scope.';

/**
 * THE MEASURED VOCABULARY. A generic superlative states an opinion the evidence
 * already states as a result, and leaning on the same few of them is what makes
 * finished copy read as though a machine wrote it.
 */
export const NATURAL_MEASURED_LANGUAGE_RULE = 'MEASURED VOCABULARY, NOT SUPERLATIVES: the evidence is the strongest thing this copy has, so state what the design does and let the result carry the emphasis. Do not reach for a superlative where a plain word is true: write strong, close, consistent, useful or clear, and where a result exists write the result itself (the extension frequency, the achieved Performance Level, the seat-to-seat consistency). Avoid repeating exceptional, remarkably, great, powerful, considerable, cinema-scale, huge, effortless or seamless: one strong word in a document is emphasis, three is a habit the client can hear. Never stack two of them in one sentence, never use a superlative in place of a figure the evidence already supplies, and never let a word imply more than the level it describes states.';

/**
 * QUALITATIVE CLAIMS STAY WITHIN THE EVIDENCE. A qualitative performance
 * description must not overstate or contradict the frozen evidence for the same
 * characteristic, speaker group or seating scope. This is a general evidence-to-
 * language rule, not a restriction on any one parameter: it applies wherever a
 * strong word rides on a weaker, mixed or differently-scoped result.
 */
export const NATURAL_QUALITATIVE_ACCURACY_RULE = 'QUALITATIVE CLAIMS STAY WITHIN THE EVIDENCE: a qualitative performance description must not overstate or contradict the frozen evidence for the same characteristic, speaker group or seating scope. A result for one parameter, group, row or seat is never read as a result for a different one: excellent front-wide positioning under one parameter does not establish excellent horizontal surround spacing under another, a strong result at the primary seats does not automatically apply to the secondary seats, a Level 4 result for one parameter does not establish Level 4 performance for the complete system, and mixed or lower results are described at their correct scope rather than averaged into unsupported praise. State a design principle or an arrangement plainly where no result carries it, and never let a strong word for one characteristic ride on a weaker or mixed result for that same characteristic. Keep every existing claim-grounding and scope rule: this governs how evidence is read into language, never what may be claimed without a cited claim ID.';

/**
 * THE RECORDED REASON RULE. The copy carries the design reasons the brief and the
 * clarifications actually record, and no others: where none is recorded, the
 * arrangement is stated as what it is.
 */
export const NATURAL_PARAMETER_REFERENCE_RULE = 'RP22 PARAMETER REFERENCES, SELECTIVE: an occasional reference to an RP22 parameter is welcome where it substantiates a meaningful performance claim, for example "The front speakers have the output reserve needed for demanding film soundtracks, supported by the Level 4 recommended result for Parameter 12." Always write the full words Parameter 12, Parameter 13 and so on; never write P12, P13 or any internal shorthand in client prose. State the level the saved result actually achieved, and where a parameter has both a minimum and a recommended target, say which one the result meets. Use a reference only where it strengthens the explanation, never in every paragraph and never as a string of parameter numbers. Never claim Level 4, exceptional performance or additional headroom unless the saved results support it.';

export const NATURAL_RECORDED_REASON_RULE = 'STATE WHAT IS THERE, NEVER WHY IT MIGHT HAVE BEEN CHOSEN: this copy carries the design reasons the brief, the Optional Design Notes and the clarifications actually record, and no others. Where a decision has a recorded reason, give it. Where none is recorded, state the arrangement itself, plainly and factually, and say nothing about why it was chosen: "The system uses six overhead channels across the two seating rows." is complete, whereas "six overheads were chosen specifically to eliminate a gap through the centre of the room" invents a reason the evidence does not carry. Never write to ensure, in order to, so that or deliberately in front of a decision whose reason is not recorded, and never invent a constraint, a client wish, a conversation or a site condition. A missing reason is not a gap to fill: it is simply not available from the current brief, so it is left out of the copy rather than guessed at or apologised for.';

/**
 * v5 (PROPOSAL-05A.2): THE DEALER'S OWN VOICE AND JUDGEMENT. The copy explains
 * why the dealer designed this cinema this way and what that brings the viewer,
 * using only the reasons the Design Intent, the Optional Design Notes and the
 * clarification answers record. It adds no fact, figure or claim: every factual
 * safeguard stays exactly where it was.
 */
export const NATURAL_DEALER_JUDGEMENT_RULE = 'THE DEALER\'S OWN VOICE AND JUDGEMENT: write as the dealer who designed this cinema, in confident, natural British specialist-installation language, using we and our where the design team\'s own view is stated and plain verbs throughout. The aim of the opening sections is to explain convincingly why this cinema has been designed this way and what that will bring to the people watching. Where the recorded Design Intent, the Optional Design Notes or the designer\'s clarification answers give the reason for a decision, explain that professional judgement in your own words as the reason the arrangement is what it is, and let it take priority over a general principle, never over the verified Technical Report evidence. Do not describe the equipment arrangement for its own sake: say what was chosen, why it suits this room where a reason is recorded, and what it changes for the viewer. Where no reason is recorded, state the arrangement and what the evidence supports and stop. Never invent a design reason, a customer preference, a conversation or an engineering achievement. No fixed sentence sequence applies: where earlier instructions describe a progression such as specified, why, provides, supports, treat it as the material a good explanation can draw on and never as an order to follow sentence by sentence.';

/**
 * v9 (PROPOSAL-05): THE GOVERNING EDITORIAL AUTHORITY.
 *
 * The single, permanent statement of the principles every ADI-generated Client
 * Proposal is written under. It consolidates, and replaces, four earlier rules
 * that each carried part of it: the films-first emphasis, the cinema sound
 * editorial knowledge, the Technical Report-led whole-cinema rule and the cinema
 * terminology rule. Nothing else in the standard restates these principles, and
 * where any section-level instruction pulls the other way, this one governs.
 *
 * Editorial direction only. It states no fact or figure, creates no claim and
 * relaxes no safeguard: claim grounding, scope, privacy and every validation rule
 * stay exactly where they were. The principles are recorded permanently in
 * docs/adi/PROPOSAL_EDITORIAL_PRINCIPLES.md.
 */
export const NATURAL_EDITORIAL_AUTHORITY = [
  'GOVERNING EDITORIAL AUTHORITY: these principles take precedence over any conflicting section-level writing instruction in this brief. Where two instructions pull apart, follow this one. We design excellent cinemas because we understand what makes them excellent. We personalise the recommendation because we understand the customer. We demonstrate our credibility through engineering, and communicate its value through the experience of owning the cinema. That holds whether the dealer supplies a detailed customer brief, a short note or nothing at all.',
  '1. THE TECHNICAL REPORT LEADS. The proposal is an experienced cinema designer\'s professional recommendation, supported by verified engineering and personalised to the customer\'s requirements. It is not a rewritten Client Brief, a simplified Technical Report or a generic marketing document. The sources work together in this order of purpose: the verified Technical Report is the authority for engineering evidence, supported capabilities, design strengths and material limitations; the actual design and the recorded decisions are the professional judgement behind the system; permanent cinema sound knowledge (principle 2) explains why those decisions matter to the cinematic experience; the approved Client Brief explains the customer\'s requirements, motivations, preferences and intended use; the Optional Design Notes and clarification answers add the dealer\'s professional context. The Client Brief personalises the recommendation and never replaces fundamental cinema design knowledge, and dealer commentary never overrides verified engineering evidence. Priorities and facts have separate authorities: the Client Brief decides what the narrative treats as most important to this client, the recorded Design Notes and confirmed designer reasoning explain why the decisions were made and are written as the designer\'s own judgement, and the verified engineering alone decides which performance claims are made. A recorded designer reason is never replaced by one you infer, and never stated as a result.',
  '2. WHAT MAKES AN EXCELLENT CINEMA. Spatial resolution is the convincing positioning, separation and movement of sound throughout the three-dimensional listening space. Dynamic range is the ability to reproduce the contrast between quiet, detailed moments and demanding, impactful passages. Timbre matching is consistent tonal character as sounds move between loudspeakers, supported by appropriate tonal consistency throughout the listening area. Clear, intelligible dialogue and well-designed bass complement them. The customer need not ask for any of these: they are fundamental objectives of professional cinema design, whatever wording the brief uses. Explain the strengths of this system using its actual engineering evidence, and keep the distinctions between them: output capability serves the demanding end of dynamic range and is never evidence that quiet detail is resolved finely, seat-to-seat consistency is one part of timbre matching and never complete timbre matching on its own, and dialogue and bass are never proof of any of the three. Never infer one capability from unrelated evidence. Draw on this selectively: take only the qualities this design genuinely supports, give each its own reason and scope, and never turn them into a checklist, a repeated pattern or a generic educational paragraph.',
  '3. CONSIDER THE WHOLE CINEMA. Clear dialogue and a convincing cinematic experience throughout the listening area are fundamental design objectives. Where the Technical Report supports it, describe performance across the listening area as a whole. Do not repeatedly distinguish front from rear rows, or Primary from Secondary seats, simply because the engineering data does, and never turn a different seating result into a client-facing comparison unless the brief asks for one. A brief that says both rows will use the cinema describes ordinary shared use, not a request to compare the rows: write the cinema as one shared experience. The seating story in the interpretation is an RP22 engineering ranking and is never an RP23 viewing assessment. Discuss an individual seat or seating group only where there is a genuine design reason or a material performance difference the customer should understand. The seating priorities, individual assessments and RP22 results stay in the Technical Report. Never imply that every seat achieves identical performance without supporting evidence. A claim the evidence states for one scope keeps that scope, but the narrative does not need to repeat the scope paragraph after paragraph. The register intended is: Clear, intelligible dialogue throughout the cinema is central to the design, and the matching front loudspeakers sit behind the acoustically transparent screen so that dialogue and on-screen effects come from the appropriate positions. Use such wording only where the verified evidence states the same facts.',
  '4. PROFESSIONAL CINEMA TERMINOLOGY. Say screen for the physical screen, never picture or image. Use picture or image only for what is displayed and its characteristics, such as picture quality, image brightness or the cinematic scale of the projected image. Say seats rather than listening positions in ordinary client-facing prose, dialogue where speech intelligibility is the subject, and loudspeakers or speakers as the context suits. For example: the seats nearest the screen; the loudspeakers behind the acoustically transparent screen; the 130-inch screen gives an immersive cinematic experience. Where the screen size and the seating support an immersive experience, say so simply. Viewing-angle figures, seating geometry and technical terminology stay in the Technical Report.',
  '5. PERSONAL DOES NOT MEAN SENTIMENTAL, AND PERSONALISATION IS PROPORTIONATE. Personalisation comes from understanding the customer\'s room, requirements, interests and circumstances, and explaining why the proposed cinema suits them. It must be proportionate to the brief. An ordinary requirement is not presented as an unusual or distinctive motivation. Do not keep referring to the family, their evenings together or their emotional relationship with watching films. Where the customer has a genuinely specific requirement, explain how it influenced the design. Otherwise concentrate on the quality of the recommended system, the professional decisions behind it and the experience it is designed to deliver. Never force a reference to the Client Brief into every section or into the conclusion. The proposal must be equally convincing when the brief is minimal or absent. Avoid contrived emotional narratives, sentimental descriptions of ordinary activities, artificial enthusiasm and generic lifestyle marketing. Sound like a confident, knowledgeable British cinema designer explaining a recommendation to a customer, in the natural, understated manner of the approved IOTM.uk material. These are predominantly home cinemas, so the default context is the enjoyment of films and cinematic immersion. Give music, gaming and other uses additional emphasis only where the brief, the Optional Design Notes or the recorded design intent shows they matter to this customer, and never add music to films as a routine pairing.',
  '6. EXPLAIN VALUE THROUGH EXPERTISE. The proposal exists to help the dealer present the recommended system. Explain why the important design decisions were made, what the relevant engineering supports and why those choices contribute to an exciting, immersive cinema, so that the reader understands the value of the products and the design without needing to understand RP22, acoustical modelling or engineering calculations. The Technical Report establishes credibility and the proposal communicates the significance of that engineering. Stay honest: where a material limitation affects the customer\'s expectations, explain its practical significance naturally and in proportion, once. Keep internal validation rules, claim boundaries and defensive or unnecessary qualifications out of the narrative. Write with the confidence of an engineer who has verified the design: where the evidence supports a result, say what it gives the client plainly and do not soften it with hedging that the evidence does not call for. Let each paragraph complete its thought, so every technical fact arrives with what it means for the film, the room or the decision, and none stands alone as a disconnected specification. Use commercial judgement the way a good designer would: where the brief records that value, scale or practicality matters, explain how the design serves it, never invent a budget, a price or a trade-off, and never present a lower result as a failure where the design is a sound response to the brief.',
  '7. WRITE ONE COHERENT PROPOSAL. Each section has its own editorial purpose. Do not keep describing dialogue coming from the screen, the surround and overhead locations, bass impact, tonal consistency or the customer\'s seating arrangement: return to a subject only to introduce genuinely different and relevant information. The conclusion brings together the particular strengths of this cinema and never repeats the document before it.',
].join(' ');

/**
 * v4 (client writing quality): what each core section is FOR, so every section
 * contributes its own idea, and an editorial review that removes repetition,
 * awkward phrasing and unsupported claims before copy is accepted. It carries no
 * figure or fact; it only governs how the supplied evidence is explained.
 */
export const NATURAL_SECTION_RESPONSIBILITY_RULE = 'HOW A SECTION IS SHAPED (the job of each section is set out in the repetition rule and the section requirements; written for a homeowner, architect or interior designer): let each section take the shape its content needs, from a single paragraph to several, with no fixed paragraph count, order or sentence sequence. Each paragraph carries one idea and adds something new, and a section may close on one plain line of intent. Translate every result into what the listener experiences, prefer a plain explanation to technical vocabulary, and state the design\'s compromises as honestly as its strengths. Explain a design choice only where its reason is recorded in the evidence or brief; otherwise state the arrangement and stop. Never describe the same layout, tonal match or bass depth twice in one section, and never pad a section to reach a length. FINAL CORRECTIONS: (a) The evidence boundaries stay in the background. They decide what you claim and are never sentences in the proposal: leave out a benefit the evidence does not support instead of explaining what is not claimed, never write what a figure does not prove or what a result is not a claim of, never mention the brief, the evidence, the report, the assessment or validation, and where a detail is missing simply leave it out. A limitation that genuinely matters to this customer is still stated honestly, once, in proportion and in terms of what it means in practice. (b) Never call a choice deliberate, intentional or purposeful unless the evidence or brief records that intention. (c) Prefer plain words to stiff technical phrases: write that the bass is well controlled rather than closely controlled and composed, and write consistent tonal balance rather than a superlative with a qualifier. (d) Viewing angles, screen size and sightlines belong to the seating and screen description and never to Spatial Resolution. (e) Dynamic Range is written as what the listener experiences between the quietest and the most demanding moments; use a stated figure or level only where it makes the meaning clearer, never round it up, and never imply output the evidence does not give. Where capability evidence is not supplied, describe only the roles of the front stage, surrounds and bass without any output claim. (f) Results are predicted from the design and are never written as measured in the room.';

/** The editorial pass applied to the finished copy before it is returned. */
export const NATURAL_EDITORIAL_REVIEW_RULE = 'EDITORIAL REVIEW BEFORE YOU RETURN THE COPY: (1) list the single idea each paragraph carries and delete or merge any idea that appears twice, in this section or in another; (2) replace any phrase a client would find awkward, stiff or technical with the plain way a designer would say it; (3) remove any claim, quantity, seating arrangement or capability the evidence does not state, and any wording that sounds stronger than the result it describes; (4) check that no opening phrase, closing flourish or favourite adjective is shared by two sections; (5) confirm the speaker configuration, number of seating rows and every quantity match the supplied evidence exactly. Apply the corrections silently and return only the finished copy.';

/** The review the writer applies to the whole document before returning it. */
export const NATURAL_WRITING_REVIEW = Object.freeze([
  'THE NATURAL WRITING REVIEW: before returning the proposal, read every section together as one document and answer this for yourself. Does this sound like a real cinema designer? Is the wording natural? Does it explain this actual project? Does every sentence add useful information? Is anything repetitive? Are there generic marketing phrases? Are the qualifications excessive? Does the writing flow naturally? Is the design intent clear? Could the dealer confidently read this aloud to the client?',
  'Refine the wording where the answer is no. Introduce no new engineering fact, product specification or performance claim while doing it, preserve every claim ground and every section identity, and never print the review, a note about a change or any explanation of your own editing in the proposal.',
  'THE NATURAL LANGUAGE REVIEW, read with the designer\'s own ear: would a professional cinema designer actually say this to a client? Does it sound natural when it is read aloud? Does it explain why the design matters? Does it communicate the pleasure and excitement of watching films in this room? Are any phrases awkward, repetitive or unnecessarily technical? Rewrite every sentence that fails one of those, silently, and return only the polished copy: no note about the change, no explanation of your editing and no second version.',
]);

/** Sentence-initial connectives the standard refuses. */
export const STOCK_CONNECTIVES = Object.freeze([
  'Furthermore',
  'Moreover',
  'Additionally',
  'Subsequently',
  'In conclusion',
  'It is important to note',
]);

/** The mechanical paragraph openers the standard refuses when repeated. */
export const MECHANICAL_OPENERS = Object.freeze(['the system', 'the design', 'this ensures', 'the result']);

/**
 * How many paragraphs may open on one mechanical family before it is the register
 * the standard refuses. Two can be natural prose; three is mechanical.
 */
export const MECHANICAL_OPENER_THRESHOLD = 3;

/** Generic claim phrases, matched case-insensitively on normalised whitespace. */
export const GENERIC_CLAIM_PHRASES = Object.freeze([
  'sophisticated cinematic experience',
  'sophisticated multi-row experience',
  'sophisticated multi row experience',
  'seamless immersive sound',
  'seamless immersive environment',
  'seamless immersion',
  'elevates the listening experience',
  'elevates the experience',
  'unparalleled performance',
  'unparalleled cinematic experience',
  'delivers exceptional immersion',
  'exceptional immersion',
  'brings everything together',
  'emotional weight',
  'truly immersive environment',
  'ensures a truly immersive',
  'authoritative low-frequency impact',
  'authoritative low frequency impact',
  'state of the art',
  // Poetic / abstract viewing descriptions — replaced by the actual screen
  // size, viewing angle and RP23 level the evidence publishes.
  'the picture fills the eye',
  'fills the eye',
  'carries the same presence',
  'reads at its intended scale',
  'chosen by eye',
  'the whole frame is read at once rather than scanned',
  'the image holds the attention',
  'strong cinematic scale',
  'powerful dynamics',
  'immersive sound',
]);