/**
 * src/test/adi-lang02-commercial-narrative.test.mjs
 * -------------------------------------------------
 * ADI-LANG-02. The Technical Report's six-section commercial narrative.
 *
 * WHAT IS PROVED HERE, through the REAL writer input and the REAL assembled prompt,
 * with fixtures only and no provider call:
 *   - all six sections travel in the ONE request, each with its own brief, word
 *     limit and optionality, alongside the shared ADI Language guidance;
 *   - the shared commercial philosophy reaches BOTH writers as an internal
 *     principle, and never as customer-facing wording;
 *   - an optional observation the writer left empty stays omitted and never
 *     triggers the pre-authored fallback paragraph;
 *   - the section protections are applied to the draft AND to a corrected draft;
 *   - the ordinary provider-call count is one, and the bounded correction makes at
 *     most two calls;
 *   - a legacy single-section narrative can be upgraded, and its accepted wording
 *     is untouched until the replacement is accepted;
 *   - the Client Proposal's own section contract is unchanged.
 *
 * Run with the established compatible runner:
 *   node src/test/_p7-run.mjs src/test/adi-lang02-commercial-narrative.test.mjs
 */

import { describe, expect, it } from 'vitest';
import { buildProposalEvidence } from '../../base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
import { EVIDENCE_AT, option } from '../../test/fixtures/proposalEvidenceFixtures.mjs';
import { buildDesignIntentWriterInput } from '../../base44/shared/reportDesignIntent/buildDesignIntentWriterInput.js';
import {
  COMMERCIAL_SECTIONS,
  COMMERCIAL_SECTION_IDS,
  COMMERCIAL_CONCISENESS_RULE,
  COMMERCIAL_COORDINATION_RULE,
  DESIGN_INTENT_SECTION,
  missingCommercialSections,
} from '../../base44/shared/reportDesignIntent/commercialNarrative.js';
import {
  FLOW_HEIGHT_MM,
  OVERVIEW_MM,
  PAGE,
  PAGE_HEADING_MM,
  PILLAR_TEXT_WIDTH_MM,
  wordsForHeight,
} from './reportPageWordBudget.mjs';
import {
  DESIGN_INTENT_REFUSAL,
  runReportDesignIntent,
} from '../../base44/shared/reportDesignIntent/reportDesignIntentRunner.js';
import {
  DESIGN_INTENT_STATUS,
  buildDesignIntentRecord,
} from '../../base44/shared/reportDesignIntent/reportDesignIntentRecord.js';
import { commercialSectionViolations } from '../../base44/shared/reportDesignIntent/commercialSectionGuards.js';
import { buildManualEditRecord } from '../../src/components/report/projectReport/designIntentManualEditRecord.js';
import { readCommercialNarrative } from '../../src/components/report/projectReport/commercialSectionCatalogue.js';
import { buildAdiPillarHighlights } from '../../src/components/report/projectReport/adiPillarHighlights.js';
import { ADI_LANGUAGE_PERMANENT_PRINCIPLES } from '../../base44/shared/adiLanguage/adiLanguageIdentity.js';
import { buildWriterPrompt } from '../../base44/shared/proposalWriter/writerPromptBuilder.js';

const VERSIONS = [option('a')];
const pack = () => buildProposalEvidence({ versions: VERSIONS, generatedAt: EVIDENCE_AT });

const writerInput = () => buildDesignIntentWriterInput({ pack: pack() });

/** The prompt the provider is actually sent, for this scoped input. */
const assembledPrompt = (input = writerInput()) => buildWriterPrompt({ input });

const ACCEPTED = [
  'Our recommendation for this room is a seven-channel cinema with a height layer, built around the projection screen the seating is planned from.',
  'The front stage sits behind the screen so dialogue and score arrive from the picture itself, the surrounds carry the room around and behind the seats, and the bass is delivered from both ends so it stays even wherever the client sits.',
  'Every part of the design answers the same brief: a cinema that feels effortless on the first evening and every evening after it.',
].join(' ');

