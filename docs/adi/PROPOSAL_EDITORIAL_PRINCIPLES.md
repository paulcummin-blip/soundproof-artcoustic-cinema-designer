# Sound Proof · Client Proposal editorial principles

16 December 2026 · PROPOSAL-05 · permanent. Applies to every ADI-generated Client Proposal, whether the dealer supplies a detailed customer brief, a short note or nothing at all.

> We design excellent cinemas because we understand what makes them excellent. We personalise the recommendation because we understand the customer. We demonstrate our credibility through engineering, and communicate its value through the experience of owning the cinema.

These principles consolidate earlier agreed directions. They take precedence over any conflicting section-level writing instruction. They are editorial direction only: they add no fact, figure or claim, and they relax no evidence, scope, privacy or validation safeguard.

## Where they live in the code

| What | Where |
|---|---|
| The single governing statement, read first by the writer | `NATURAL_EDITORIAL_AUTHORITY` in `base44/shared/proposalWriter/writerNaturalWritingStandard.js` |
| Where it enters the writer prompt | `base44/shared/proposalWriter/writerPromptBuilder.js` (proposal path only, before the shared writing authority) |
| Prompt, standard and validator versions | `WRITER_PROMPT_VERSION` in `writerContractSchema.js`, `NATURAL_WRITING_STANDARD_VERSION` in the standard |
| Source hashes | `base44/shared/proposalWriter/validatorSourceManifest.js` |
| Regression coverage | `test/proposal05c-editorial.test.mjs`, `test/natural-writing-standard.test.mjs`, `test/proposal-writer-prompt-version.test.mjs`, `test/proposal05a-writer-input.test.mjs` |

The same prompt builder serves first generation and section regeneration, so both receive the principles together with the Client Brief, the Optional Design Notes (`design_rationale`) and the clarification answers.

Do not restate these principles in another rule. If a section needs different wording, change the section instruction so it agrees with this document, and bump the writer prompt version.

## 1. The Technical Report leads the proposal

The proposal is an experienced cinema designer's professional recommendation, supported by verified engineering and personalised to the customer. It is not a rewritten Client Brief, a simplified Technical Report or a generic marketing document.

| Source | Purpose |
|---|---|
| Verified Technical Report | Authoritative engineering evidence, supported capabilities, design strengths and material limitations. |
| Actual design and recorded decisions | The professional judgement behind the recommended system. |
| Permanent cinema sound knowledge | Why those engineering and design decisions matter to the cinematic experience. |
| Approved Client Brief | The customer's requirements, motivations, preferences and intended use. |
| Optional Design Notes and clarification answers | Additional professional context from the dealer. |

The Client Brief personalises the recommendation and never replaces fundamental cinema design knowledge. Dealer commentary never overrides verified engineering evidence.

## 2. What makes an excellent cinema

- **Spatial resolution:** convincing positioning, separation and movement of sound throughout the three-dimensional listening space.
- **Dynamic range:** the contrast between quiet, detailed moments and demanding, impactful passages.
- **Timbre matching:** consistent tonal character as sounds move between loudspeakers, supported by tonal consistency throughout the listening area.

Clear, intelligible dialogue and well-designed bass complement them. The customer does not need to ask for these: they are fundamental objectives of professional design. Keep the distinctions between them (output capability is not quiet-detail resolution, seat-to-seat consistency is not complete timbre matching, dialogue and bass prove none of the three) and never infer one capability from unrelated evidence. Never turn the pillars into a checklist or a generic educational paragraph.

## 3. Consider the whole cinema

Describe performance across the listening area as a whole where the Technical Report supports it. Do not keep distinguishing front from rear rows, or Primary from Secondary seats, because the engineering data does. Discuss a seat or group only where there is a genuine design reason or a material performance difference. Seating priorities, individual assessments and RP22 results stay in the Technical Report. Never imply identical performance for every seat without supporting evidence.

## 4. Professional cinema terminology

