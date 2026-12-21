/**
 * report-design-intent.test.mjs
 * -----------------------------
 * The Project Report's Astra Design Intent: the brief, the section-scoped writer
 * input, the failure-isolated attempt, and the display rule that decides whether
 * a narrative is ever shown.
 *
 * The report evidence is the project's own saved-report fixture, so the pack and
 * the writer input are the real ones. The provider and the clock are injected, so
 * every ending is exercised without a live project and without a real provider.
 * The engineering path is untouched by all of this: each case below ends with the
 * report still standing on its own deterministic Design Intent.
 */

import { describe, expect, it } from 'vitest';
import { buildProposalEvidence } from '../base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
import { EVIDENCE_AT, option } from './fixtures/proposalEvidenceFixtures.mjs';
import {
  DESIGN_INTENT_CONTENT_BRIEF,
  DESIGN_INTENT_REQUIREMENT,
  DESIGN_INTENT_SECTION,
  DESIGN_INTENT_TARGET_WORDS,
  DESIGN_INTENT_WORD_LIMIT,
} from '../base44/shared/reportDesignIntent/designIntentBrief.js';
import { buildDesignIntentWriterInput } from '../base44/shared/reportDesignIntent/buildDesignIntentWriterInput.js';
import {
  COMMERCIAL_CONCISENESS_RULE,
  COMMERCIAL_SECTION_IDS,
} from '../base44/shared/reportDesignIntent/commercialNarrative.js';
import {
  DESIGN_INTENT_STATUS,
  buildDesignIntentRecord,
  isCompleteNarrative,
  readAcceptedDesignIntent,
} from '../base44/shared/reportDesignIntent/reportDesignIntentRecord.js';
import {
  DESIGN_INTENT_REFUSAL,
  designIntentTextFromOutput,
  runReportDesignIntent,
} from '../base44/shared/reportDesignIntent/reportDesignIntentRunner.js';
import {
  DESIGN_INTENT_SOURCE,
  resolveDesignIntent,
} from '../src/components/report/projectReport/designIntentAuthority.js';

const REPORT_VERSIONS = [option('a')];
const reportPack = () => buildProposalEvidence({ versions: REPORT_VERSIONS, generatedAt: EVIDENCE_AT });

const FINGERPRINTS = {
  engineeringFingerprint: 'eng-1',
  calculationFingerprint: 'calc-1',
  seatPriorityFingerprint: 'seat-1',
};

const ACCEPTED_TEXT = [
  'Our recommendation for this room is a seven-channel cinema with a height layer, built around the projection screen the seating is planned from.',
  'The front stage sits behind the screen so dialogue and score arrive from the picture itself, the surrounds carry the room around and behind the seats, and the bass is delivered from both ends so it stays even wherever the client sits.',
  'Every part of the design answers the same brief: a cinema that feels effortless on the first evening and every evening after it.',
].join(' ');

/**
 * The contract's own returned draft: all six sections, in the writer's output shape.
 * The five optional observations are returned EMPTY, which is a legitimate omission:
 * the answer is complete, and the report prints nothing for them.
 */
function draft(text, claimIds = []) {
  return JSON.stringify({
    contract_version: 2,
    pack_fingerprint: reportPack().pack_fingerprint,
    sections: [
      { section: DESIGN_INTENT_SECTION, text, claim_ids: claimIds },
      ...['spatial_resolution', 'dynamic_range', 'timbre_matching', 'system_products', 'subwoofer_system']
        .map((section) => ({ section, text: '', claim_ids: [] })),
    ],
  });
}

function baseAttempt(overrides = {}) {
  return runReportDesignIntent({
    flag: { enabled: true, model: null },
    versionIds: ['a'],
    readEvidence: async () => REPORT_VERSIONS,
    invokeLLM: async () => draft(ACCEPTED_TEXT, ['claim_1']),
    sourceFingerprints: FINGERPRINTS,
    user: { email: 'designer@example.com' },
    now: '2026-01-02T00:00:00.000Z',
    ...overrides,
  });
}