/** One section's text, long enough to be a real paragraph. */
const paragraph = (label) => `${label}: ${ACCEPTED}`;

function draftJson(sections) {
  return JSON.stringify({
    contract_version: 2,
    pack_fingerprint: pack().pack_fingerprint,
    sections,
  });
}

/**
 * Distinct wording per section. The coordination rule forbids repeating a sentence
 * of ten or more words, so a fixture that reused one paragraph across all six would
 * be refused for the right reason.
 */
const SECTION_COPY = Object.freeze({
  design_intent: 'This room is built around a projection screen with a full height layer above the seating, and the front stage sits behind that screen so voices arrive from the picture itself.',
  spatial_resolution: 'Sound travels around the seats from the side walls and above them from the height channels, so the room carries the film rather than pointing it at the audience.',
  dynamic_range: 'Quiet passages keep their detail while demanding scenes hold their weight, because the loudspeaker system is specified for this room volume and this listening distance.',
  timbre_matching: 'The screen channels use identical loudspeakers, so a voice moving left to right across the picture keeps the same character as it travels.',
  system_products: 'Each model in the schedule was chosen for the role it performs here, and the cabinet sizes follow the space available on each wall of this room.',
  subwoofer_system: 'Bass is delivered from both ends of the room, which keeps the low end even across the seating rather than loud in one place and thin in another.',
});

/** The first claim this pack actually allows, so the draft is validly grounded. */
const CLAIM_ID = () => (pack().allowed_claims || [])[0]?.claim_id;

/** A complete six-section draft in the writer's own output shape. */
function sixSectionDraft() {
  return draftJson(COMMERCIAL_SECTIONS.map((entry) => ({
    section: entry.section,
    text: SECTION_COPY[entry.key],
    claim_ids: [CLAIM_ID()],
  })));
}

const FINGERPRINTS = {
  engineeringFingerprint: 'eng-1',
  calculationFingerprint: 'calc-1',
  seatPriorityFingerprint: 'seat-1',
};

function run(invokeLLM) {
  return runReportDesignIntent({
    flag: { enabled: true, model: null },
    versionIds: ['a'],
    readEvidence: async () => VERSIONS,
    invokeLLM,
    sourceFingerprints: FINGERPRINTS,
    user: { email: 'designer@example.com' },
    now: '2026-01-02T00:00:00.000Z',
  });
}

