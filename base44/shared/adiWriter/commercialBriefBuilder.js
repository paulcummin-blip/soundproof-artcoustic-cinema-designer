/**
 * commercialBriefBuilder.js (shared)
 * ----------------------------------
 * ADI-WRITER-02. THE CONCISE COMMERCIAL BRIEF.
 *
 * The full writer input is an engineering contract: the frozen pack, every claim,
 * every strength story, every rule the writer has accumulated. It is complete, and
 * it is not what an experienced designer would hand a colleague before asking them
 * to write the introduction.
 *
 * This module prepares the brief that designer WOULD write. It is deterministic —
 * no provider call, no planning stage, no new authority — and it is assembled
 * entirely from facts the existing authorities already established:
 *
 *   - the customer's priorities, from the approved brief and the verified
 *     interpretation;
 *   - the cinema and the room, from the frozen facts;
 *   - the verified specification, from the pack's own product schedule;
 *   - the significant design decisions and the reasons recorded for them;
 *   - the meaningful engineering achievements, from the claims the pack allows;
 *   - the relevant specialist knowledge, from the ADI Language selection that was
 *     already made for this request;
 *   - the product selection rationale, from the product claims;
 *   - the commercial subjects worth emphasising, from the shared subject plan;
 *   - the required material disclosures, where the evidence records one;
 *   - the scoped permissible facts with the claim references that ground them;
 *   - the document's own purpose, and the concise editorial identity.
 *
 * IT DELIBERATELY LEAVES OUT: the full parameter table, the discovery and screening
 * evidence, the raw geometry, the blocked claims, and every measurement that has no
 * customer-facing role. The complete pack still travels with the request for
 * independent validation — the writer is simply not asked to read it.
 *
 * The P14 target-to-capability difference is never offered here, in any form.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { commercialWriterIdentity, COMMERCIAL_DOCUMENT } from './commercialWriterIdentity.js';
import {
  COMMERCIAL_SURPLUS_DIRECTION,
  surplusSubjectClaimIds,
} from './commercialSurplusGuard.js';

/** Identifies this brief revision on every evaluation record. */
export const COMMERCIAL_BRIEF_VERSION = 'adi-commercial-brief-2026-12-21';

/** The most claims the brief offers, strongest first. */
const MAX_CLAIMS = 24;