describe('the Design Intent brief', () => {
  it('states the report requirements and never a treatment product', () => {
    // The Design Intent is not a recommendation: the block is written as the
    // design team's own account of the design, and no opening phrase is mandated.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/design intent/i);
    expect(DESIGN_INTENT_REQUIREMENT).not.toMatch(/Begin with a professional recommendation/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/never announce a recommendation/i);
    // The content the block explains: design choices, picture and sound, and the
    // performance strengths that make this room worth investing in. REPORT-07D.2:
    // a routine limitation is not part of the opening; only a genuine material
    // shortfall against an agreed requirement may be stated.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/design choices/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/relationship between the picture and the sound/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/performance strengths/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/genuine material shortfall against a requirement the client has already agreed/i);
    expect(DESIGN_INTENT_REQUIREMENT).not.toMatch(/limitations relevant to the client/i);
    // The copy is driven by this project's own facts rather than recited from a
    // schedule, and the room dimensions are not repeated.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/DRIVE THE COPY WITH THIS PROJECT'S OWN FACTS/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/no equipment-by-equipment schedule/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/no repeated room dimensions/i);
    // The three core performance ideas, developed as prose and never as headings.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/SPATIAL RESOLUTION is how the loudspeaker arrangement/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/TIMBRE MATCHING is how the loudspeaker layers/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/DYNAMIC RANGE is how much headroom/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/never as headings/i);
    // The plain register, and the rhetoric the block refuses.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/short direct sentences, active voice/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/no figurative or anthropomorphic language/i);
    // The length on the report's first page: a few short paragraphs, no rigid
    // three-paragraph structure.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/a few short paragraphs/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/130 to 175 words/i);
    // The safety rules are unchanged.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/translate the established engineering principles/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/recorded designer intent/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/never paraphrase the designer/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/natural British English/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/never name a treatment product/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/never invent a physical loudspeaker position/i);
  });

  it('carries a concise content brief, not literal sentence frames', () => {
    // The brief states what the Design Intent explains, without prescribing
    // paragraph structure or a fixed opening, so each project can read differently.
    expect(DESIGN_INTENT_CONTENT_BRIEF).toMatch(/design choices/i);
    expect(DESIGN_INTENT_CONTENT_BRIEF).toMatch(/relationship between the picture and the sound/i);
    expect(DESIGN_INTENT_CONTENT_BRIEF).toMatch(/No fixed opening, paragraph sequence or conclusion/i);
    expect(DESIGN_INTENT_REQUIREMENT).toContain(DESIGN_INTENT_CONTENT_BRIEF);
    // No literal sentence frames remain in the brief.
    expect(DESIGN_INTENT_REQUIREMENT).not.toMatch(/APPROVED SENTENCE FRAMES/);
    expect(DESIGN_INTENT_REQUIREMENT).not.toMatch(/DESIGN INTENT SENTENCE FRAMES/);
    expect(DESIGN_INTENT_REQUIREMENT).not.toMatch(/take each frame as your starting point/i);
  });

  it('lets Astra decide emphasis and organisation, without a forced opening or sequence', () => {
    // No fixed opening is imposed.
    expect(DESIGN_INTENT_REQUIREMENT).not.toMatch(/OPEN ON THE CINEMA EXPERIENCE/);
    expect(DESIGN_INTENT_REQUIREMENT).not.toMatch(/THE ORDER IS THE HIERARCHY/);
    // The experience leads, but no rigid paragraph order is fixed.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/no fixed order is imposed beyond that/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/never claim the same experience at every seat/i);
  });

  it('writes design reasoning, never the summary again, and never marketing filler', () => {
    // The facts the Project Summary above the block already states are not recited.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/NEVER REPEAT THE SUMMARY ABOVE THIS BLOCK/);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/only where it helps explain why the design works/i);
    // Spatial resolution, timbre and dynamic range are made specific.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/name a layer, channel or product only where needed to explain a distinctive relationship/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/close tonal consistency/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/within the groups the evidence assessed/i);
    // REPORT-07D.2: timbre explains natural, consistent sound (voices keeping
    // their character, consistency across the seating), never one repeated
    // sentence about matched front loudspeakers.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/a voice or an effect keeping its character as the loudspeakers hand it on/i);
    // Dynamic range is the contrast and scale of a film soundtrack, never a
    // comparison of the two speaker groups' maximum output.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/contrast between quiet and demanding passages/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/never raise a limiting layer here/i);
    // The bass is stated from the published extension, and no gain is invented.
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/predicted low-frequency response/i);
    expect(DESIGN_INTENT_REQUIREMENT).toMatch(/never invent room gain/i);
    // The marketing filler the block refuses is named, so it is never written.
    for (const phrase of [
      'remarkably',
      'exceptional experience',
      'serious cinema-scale',
      'drawn into the action',
      'becomes part of the scene',
      'preserve their own tonal character',
      'stable connection between sound and picture',
      'substantial scale alongside quiet dialogue',
    ]) {
      expect(DESIGN_INTENT_REQUIREMENT.toLowerCase()).toContain(phrase);
    }
    // And the register it is written with instead.
    for (const preferred of ['consistent', 'close', 'strong', 'substantial headroom', 'useful reserve', 'clear coverage', 'predicted response', 'tonal consistency']) {
      expect(DESIGN_INTENT_REQUIREMENT.toLowerCase()).toContain(preferred);
    }
  });

  it('scopes the real writer input to the six coordinated sections, opening with the Design Intent', () => {
    const pack = reportPack();
    const input = buildDesignIntentWriterInput({ pack });

    // ADI-LANG-02: the request asks for the whole coordinated narrative in ONE call,
    // and the Design Intent is the section this test's brief governs.
    expect(input.section_requirements.map((entry) => entry.section))
      .toEqual([...COMMERCIAL_SECTION_IDS]);
    const designIntent = input.section_requirements
      .find((entry) => entry.section === DESIGN_INTENT_SECTION);
    expect(designIntent.word_limit).toBe(DESIGN_INTENT_WORD_LIMIT);
    expect(designIntent.optional).toBe(false);
    // ADI-LANG-02: the report's own accepted Design Intent brief is the requirement
    // the writer is actually called with, carried WHOLE rather than replaced.
    expect(designIntent.requirement).toContain(DESIGN_INTENT_REQUIREMENT);
    expect(designIntent.requirement).toMatch(/design choices/i);
    expect(designIntent.requirement).toMatch(/NEVER REPEAT THE SUMMARY ABOVE THIS BLOCK/);
    // The original protections still travel: the banned opening, the banned filler,
    // the three performance ideas and the predicted-capability rule.
    expect(designIntent.requirement).toMatch(/never announce a recommendation/i);
    expect(designIntent.requirement).toMatch(/NEVER USE THESE WORDS AND PHRASES/i);
    expect(designIntent.requirement).toMatch(/STATE A PREDICTED CAPABILITY CONFIDENTLY/i);
    // And the new coordinated guidance is appended alongside it, not in place of it.
    expect(designIntent.requirement).toContain(COMMERCIAL_CONCISENESS_RULE);
    expect(designIntent.requirement.indexOf(DESIGN_INTENT_REQUIREMENT))
      .toBeLessThan(designIntent.requirement.indexOf(COMMERCIAL_CONCISENESS_RULE));
    // NO CONFLICTING INSTRUCTIONS. The Client Proposal's decision_summary requirement
    // speaks of a proposal and of a Design Overview section the report does not have,
    // and asks for a recommendation opening the report brief forbids, so it is not
    // carried into the report's Design Intent at all.
    for (const proposalOnly of [
      'this proposal outlines',
      'Design Overview',
      'Never say this proposal',
      'the reason for the recommendation',
    ]) {
      expect(designIntent.requirement).not.toContain(proposalOnly);
    }
    // The stated length and the validated ceiling are the report's own, and agree.
    expect(designIntent.target_words).toBe(DESIGN_INTENT_TARGET_WORDS);
    expect(designIntent.requirement).toContain('130 to 175 words');
    expect(designIntent.word_limit).toBeGreaterThan(175);
    // Every section the request asks for has its own word limit, including the two
    // the report asks for and the Client Proposal never does.
    expect(Object.keys(input.word_limits)).toEqual([...COMMERCIAL_SECTION_IDS]);
    expect(input.output.sections.map((entry) => entry.section)).toEqual([...COMMERCIAL_SECTION_IDS]);
    expect(input.design_intent_scope.section).toBe(DESIGN_INTENT_SECTION);
    // The frozen evidence travels whole, and the scope is its own identity.
    expect(input.evidence_pack.pack_fingerprint).toBe(pack.pack_fingerprint);
    expect(typeof input.input_fingerprint).toBe('string');
    expect(input.input_fingerprint).not.toBe(pack.pack_fingerprint);
  });
});