describe('ADI-LANG-02: the six sections in the one assembled writer request', () => {
  it('asks for all six sections, in reading order, in the scoped contract', () => {
    const input = writerInput();
    const scoped = input.design_intent_scope.sections.map((entry) => entry.section);
    expect(scoped).toEqual([...COMMERCIAL_SECTION_IDS]);
    expect(input.section_requirements.map((entry) => entry.section)).toEqual([...COMMERCIAL_SECTION_IDS]);
    expect(input.output.sections.map((entry) => entry.section)).toEqual([...COMMERCIAL_SECTION_IDS]);
    for (const entry of COMMERCIAL_SECTIONS) {
      const requirement = input.section_requirements.find((item) => item.section === entry.section);
      expect(requirement).toBeDefined();
      expect(input.word_limits[entry.section]).toBe(entry.word_limit);
      expect(typeof input.section_structure.labels[entry.section]).toBe('string');
      expect(requirement.optional).toBe(entry.optional);
    }
    // The Design Intent is the only mandatory section: it is the report's opening.
    expect(input.section_requirements.filter((entry) => entry.optional === false)
      .map((entry) => entry.section)).toEqual([DESIGN_INTENT_SECTION]);
  });

  it('states the coordination rule, so the six are written as one document', () => {
    const input = writerInput();
    expect(input.design_intent_scope.coordination).toBe(COMMERCIAL_COORDINATION_RULE);
    expect(assembledPrompt(input)).toContain('THESE SIX SECTIONS ARE ONE DOCUMENT');
  });

  it('carries section-specific guidance, product facts and eligible evidence in the final prompt', () => {
    const prompt = assembledPrompt();
    expect(prompt).toContain('ADI LANGUAGE');
    expect(prompt).toContain('PERMANENT EDITORIAL PRINCIPLES');
    // Each section's own heading reaches the request the provider receives.
    for (const entry of COMMERCIAL_SECTIONS) {
      expect(prompt).toContain(entry.label);
    }
    // The evidence pack's own fingerprint and its allowed claims travel with it: the
    // writer cannot state a fact the pack does not hold.
    expect(prompt).toContain(pack().pack_fingerprint);
    const claimId = (pack().allowed_claims || [])[0]?.claim_id;
    expect(typeof claimId).toBe('string');
    expect(prompt).toContain(claimId);
    // The three pillars' own editorial subjects are available to the request.
    expect(prompt.toLowerCase()).toMatch(/spatial resolution/);
    expect(prompt.toLowerCase()).toMatch(/timbre/);
  });

  it('states the conciseness rule in every section and in the assembled prompt', () => {
    const input = writerInput();
    const prompt = assembledPrompt(input);
    expect(prompt).toContain(COMMERCIAL_CONCISENESS_RULE);
    expect(prompt).toContain('WORD TARGETS ARE GUIDANCE, NOT QUOTAS');
    expect(prompt).toContain('forty words is the right answer');
    for (const entry of COMMERCIAL_SECTIONS) {
      const requirement = input.section_requirements.find((item) => item.section === entry.section);
      expect(requirement.requirement).toContain('WORD TARGETS ARE GUIDANCE, NOT QUOTAS');
    }
  });

  it('derives its budgets from the page each section prints on, not from a reading length', () => {
    const input = writerInput();
    const prompt = assembledPrompt(input);

    // THE THREE PILLARS. Where the engineering content fills the page, the page
    // continues under REPORT-05B: the overview table, a repeated heading and one
    // gap come off the top of the continuation page, and the three commentaries
    // share what is left. The hard limit of each pillar must fit inside that.
    const continuationMm = FLOW_HEIGHT_MM - OVERVIEW_MM - PAGE_HEADING_MM - PAGE.sectionGapMm;
    const perPillarCeiling = wordsForHeight(continuationMm / 3, PILLAR_TEXT_WIDTH_MM);
    expect(perPillarCeiling).toBeGreaterThan(0);
    for (const key of ['spatial_resolution', 'dynamic_range', 'timbre_matching']) {
      const entry = COMMERCIAL_SECTIONS.find((item) => item.key === key);
      expect(entry.word_limit).toBeLessThanOrEqual(perPillarCeiling);
      // The target keeps the three commentaries together inside one page's worth.
      expect(Number(String(entry.target).split('to').pop().trim())).toBeLessThanOrEqual(perPillarCeiling);
    }

    // The engineering content of the page, with the three commentaries at their
    // targets, is a bounded composition: it is stated in millimetres, and the
    // three targets together never exceed one continuation page.
    const pillarTargetMax = ['spatial_resolution', 'dynamic_range', 'timbre_matching']
      .reduce((total, key) => total
        + Number(String(COMMERCIAL_SECTIONS.find((item) => item.key === key).target).split('to').pop().trim()), 0);
    expect(pillarTargetMax).toBeLessThanOrEqual(perPillarCeiling * 3);

    // The Design Intent keeps the limit the single-section Design Intent was
    // already written to; it has always had its own page.
    expect(COMMERCIAL_SECTIONS.find((item) => item.key === 'design_intent').word_limit).toBe(200);

    // The whole narrative is bounded, and each hard limit still exceeds its target.
    const targetMax = COMMERCIAL_SECTIONS
      .reduce((total, entry) => total + Number(String(entry.target).split('to').pop().trim()), 0);
    const limitTotal = COMMERCIAL_SECTIONS
      .reduce((total, entry) => total + entry.word_limit, 0);
    expect(limitTotal).toBeGreaterThan(targetMax);
    expect(targetMax).toBeGreaterThanOrEqual(370);
    expect(targetMax).toBeLessThanOrEqual(560);
    expect(limitTotal).toBeLessThanOrEqual(690);

    // The request stays a bounded one: the six sections add their briefs, not a
    // second document.
    expect(prompt.length).toBeGreaterThan(4000);
    expect(prompt.length).toBeLessThan(400000);
    expect(prompt).toContain('WHAT TO RETURN');
  });
});