function text(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function firstOption(input) {
  const options = Array.isArray(input?.evidence_pack?.options) ? input.evidence_pack.options : [];
  return options[0] || null;
}

/** The room and cinema facts the brief states, from the frozen facts only. */
function cinemaFacts(option, input) {
  const facts = option?.facts || {};
  const room = facts.room || input?.design_geometry_context?.room || null;
  const display = facts.display || facts.screen || null;
  const seating = facts.seating || null;
  return {
    room: room ? {
      length_m: room.length_m ?? room.lengthM ?? null,
      width_m: room.width_m ?? room.widthM ?? null,
      height_m: room.height_m ?? room.heightM ?? null,
      volume_m3: room.volume_m3 ?? null,
    } : null,
    display: display ? {
      type: display.type ?? display.display_type ?? null,
      viewable_width_m: display.viewable_width_m ?? display.viewableWidthM ?? null,
      size_label: display.label ?? display.size_label ?? null,
    } : null,
    seating: seating ? {
      rows: seating.rows ?? seating.row_count ?? null,
      seats: seating.seats ?? seating.seat_count ?? null,
    } : null,
    system_format: facts.system_format ?? input?.design_interpretation?.view?.system_format ?? null,
    channels: facts.channels ?? null,
  };
}

/** The product schedule as the brief states it: models, quantities, roles. */
function specification(option) {
  const products = option?.facts?.products || option?.products || null;
  if (!products) return null;
  if (Array.isArray(products)) {
    return products
      .map((entry) => {
        const name = text(entry?.name) || text(entry?.model);
        const count = entry?.count ?? entry?.quantity ?? null;
        const role = text(entry?.role);
        if (!name) return null;
        return `${role ? `${role}: ` : ''}${name}${count ? ` × ${count}` : ''}`;
      })
      .filter(Boolean);
  }
  return null;
}

/** The reasons the design is as it is, from the verified interpretation. */
function designDecisions(input) {
  const view = input?.design_interpretation?.view || input?.design_interpretation || {};
  const decisions = Array.isArray(view?.design_decisions) ? view.design_decisions : [];
  const saved = Array.isArray(input?.design_intent_scope?.required_saved_reasons)
    ? input.design_intent_scope.required_saved_reasons
    : [];
  const merged = [...saved, ...decisions]
    .map((entry) => (typeof entry === 'string' ? entry.trim() : text(entry?.reason) || text(entry?.decision)))
    .filter(Boolean);
  return [...new Set(merged)];
}

/** The customer's own priorities, from the approved brief and interpretation. */
function customerPriorities(input) {
  const view = input?.design_interpretation?.view || input?.design_interpretation || {};
  const stated = [
    text(view?.customer_priorities),
    text(view?.brief_summary),
    text(input?.editorial_brief?.customer_priorities),
    text(input?.editorial_brief?.brief),
    // The frozen facts carry the recorded priorities where no interpretation was
    // supplied, so a brief built from the pack alone still knows who it is for.
    text(firstOption(input)?.facts?.customer_priorities),
  ].filter(Boolean);
  return stated.length > 0 ? stated[0] : null;
}

/** The claims worth offering: strongest first, surplus subjects withheld. */
function permissibleClaims(input) {
  const allowed = Array.isArray(input?.evidence_pack?.allowed_claims)
    ? input.evidence_pack.allowed_claims
    : (Array.isArray(input?.allowed_claims) ? input.allowed_claims : []);
  const withheld = new Set(surplusSubjectClaimIds(allowed));
  const stories = Array.isArray(firstOption(input)?.strength_stories)
    ? firstOption(input).strength_stories
    : [];
  const rankOf = new Map();
  for (const story of stories) {
    for (const id of (Array.isArray(story?.allowed_claim_ids) ? story.allowed_claim_ids : [])) {
      if (!rankOf.has(id)) rankOf.set(id, Number(story?.rank) || 99);
    }
  }
  return allowed
    .filter((claim) => text(claim?.claim_id) && !withheld.has(claim.claim_id))
    .sort((a, b) => (rankOf.get(a.claim_id) ?? 99) - (rankOf.get(b.claim_id) ?? 99))
    .slice(0, MAX_CLAIMS)
    .map((claim) => ({
      claim_id: claim.claim_id,
      subject: text(claim?.area) || text(claim?.label) || null,
      kind: claim?.kind ?? null,
      scope: claim?.scope ?? null,
      level: claim?.level ?? null,
      may_state: text(claim?.statement) || text(claim?.wording) || null,
    }));
}

/** The ADI Language guidance already selected for this request, if any. */
function specialistKnowledge(input) {
  const block = text(input?.adi_language_block) || text(input?.adi_language?.block);
  return block;
}

/** The commercial subjects the shared plan says deserve emphasis. */
function commercialEmphasis(input) {
  const block = text(input?.adi_language?.commercial_subjects)
    || text(input?.commercial_subjects);
  return block;
}

/** A material shortfall the customer genuinely needs to be told about. */
function materialDisclosures(input) {
  const view = input?.design_interpretation?.view || input?.design_interpretation || {};
  const stated = view?.material_disclosures ?? view?.shortfalls ?? null;
  if (Array.isArray(stated)) return stated.map(text).filter(Boolean);
  return text(stated) ? [text(stated)] : [];
}

/**
 * Build the concise commercial brief.
 *
 * @param {Object} input
 * @param {Object} input.writerInput — the full writer input the existing builder produced
 * @param {string} [input.documentKind] — COMMERCIAL_DOCUMENT
 * @returns {Object|null} the brief, or null when the input carries no pack
 */
export function buildCommercialBrief({ writerInput, documentKind = COMMERCIAL_DOCUMENT.TECHNICAL_REPORT } = {}) {
  const option = firstOption(writerInput);
  if (!option) return null;

  const identity = commercialWriterIdentity(documentKind);
  if (!identity) return null;

  return {
    brief_version: COMMERCIAL_BRIEF_VERSION,
    document: documentKind,
    identity,
    purpose: documentKind === COMMERCIAL_DOCUMENT.TECHNICAL_REPORT
      ? 'Make the customer confident that this cinema has been designed by people who know exactly what they are doing.'
      : 'Make the customer want this cinema built, and understand why it is worth the investment.',
    customer_priorities: customerPriorities(writerInput),
    cinema: cinemaFacts(option, writerInput),
    specification: specification(option),
    design_decisions: designDecisions(writerInput),
    achievements: permissibleClaims(writerInput)
      .filter((claim) => claim.level || claim.kind === 'strength')
      .map((claim) => claim.may_state)
      .filter(Boolean)
      .slice(0, 6),
    specialist_knowledge: specialistKnowledge(writerInput),
    commercial_emphasis: commercialEmphasis(writerInput),
    material_disclosures: materialDisclosures(writerInput),
    permissible_claims: permissibleClaims(writerInput),
    protections: COMMERCIAL_SURPLUS_DIRECTION,
  };
}

/** The brief as the writer reads it: one block, no JSON scaffolding. */
export function commercialBriefBlock(brief) {
  if (!brief) return '';
  const lines = ['=== THE BRIEF ===', brief.identity, '', `THE DOCUMENT: ${brief.purpose}`];

  if (brief.customer_priorities) {
    lines.push('', `THE CUSTOMER WANTS: ${brief.customer_priorities}`);
  }
  if (brief.cinema) {
    const room = brief.cinema.room;
    const parts = [
      room?.length_m && room?.width_m && room?.height_m
        ? `${room.length_m} × ${room.width_m} × ${room.height_m} m`
        : null,
      brief.cinema.display?.size_label || (brief.cinema.display?.viewable_width_m
        ? `${brief.cinema.display.viewable_width_m} m image` : null),
      brief.cinema.seating?.seats ? `${brief.cinema.seating.seats} seats` : null,
      brief.cinema.system_format,
    ].filter(Boolean);
    if (parts.length > 0) lines.push(`THE ROOM: ${parts.join(' · ')}`);
  }
  if (Array.isArray(brief.specification) && brief.specification.length > 0) {
    lines.push('', 'WHAT IS SPECIFIED:', ...brief.specification.map((line) => `  - ${line}`));
  }
  if (brief.design_decisions.length > 0) {
    lines.push('', 'WHY IT IS DESIGNED THIS WAY (recorded, never invented):',
      ...brief.design_decisions.map((line) => `  - ${line}`));
  }
  if (brief.achievements.length > 0) {
    lines.push('', 'WHAT IT GENUINELY ACHIEVES:', ...brief.achievements.map((line) => `  - ${line}`));
  }
  if (brief.material_disclosures.length > 0) {
    lines.push('', 'WHAT MUST BE STATED HONESTLY, ONCE, IN PROPORTION:',
      ...brief.material_disclosures.map((line) => `  - ${line}`));
  }
  if (brief.commercial_emphasis) {
    lines.push('', 'WHERE THE EMPHASIS BELONGS:', brief.commercial_emphasis);
  }
  if (brief.specialist_knowledge) {
    lines.push('', 'RELEVANT SPECIALIST KNOWLEDGE:', brief.specialist_knowledge);
  }
  if (brief.permissible_claims.length > 0) {
    lines.push('', 'WHAT YOU MAY STATE, AND THE CLAIM THAT GROUNDS IT:',
      ...brief.permissible_claims.map((claim) => `  - [${claim.claim_id}] ${claim.may_state}`));
  }
  lines.push('', brief.protections);
  return lines.join('\n');
}

export default buildCommercialBrief;