Screen for the physical screen. Picture or image for the displayed content and its characteristics. Seats, not listening positions, in client-facing prose. Dialogue for speech intelligibility. Loudspeakers or speakers as the context suits. Say simply when the screen size and seating support an immersive experience. Viewing-angle figures, seating geometry and technical terminology stay in the Technical Report.

## 5. Personal does not mean sentimental, and personalisation is proportionate

Personalise from the customer's room, requirements, interests and circumstances, in proportion to the brief:

- An ordinary requirement is not presented as an unusual or distinctive motivation.
- Do not repeatedly refer to the family, their evenings together or their emotional relationship with watching films.
- Where the customer has a genuinely specific requirement, explain how it influenced the design.
- Otherwise concentrate on the quality of the recommended system, the professional decisions behind it and the experience it is designed to deliver.
- Do not force references to the Client Brief into every section or the conclusion.
- The proposal must be equally convincing when the brief is minimal.

Avoid contrived emotional narratives, sentimental descriptions of ordinary activities, artificial enthusiasm and lifestyle marketing. Sound like a confident, knowledgeable British cinema designer, in the natural, understated manner of the approved IOTM.uk material. These are predominantly home cinemas: films are the default context. Music, gaming and other uses get additional emphasis only when they matter to this customer.

## 6. Explain value through expertise

The purpose is to help the dealer sell the recommended system. Explain why the important decisions were made, what the engineering supports and why the choices contribute to an exciting, immersive cinema, so the reader grasps the value without needing RP22, acoustical modelling or calculations. Stay honest: explain a material limitation naturally and in proportion, once. Keep validation rules, claim boundaries and unnecessary qualifications out of the narrative.

## 7. Write one coherent proposal

Each section has its own editorial purpose. Do not keep re-describing dialogue from the screen, surround and overhead locations, bass impact, tonal consistency or the seating arrangement. The conclusion brings together this cinema's particular strengths and does not repeat the document.

## Permanent requirement: no automatic editorial notes

The proposal contains only material an experienced dealer would intentionally put in front of their customer. It never carries AI commentary about the source of the writing, the frozen engineering evidence, validation, report generation or any internal process, and it never carries filler or a paragraph explaining why other paragraphs exist.

- The closing "Appendix Notes" writer section is retired (`RETIRED_WRITER_SECTION_IDS` in `writerContractSchema.js`). The writer is not asked for it, the output schema does not offer it, the editor does not list it, and the preview, the document and the PDF do not print it. Its heading and its space are gone with it.
- Nothing replaces it: no alternative boilerplate, disclaimer or explanatory note. The writing rules forbid one.
- Engineering references, source fingerprints and document provenance are untouched and stay in the records.
- A copy filed under the earlier contract still reads and re-validates against the section set it was written under, and its stored text is never edited or deleted. It is simply not shown.
- Intentional dealer-authored notes and genuine technical content are unaffected.

## Permanent requirement: ADI delivers the work, never a commentary on it

ADI writes the finished work of an experienced cinema designer. A sentence that comments on how, why or from what the copy was produced is omitted. It is never softened or rephrased, and nothing replaces it. This applies to the Client Proposal and to the Technical Report's written intent alike.

**One authority.** The rule lives once, in `base44/shared/noAiCommentaryAuthority.js`. It holds the rule text, a detector that recognises commentary by what a sentence is doing rather than by a list of banned phrases, and the omission. The root `shared/` and `src/shared/` copies only re-export it. The rule text is part of `soundProofWritingAuthority.js`, so every writer prompt carries it exactly once. The file is hashed in the validator source manifest.

**What counts as commentary.** Eight kinds, each a structural reading of the sentence:

| Kind | What the sentence does |
|---|---|
| Generation process | Says the copy was written, generated or prepared by ADI, AI, software or a language model |
| Source or instruction | Says what the copy was written from or as instructed (frozen evidence, the supplied pack, the writing rules) |
| Internal state | Refers to fingerprints, claim identifiers, claim boundaries or the application's own state |
| Validation boundary | Refers to validation, or to what the writer may or may not say |
| Writing task | Reads its own task, or defends what the document deliberately does not say |
| Inclusion rationale | Explains why something was included or left out of the document |
| Editorial note | Notes, disclaimers and "for completeness" explanations of the document itself |
| Generic filler | Greetings, sign-offs and announcements of what a section says |