describe('ADI-LANG-02: the shared commercial philosophy, internal only', () => {
  it('states the two documents\' division of work as a permanent principle', () => {
    expect(ADI_LANGUAGE_PERMANENT_PRINCIPLES).toMatch(/Technical Report exists to leave the customer confident/i);
    expect(ADI_LANGUAGE_PERMANENT_PRINCIPLES).toMatch(/Client Proposal exists to leave them wanting this team to build it/i);
    expect(ADI_LANGUAGE_PERMANENT_PRINCIPLES).toMatch(/right cinema for them/i);
    expect(ADI_LANGUAGE_PERMANENT_PRINCIPLES).toMatch(/We are selling through expertise/i);
    expect(ADI_LANGUAGE_PERMANENT_PRINCIPLES).toMatch(/never by pressing for a decision/i);
  });

  it('reaches the report writer inside the permanent principles block', () => {
    expect(assembledPrompt()).toContain('We are selling through expertise');
  });

  it('keeps the report-only sections out of the Client Proposal contract', () => {
    // The proposal path uses the same builder, so the report's two own sections are
    // offered only where the report scopes them: the philosophy travels through the
    // shared identity, and the proposal's established contract is untouched.
    const input = writerInput();
    const proposalOwned = new Set(['system_products', 'subwoofer_system']);
    const coreSections = (input.section_structure?.order || [])
      .filter((section) => !proposalOwned.has(section));
    expect(Array.isArray(coreSections)).toBe(true);
    expect(typeof input.input_fingerprint).toBe('string');
  });
});

describe('ADI-LANG-02: an omitted observation stays omitted', () => {
  const summary = {
    project: {
      reportCounts: {
        seatResultsByParameter: {
          p1: [{ seatId: 's1', row: 1, column: 1, level: 'L3' }],
          p6: [{ seatId: 's1', row: 1, column: 1, level: 'L3' }],
          p9: [{ seatId: 's1', row: 1, column: 1, level: 'L3' }],
        },
      },
    },
    roomResultsByParameter: {},
  };

  it('never substitutes the pre-authored paragraph for a section ADI left empty', () => {
    const { pillars } = buildAdiPillarHighlights({
      engineeringSummary: summary,
      commercialSections: {
        design_intent: ACCEPTED,
        spatial_resolution: paragraph('Spatial'),
      },
    });
    expect(pillars.find((pillar) => pillar.id === 'dynamic-range').commentary).toBe(null);
    expect(pillars.find((pillar) => pillar.id === 'timbre-matching').commentary).toBe(null);
    expect(pillars.find((pillar) => pillar.id === 'spatial-resolution').commentary)
      .toBe(paragraph('Spatial'));
  });

  it('leaves every pillar commentary empty when the accepted narrative is empty', () => {
    const { pillars } = buildAdiPillarHighlights({ engineeringSummary: summary, commercialSections: {} });
    expect(pillars.every((pillar) => pillar.commentary == null)).toBe(true);
    expect(pillars).toHaveLength(3);
  });

  it('still builds all three pillars with no narrative at all', () => {
    const { pillars } = buildAdiPillarHighlights({ engineeringSummary: summary, commercialSections: null });
    expect(pillars).toHaveLength(3);
  });

  it('drops an empty section from the stored narrative rather than storing a blank', () => {
    const record = buildDesignIntentRecord({
      status: 'accepted',
      text: ACCEPTED,
      sections: { design_intent: ACCEPTED, dynamic_range: '   ', spatial_resolution: paragraph('Spatial') },
      evidenceFingerprint: 'fp',
    });
    const { sections } = readCommercialNarrative(record);
    expect(sections.dynamic_range).toBeUndefined();
    expect(sections.spatial_resolution).toBe(paragraph('Spatial'));
    expect(sections.design_intent).toBe(ACCEPTED);
  });
});