describe('one attempt', () => {
  it('accepts a validated draft and records the evidence it was written from', async () => {
    const pack = reportPack();
    const attempt = await baseAttempt({
      validate: () => ({
        valid: true,
        output: {
          sections: COMMERCIAL_SECTION_IDS.map((section) => ({
            section,
            text: section === DESIGN_INTENT_SECTION ? ACCEPTED_TEXT : '',
            claim_ids: section === DESIGN_INTENT_SECTION ? ['claim_1'] : [],
          })),
        },
        violations: [],
      }),
    });

    expect(attempt.ok).toBe(true);
    expect(attempt.text).toBe(ACCEPTED_TEXT);
    expect(attempt.record.status).toBe(DESIGN_INTENT_STATUS.ACCEPTED);
    expect(attempt.record.text).toBe(ACCEPTED_TEXT);
    expect(attempt.record.evidence_fingerprints).toEqual(FINGERPRINTS);
    expect(attempt.record.evidence_pack_fingerprint).toBe(pack.pack_fingerprint);
    expect(attempt.record.generated_by).toBe('designer@example.com');
    expect(readAcceptedDesignIntent(attempt.record, FINGERPRINTS).displayable).toBe(true);
  });

  it('refuses when the writer is switched off, without reading evidence', async () => {
    let read = false;
    const attempt = await baseAttempt({
      flag: { enabled: false },
      readEvidence: async () => { read = true; return REPORT_VERSIONS; },
    });
    expect(attempt.ok).toBe(false);
    expect(attempt.reason).toBe(DESIGN_INTENT_REFUSAL.FLAG_OFF);
    expect(read).toBe(false);
    expect(attempt.text).toBe(null);
  });

  it('falls back when the provider times out or throws, and writes no text', async () => {
    const attempt = await baseAttempt({
      invokeLLM: async () => { throw new Error('Request timed out.'); },
    });
    expect(attempt.ok).toBe(false);
    expect(attempt.reason).toBe(DESIGN_INTENT_REFUSAL.PROVIDER_FAILED);
    expect(attempt.text).toBe(null);
    expect(attempt.record.status).toBe(DESIGN_INTENT_STATUS.FAILED);
    expect(attempt.record.text).toBe(null);
    expect(readAcceptedDesignIntent(attempt.record, FINGERPRINTS).displayable).toBe(false);
  });

  it('falls back when the provider returns nothing at all', async () => {
    const attempt = await baseAttempt({ invokeLLM: async () => '' });
    expect(attempt.ok).toBe(false);
    expect(attempt.reason).toBe(DESIGN_INTENT_REFUSAL.PROVIDER_FAILED);
    expect(attempt.record.text).toBe(null);
  });

  it('rejects a draft the real validator refuses, and stores no text', async () => {
    // A real draft, a real validator: the section cites a claim the pack does not allow.
    const attempt = await baseAttempt({
      invokeLLM: async () => draft(ACCEPTED_TEXT, ['claim_not_in_the_pack']),
    });
    expect(attempt.ok).toBe(false);
    expect(attempt.reason).toBe(DESIGN_INTENT_REFUSAL.VALIDATION_FAILED);
    expect(attempt.record.status).toBe(DESIGN_INTENT_STATUS.REJECTED);
    expect(attempt.record.text).toBe(null);
    expect(attempt.validation_errors.length).toBeGreaterThan(0);
  });

  it('rejects a draft that is not the contract shape', async () => {
    const attempt = await baseAttempt({
      invokeLLM: async () => 'I have written the design intent for you.',
    });
    expect(attempt.ok).toBe(false);
    // ADI-LANG-02: prose that is not a structured draft is stated as unreadable,
    // distinctly from a draft that parsed and then stopped before a section.
    expect(attempt.reason).toBe(DESIGN_INTENT_REFUSAL.UNREADABLE_RESPONSE);
    expect(attempt.text).toBe(null);
  });

  it('accepts no text from a draft whose Design Intent section is empty', () => {
    expect(designIntentTextFromOutput({ sections: [{ section: DESIGN_INTENT_SECTION, text: '   ' }] })).toBe(null);
    expect(designIntentTextFromOutput({ sections: [] })).toBe(null);
    expect(designIntentTextFromOutput(null)).toBe(null);
  });
});