**Where it applies, all through the one authority:**

| Stage | How |
|---|---|
| Initial generation | The writer is told to omit it. The validator refuses commentary as a wording-only rejection, which earns the one automatic correction. The draft is then cleaned by the narrative sanitiser. |
| Section regeneration | The same prompt, validator and sanitiser. |
| Contextual ADI rewriting | The rewrite prompt carries the rule, and a rewrite that carries commentary is refused (`ai_commentary`). |
| Technical Report intent | The Design Intent writing authority carries the same rule. |
| Editable draft, approval preview and final PDF | All three prepare a stored body through the same preparation (`prepareSectionBody` in the browser, `preparePublishedSectionBody` on the server), so the copy a dealer edits, approves and prints is one copy. |

**What is never removed.** The detector reads sentences by function, so these stay:

- Genuine engineering limitations that matter to the reader, such as a seat where bass is stronger or a design that includes no acoustic treatment.
- Stated technical assumptions, such as an assumed background noise floor, and references to the Technical Report or an RP22 parameter.
- Professional explanations of a design decision, including what the client asked for.
- Predictions described as predictions, and the recommendation to calibrate.
- Anything a dealer wrote. Copy in a section the dealer has edited (`last_user_edited_at` is set) is published exactly as written and is never read as commentary. The detector reads generated copy only.

**What is never changed.** Stored records are never rewritten by this rule: it acts on the way to the page, and on generation. Documents already issued, with their stored text, fingerprints and PDFs, are untouched. Figures, levels, products, results, claim grounding, evidence, the visual design, layouts, branding, typography and the editing controls are unchanged.

**Tests.** `test/no-ai-commentary-authority.test.mjs` covers the rule text, each kind, the genuine-content protections, the validator, the shared clean-up, the preview and PDF preparation, the ADI rewrite, the manifest, and the dealer-authored exception.

## Conflicts resolved at PROPOSAL-05

| Earlier instruction | Resolution |
|---|---|
| Four overlapping rules (films first, cinema sound knowledge, Technical Report-led whole cinema, terminology) | Consolidated into the one `NATURAL_EDITORIAL_AUTHORITY`. |
| "Starting with what the client asked for" (material project intent) | The brief personalises within the authority and never replaces the engineering understanding. |
| Dealer recorded reasons "take priority over a general principle" | Still true, but never over the verified Technical Report evidence. |
| Repetition rule named "listening positions" | Now says seats. The assessed-positions explanation in the shared authority keeps its meaning but says seats in prose. |
| Use the viewing angle with the seating in the TV viewing story (writer prompt, contract, shared authority) | Quote a viewing angle only where it genuinely helps the customer; otherwise it stays in the Technical Report. |
| Primary-seat scoping repeated in every section ("sell what is strong", scoped strengths) | The claim keeps its own scope; the narrative describes the whole listening area and does not repeat the distinction. |
| "Start with a recognisable moment", "open with a moment this listener cares about", "give the customer a specific moment they can imagine", "return to the original motivation in the final lines" | Open on the design decision or what the customer wants from the room, plainly and without staging a scene. Close by drawing together this cinema's strengths. |
| Picture used for the physical screen in prompt wording | Screen. |
| "Open with what this customer wants from the room", "finish on what the cinema gives the client", "the Design Summary establishes the customer's aspirations", brief requests addressed in every section | Open on a specific requirement only where the brief has one, otherwise on the system and its design decisions. The conclusion draws the cinema's strengths together without forcing a brief reference. Ordinary requirements are not dressed up as distinctive. |

Unchanged: claim grounding and claim IDs, scope rules, figures and levels, the privacy rules, section word limits, the visual design, templates, PDF styling, image and text editing controls, the approval workflow, acoustic methodology, RP22 grading and the Technical Report.