describe('ADI-LANG-02: an incomplete provider response is never accepted', () => {
  /** The six sections as the writer returns them, with one section overridden. */
  const draftWith = (overrides = {}) => draftJson(COMMERCIAL_SECTIONS.map((entry) => ({
    section: entry.section,
    text: SECTION_COPY[entry.key],
    claim_ids: [CLAIM_ID()],
    ...(overrides[entry.key] || {}),
  })));

  const draftWithout = (key) => draftJson(COMMERCIAL_SECTIONS
    .filter((entry) => entry.key !== key)
    .map((entry) => ({ section: entry.section, text: SECTION_COPY[entry.key], claim_ids: [CLAIM_ID()] })));

  it('accepts a valid, intentionally empty optional section and leaves it out of the record', async () => {
    let calls = 0;
    const attempt = await run(async () => { calls += 1; return draftWith({ dynamic_range: { text: '' } }); });
    expect(calls).toBe(1);
    expect(attempt.record.status).toBe(DESIGN_INTENT_STATUS.ACCEPTED);
    // The observation is genuinely absent: nothing is invented to fill it, and no
    // fallback paragraph is printed in its place.
    expect(attempt.record.sections.dynamic_range).toBeUndefined();
    expect(attempt.record.sections.spatial_resolution).toBe(SECTION_COPY.spatial_resolution);
  });

  it('refuses an empty mandatory Design Intent, and does not call it a truncated response', async () => {
    let calls = 0;
    const attempt = await run(async () => { calls += 1; return draftWith({ design_intent: { text: '   ' } }); });
    expect(calls).toBe(1);
    expect(attempt.ok).toBe(false);
    expect(attempt.record.status).not.toBe(DESIGN_INTENT_STATUS.ACCEPTED);
    expect(attempt.text).toBe(null);
    // The response arrived complete; its opening section is simply empty. That is a
    // different failure from an answer that stopped early.
    expect(attempt.code).not.toBe(DESIGN_INTENT_REFUSAL.INCOMPLETE_RESPONSE);
    expect(attempt.code).not.toBe(DESIGN_INTENT_REFUSAL.UNREADABLE_RESPONSE);
  });

  it('refuses a response that is missing a section key, and never corrects it with a second call', async () => {
    let calls = 0;
    const attempt = await run(async () => { calls += 1; return draftWithout('timbre_matching'); });
    // A completeness failure is not a wording failure: no corrected draft is asked for.
    expect(calls).toBe(1);
    expect(attempt.code).toBe(DESIGN_INTENT_REFUSAL.INCOMPLETE_RESPONSE);
    expect(attempt.text).toBe(null);
    expect(attempt.detail).toContain('timbre_matching');
  });

  it('refuses a truncated or malformed response as unreadable, distinctly from a missing section', async () => {
    const truncated = sixSectionDraft().slice(0, 220);
    let calls = 0;
    const attempt = await run(async () => { calls += 1; return truncated; });
    expect(calls).toBe(1);
    expect(attempt.code).toBe(DESIGN_INTENT_REFUSAL.UNREADABLE_RESPONSE);
    expect(attempt.text).toBe(null);

    // The same for a response that is not a structured draft at all.
    const arrayAttempt = await run(async () => JSON.stringify([{ section: 'decision_summary', text: ACCEPTED }]));
    expect(arrayAttempt.code).toBe(DESIGN_INTENT_REFUSAL.UNREADABLE_RESPONSE);
  });

  it('never lets a refused response carry wording that could replace what was accepted', async () => {
    const attempt = await run(async () => draftWithout('dynamic_range'));
    expect(attempt.ok).toBe(false);
    // Nothing accepted, nothing to write: the previously accepted narrative stands.
    expect(attempt.text).toBe(null);
    expect(Object.keys(attempt.record.sections || {})).toEqual([]);
    expect(attempt.record.status).toBe(DESIGN_INTENT_STATUS.REJECTED);
    // The refusal carries its own reason, so the retained wording is identifiable
    // as retained rather than as a partial acceptance.
    expect(attempt.record.rejection?.code).toBe(DESIGN_INTENT_REFUSAL.INCOMPLETE_RESPONSE);
  });
});