describe('what may be displayed', () => {
  it('shows an accepted narrative written against the evidence the report stands on', () => {
    const saved = buildDesignIntentRecord({
      status: DESIGN_INTENT_STATUS.ACCEPTED,
      text: ACCEPTED_TEXT,
      sourceFingerprints: FINGERPRINTS,
      generatedAt: '2026-01-02T00:00:00.000Z',
      generatedBy: 'designer@example.com',
    });
    const resolved = resolveDesignIntent({
      deterministic: 'The report’s own intent. It reads as it always has.',
      saved,
      currentSourceFingerprints: FINGERPRINTS,
    });
    expect(resolved.source).toBe(DESIGN_INTENT_SOURCE.ASTRA);
    expect(resolved.text).toBe(ACCEPTED_TEXT);
  });

  it('never shows a narrative written for a different design', () => {
    const saved = buildDesignIntentRecord({
      status: DESIGN_INTENT_STATUS.ACCEPTED,
      text: ACCEPTED_TEXT,
      sourceFingerprints: FINGERPRINTS,
    });
    const resolved = resolveDesignIntent({
      deterministic: 'The report’s own intent.',
      saved,
      currentSourceFingerprints: { ...FINGERPRINTS, engineeringFingerprint: 'eng-2' },
    });
    expect(resolved.source).toBe(DESIGN_INTENT_SOURCE.DETERMINISTIC);
    expect(resolved.text).toBe('The report’s own intent.');
    expect(resolved.reason).toBe('evidence_moved:engineeringFingerprint');
  });

  it('never shows a refused or failed attempt, and never a fragment', () => {
    const rejected = buildDesignIntentRecord({ status: DESIGN_INTENT_STATUS.REJECTED, text: ACCEPTED_TEXT });
    expect(rejected.text).toBe(null);
    expect(resolveDesignIntent({ deterministic: 'Own intent.', saved: rejected }).source)
      .toBe(DESIGN_INTENT_SOURCE.DETERMINISTIC);

    const partial = { status: DESIGN_INTENT_STATUS.ACCEPTED, text: 'Our recommendation is a seven-channel cinema because' };
    expect(isCompleteNarrative(partial.text)).toBe(false);
    expect(resolveDesignIntent({ deterministic: 'Own intent.', saved: partial }).source)
      .toBe(DESIGN_INTENT_SOURCE.DETERMINISTIC);
  });

  it('keeps the report readable when there is no narrative at all', () => {
    const resolved = resolveDesignIntent({ deterministic: 'The report’s own intent.' });
    expect(resolved.source).toBe(DESIGN_INTENT_SOURCE.DETERMINISTIC);
    expect(resolved.text).toBe('The report’s own intent.');
    expect(resolved.reason).toBe('no_saved_narrative');
  });
});