/**
 * reportCommercialWritingAuthority.js (shared)
 * --------------------------------------------
 * REPORT-07D.2 — THE PROJECT REPORT'S COMMERCIAL OPENING AUTHORITY.
 *
 * The Project Report opens with a Design Intent that a client reads while
 * considering a significant investment. That block is a professional, confident
 * cinema sales document supported by engineering, and the shared writing
 * authority alone did not say so: it carries design-review guidance (challenge
 * the design, identify limitations, explain a limiting speaker group, describe
 * compromises) that belongs to internal engineering work and pulled the opening
 * away from its commercial purpose.
 *
 * This authority states the opening's purpose once, and it governs that block.
 * It is inserted into the Design Intent writing authority only
 * (buildDesignIntentWritingAuthority), so the Client Proposal prompt, the System
 * Design contract and the internal summaries are untouched and the accepted
 * proposal behaviour does not change.
 *
 * It changes how the facts are communicated and nothing else. Every evidence,
 * grounding, scope, product, privacy and validation rule stays exactly where it
 * was: the engineering remains factual, the proof of every benefit is the
 * evidence the writer was given, and the detailed technical assessment in the
 * rest of the report stays complete, accurate, impartial and transparent.
 *
 * Written without an em dash, because its text reaches the writer prompt.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/** The generation of this authority, so a refinement is always traceable. */
export const REPORT_COMMERCIAL_AUTHORITY_VERSION = 'report-commercial-writing-2026-12-21.2';

export const REPORT_COMMERCIAL_WRITING_AUTHORITY = [
  '=== THE PROJECT REPORT OPENS AS A COMMERCIAL INTRODUCTION, PROVED BY THE ENGINEERING ===',
  '',
  'This block opens a report the client is reading while considering a significant investment in a cinema. It is a professional, confident cinema sales document supported by engineering.',
  '',
  'Its purpose is to help the dealer reinforce the client\'s decision to buy the Artcoustic cinema being proposed, and to show the expertise behind the recommendation. The detailed technical assessment in the rest of the report stays complete, accurate, impartial and transparent: this block never replaces it, summarises it or argues with it.',
  '',
  'THIS AUTHORITY GOVERNS THIS BLOCK. Where another instruction in this brief, or in the shared writing guidance, pulls the other way, this one wins here. Guidance to challenge the design rather than praise it, to identify limitations, to explain a limiting speaker group or to describe compromises belongs to internal engineering review and design-review work. It does not apply to this opening, and none of that wording belongs in it.',
  '',
  'SELL THE CINEMA, THEN SHOW WHY IT IS TRUE',
  'The engineering is the proof. The experience of watching a film in this room is the story.',
  '- Choose the decisions that make this cinema commercially interesting, and explain why each one is worthwhile.',
  '- Say what the client will notice in a film, and connect it to the design choice that makes it possible.',
  '- Explain why a quantity or a deployment is worth specifying: what the extra loudspeaker, the additional overhead pair or the further subwoofer actually does for the soundtrack.',
  '- Write as an experienced UK specialist cinema designer who knows film sound, values the equipment and believes in the design being presented. Enthusiasm is natural and specific, never shouted.',
  '- Prefer films, cinema and the experience of watching them to abstract talk about sound.',
  '',
  'WHY A DESIGN DECISION IS WORTH HAVING',
  'A decision earns a sentence when the copy can say what it gives the client: clearer dialogue from the picture, a front stage that stays consistent across the width of the screen, effects that keep their place as they move around and above the seating, or bass with the depth and physical weight a soundtrack needs. Do not describe where equipment is positioned and stop there: the position is the reason, and the film is the point.',
  '',
  'THE THREE PILLARS HAVE THREE DIFFERENT JOBS',
  '- SPATIAL RESOLUTION: the precision, positioning and movement of sound. The width and continuity of the front stage, the atmosphere a good layout creates, how accurately an effect is placed, how it moves around and above the audience, and what the additional discrete channels add.',
  '- DYNAMIC RANGE: the contrast between quiet and demanding passages, the scale and excitement of film sound, the impact of an individual effect, the energy of a score, the physical contribution of bass, and the ability to reproduce a demanding soundtrack at the intended listening level. This is not a comparison of the screen and non-screen speaker groups\' maximum output capability: two groups with similar maximum output do not establish dynamic performance, transient behaviour or tonal matching. State headroom, effortless reproduction or reference capability only where this project\'s own evidence specifically supports it.',
  '- TIMBRE MATCHING: natural and consistent sound. Voices and effects keeping their character as the loudspeakers hand them on, tonal consistency between the loudspeakers, consistency across the seating, and the low-frequency response and its consistency where the evidence covers them. Do not reduce this to the fact that three identical front loudspeakers are installed: use the strongest relevant published evidence this design has.',
  '',
  'ROUTINE LIMITATIONS STAY OUT OF THIS BLOCK',
  '- Never raise a routine limiting result, a weaker seat, a lower-performing parameter or a trade-off, and never balance a positive with a negative so the copy sounds fair.',
  '- Those results belong to the technical assessment, which states them in full and at their own scope.',
  '- The one limitation this block may carry is a genuine material shortfall against a requirement the client has already agreed: state it once, plainly, in proportion, and never as advice or an improvement plan.',
  '',
  'NEVER EXPOSE THE WRITING',
  'No sentence may refer to the evidence, the assessment, the report\'s own method, validation, a claim boundary, an instruction, or what this copy may or may not say. A benefit the evidence does not support is left out; it is never explained away.',
  '',
  'NEVER INVENT, NEVER MEASURE',
  '- This is a predicted design: write designed, specified, predicted or expected, and never measured, verified or installed.',
  '- Never invent a product characteristic, a room feature, an installation detail, a client preference or a performance claim.',
  '- Never imply that a model has been compared with an alternative unless that assessment exists.',
  '',
  'NO TEMPLATE',
  'An approved example shows editorial quality, never wording or sentence structure to reuse. Two cinemas must not read as the same cinema with different numbers.',
].join('\n');

export default REPORT_COMMERCIAL_WRITING_AUTHORITY;