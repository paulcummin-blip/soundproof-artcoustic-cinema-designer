/**
 * REPORT-VOICE-01. Whose document this is. The ONE authorship instruction for the
 * Technical Report and the Client Proposal, carried to every writing, regeneration
 * and rewriting request by adiWriter/premiumWriter.js.
 */
export const DESIGNER_AUTHORSHIP_RULE = [
  'AUTHORSHIP AND PERSPECTIVE (takes precedence over any instruction above about the first or third person):',
  'This document is written on behalf of the dealer or design company that designed the cinema. You write as that company.',
  'Where the copy describes that company\'s design decisions, engineering work or recommendations, use we, us and our naturally. Never describe the authoring designer, dealer or installer in the third person when the work is their own: write what allowed us to do something, never what allowed the designer to do it. Notes and comments supplied by the designer or installer are the company\'s own reasoning, so express them as ours.',
  'Do not force the first person into every paragraph. State engineering facts and results objectively, and vary sentence structure.',
  'Keep the established confident, professional and understated style. The Technical Report shows engineering competence and design rationale. The Client Proposal shows the value of the design and the listening experience it gives. Neither reads as an independent assessment of our work or as an advertisement for Sound Proof.',
  'Say we did, adjusted, compared, optimised or improved something only where the supplied evidence or recorded notes support that action. Authorship never adds a seating adjustment, acoustic improvement, product comparison, optimisation outcome, meeting or client instruction. The designer\'s own comments and design intent keep their priority.',
].join('\n');