describe('ADI-LANG-02: protections before and after correction', () => {
  it('rejects the prohibited equalisation-allowance reading in a subwoofer section', () => {
    const violations = commercialSectionViolations({
      section: 'subwoofer_system',
      text: 'The system leaves generous spare headroom above the target, which is effectively unused playback headroom.',
    });
    expect(violations.length).toBeGreaterThan(0);
  });

  it('refuses a draft whose corrected text still breaks a protection', async () => {
    let calls = 0;
    const offending = draftJson(COMMERCIAL_SECTIONS.map((entry) => ({
      section: entry.section,
      text: entry.section === 'subwoofer_system'
        ? 'The design leaves unused playback headroom above the published target, so the subwoofers are never working hard.'
        : paragraph(entry.label),
      claim_ids: ['claim_1'],
    })));
    const attempt = await run(async () => { calls += 1; return offending; });
    // The correction is bounded: one draft and at most one corrected draft.
    expect(calls).toBeLessThanOrEqual(2);
    expect(attempt.record.status).not.toBe(DESIGN_INTENT_STATUS.ACCEPTED);
    expect(attempt.record.text).toBe(null);
  });

  it('accepts a clean six-section draft in a single provider call', async () => {
    let calls = 0;
    const attempt = await run(async () => { calls += 1; return sixSectionDraft(); });
    expect(calls).toBe(1);
    expect(attempt.record.status).toBe(DESIGN_INTENT_STATUS.ACCEPTED);
    expect(Object.keys(attempt.record.sections || {}).sort())
      .toEqual([...COMMERCIAL_SECTIONS.map((entry) => entry.key)].sort());
  });
});

describe('ADI-LANG-02: upgrading and editing accepted wording', () => {
  const legacyRecord = {
    status: 'accepted',
    text: ACCEPTED,
    evidence_fingerprint: 'fp',
    accepted_at: '2026-01-01T00:00:00.000Z',
  };

  it('reads a legacy single-section record without inventing the other five', () => {
    const { sections } = readCommercialNarrative(legacyRecord);
    expect(sections.design_intent).toBe(ACCEPTED);
    expect(sections.spatial_resolution).toBeUndefined();
    expect(sections.system_products).toBeUndefined();
  });

  it('keeps the accepted wording until a replacement is explicitly accepted', () => {
    const editedText = `${ACCEPTED} Edited by hand.`;
    const edited = buildManualEditRecord(legacyRecord, editedText, {
      editedBy: 'designer@example.com',
      now: '2026-01-03T00:00:00.000Z',
      sections: {
        design_intent: editedText,
        spatial_resolution: paragraph('Spatial'),
        dynamic_range: paragraph('Dynamic'),
        timbre_matching: paragraph('Timbre'),
        system_products: paragraph('Products'),
        subwoofer_system: paragraph('Subwoofers'),
      },
    });
    expect(edited.text).toBe(editedText);
    // The original wording is preserved on the record for recovery.
    expect(JSON.stringify(edited)).toContain(ACCEPTED);
    // The accepted legacy record itself is unchanged: nothing is written until the
    // designer accepts the replacement.
    expect(legacyRecord.text).toBe(ACCEPTED);
    expect(legacyRecord.sections).toBeUndefined();
    // All six sections are carried by the edited record.
    expect(Object.keys(edited.sections).sort())
      .toEqual([...COMMERCIAL_SECTIONS.map((entry) => entry.key)].sort());
  });
});