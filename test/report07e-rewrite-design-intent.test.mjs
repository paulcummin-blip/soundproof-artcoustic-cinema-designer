/**
 * report07e-rewrite-design-intent.test.mjs
 * ---------------------------------------
 * REPORT-07E — the deliberate "Rewrite with ADI" action, beside Edit Design Intent.
 *
 * Two things are proven here, because either alone can be defeated by an
 * innocent-looking future edit:
 *
 *   STRUCTURALLY. The rewrite flow asks the existing writer for a fresh
 *   Design Intent (`generate_only: true`) and never for reuse, writes nothing
 *   while it generates, commits only through the one existing write path, and
 *   introduces no second storage mechanism. Both actions sit together beside the
 *   Design Intent heading on screen, never in print.
 *
 *   BEHAVIOURALLY. The one writer is run twice against the same frozen evidence:
 *   with no restore candidate (exactly what a generate-only rewrite passes) it
 *   makes a genuine provider request and never reuses the stored narrative; with
 *   a matching candidate it reuses, which is the ordinary reopen path the
 *   deliberate rewrite must bypass.
 *
 * The provider and the clock are injected, so no live project and no real
 * provider call are involved.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildProposalEvidence } from '../base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
import { marqueeVersion, MARQUEE_GENERATED_AT } from './fixtures/marqueeOriginalGuardFixture.mjs';
import { buildDesignIntentWriterInput } from '../base44/shared/reportDesignIntent/buildDesignIntentWriterInput.js';
import { DESIGN_INTENT_SECTION } from '../base44/shared/reportDesignIntent/designIntentBrief.js';
import { runReportDesignIntent } from '../base44/shared/reportDesignIntent/reportDesignIntentRunner.js';
import { buildManualEditRecord } from '../src/components/report/projectReport/designIntentManualEditRecord.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const REWRITE_HOOK = read('../src/components/report/projectReport/useRewriteDesignIntent.js');
const SUMMARY = read('../src/components/report/projectReport/ProjectReportDesignSummary.jsx');
const COMMIT = read('../base44/shared/reportDesignIntent/commitReportDesignIntent.js');

/** Comments are removed before any structural read, so prose can never satisfy it. */
const codeOf = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const AT = MARQUEE_GENERATED_AT;

const FINGERPRINTS = {
  engineeringFingerprint: 'eng:original-design',
  calculationFingerprint: 'calc:original-design',
  seatPriorityFingerprint: 'seat:original-design',
};

const referencePack = () => buildProposalEvidence({ versions: [marqueeVersion()], generatedAt: AT });

/** The five claim IDs this pack mints — every one of them real, none invented. */
const CITED_CLAIM_IDS = Object.freeze([
  'claim_p4_primary_performance_01',
  'claim_p6_primary_performance_01',
  'claim_p20_primary_consistency_01',
  'claim_p4_secondary_performance_01',
  'claim_p6_secondary_performance_01',
]);

const REPLAY_TEXT = 'This cinema is arranged around a large television and a single loudspeaker system. '
  + 'The display occupies the front wall, the viewing position is set so the distance suits its scale, '
  + 'and the screen channels, the surrounds and the rear subwoofer pair work together as one system. '
  + 'The arrangement keeps dialogue, music and effects in their proper places around the listener.';

/**
 * The writer's own returned draft: all six sections, in the contract's shape.
 * The five optional observations come back EMPTY, which is a legitimate omission
 * (ADI-LANG-02): the answer is complete and the report prints nothing for them.
 */
function draftText() {
  const input = buildDesignIntentWriterInput({ pack: referencePack() });
  return JSON.stringify({
    contract_version: input.contract_version,
    pack_fingerprint: input.evidence_pack.pack_fingerprint,
    sections: [
      { section: DESIGN_INTENT_SECTION, text: REPLAY_TEXT, claim_ids: [...CITED_CLAIM_IDS] },
      ...['spatial_resolution', 'dynamic_range', 'timbre_matching', 'system_products', 'subwoofer_system']
        .map((section) => ({ section, text: '', claim_ids: [] })),
    ],
  });
}

async function attempt({ invokeLLM, restoreCandidate = null } = {}) {
  return runReportDesignIntent({
    flag: { enabled: true, model: null },
    versionIds: ['a'],
    readEvidence: async () => [marqueeVersion()],
    invokeLLM: invokeLLM || (async () => draftText()),
    sourceFingerprints: FINGERPRINTS,
    user: { email: 'admin@example.com' },
    now: AT,
    restoreCandidate,
  });
}

describe('REPORT-07E — the rewrite asks for a fresh Design Intent', () => {
  it('requests generate-only and never asks for reuse', () => {
    expect(REWRITE_HOOK).toMatch(/generateReportDesignIntent/);
    expect(REWRITE_HOOK).toMatch(/generate_only:\s*true/);
    // Reuse is the ordinary reopen path. A deliberate rewrite must bypass it,
    // so it never asks the writer to restore the stored narrative.
    expect(REWRITE_HOOK).not.toMatch(/reuse_verified/);
  });

  it('writes nothing while it generates: the commit is inside accept alone', () => {
    const code = codeOf(REWRITE_HOOK);
    expect(code).toMatch(/commitReportDesignIntent/);
    const [beforeAccept] = code.split('const accept');
    expect(beforeAccept).not.toMatch(/commitReportDesignIntent/);
    // No second storage mechanism, and no direct entity write.
    expect(code).not.toMatch(/localStorage|sessionStorage/);
    expect(code).not.toMatch(/entities\.\w+\.(create|update|delete)/);
  });

  it('commits through the one existing write path, which touches only the Design Intent field', () => {
    expect(REWRITE_HOOK).toMatch(/narrative_record:\s*record/);
    // ADI-WRITER-03B: the same field, keeping the product explanations saved beside it.
    expect(COMMIT).toMatch(/\{ \.\.\.existingPayload, design_intent:\s*carryProductCommentary\(narrativeRecord, existingPayload\.design_intent\) \}/);
    expect(COMMIT).toMatch(/ReportSnapshot\.update/);
  });

  it('sits beside Edit Design Intent in the Design Intent heading, on screen only', () => {
    expect(SUMMARY).toMatch(/<EditDesignIntentControl/);
    expect(SUMMARY).toMatch(/<RewriteDesignIntentControl/);
    const heading = SUMMARY.split('headingAction={!print ? (')[1] || '';
    expect(heading).toMatch(/<EditDesignIntentControl/);
    expect(heading).toMatch(/<RewriteDesignIntentControl/);
  });
});

describe('REPORT-07E — a deliberate rewrite bypasses the stored narrative', () => {
  it('reuses an accepted narrative only when a restore candidate is supplied', async () => {
    const first = await attempt();
    expect(first.ok).toBe(true);
    expect(first.record.status).toBe('accepted');

    // The ordinary reopen path: the same frozen evidence, the stored record
    // offered back, and no provider call at all.
    let reopenCalls = 0;
    const reopened = await attempt({
      restoreCandidate: first.record,
      invokeLLM: async () => { reopenCalls += 1; return draftText(); },
    });
    expect(reopened.ok).toBe(true);
    expect(reopened.reused).toBe(true);
    expect(reopenCalls).toBe(0);
  });

  it('always calls the writer when no restore candidate is passed — the generate-only path', async () => {
    const first = await attempt();
    let rewriteCalls = 0;
    const rewritten = await attempt({
      invokeLLM: async () => { rewriteCalls += 1; return draftText(); },
    });
    expect(rewritten.ok).toBe(true);
    expect(rewritten.reused).toBeFalsy();
    expect(rewriteCalls).toBe(1);
    // A fresh attempt builds a fresh record, not the stored one handed back.
    expect(rewritten.record).not.toBe(first.record);
    expect(rewritten.text).toBe(REPLAY_TEXT);
  });

  it('pins a designer-edited rewrite to the same evidence identity', async () => {
    const proposed = (await attempt()).record;
    const editedText = `${REPLAY_TEXT} The seating was placed to keep every row inside the screen's own viewing geometry.`;
    const edited = buildManualEditRecord(proposed, editedText, {
      editedBy: 'Paul',
      now: '2026-02-01T00:00:00.000Z',
    });
    expect(edited.status).toBe('accepted');
    expect(edited.text).toBe(editedText.trim());
    expect(edited.edit_source).toBe('manual');
    expect(edited.edited_by).toBe('Paul');
    // The evidence identity is carried across unchanged: an edited rewrite is
    // pinned to exactly the report the proposal was written from.
    expect(edited.evidence_fingerprints).toEqual(proposed.evidence_fingerprints);
    expect(edited.evidence_pack_fingerprint).toBe(proposed.evidence_pack_fingerprint);
    expect(edited.input_fingerprint).toBe(proposed.input_fingerprint);
    expect(edited.geometry_fingerprint).toBe(proposed.geometry_fingerprint);
    expect(edited.visual_fingerprint).toBe(proposed.visual_fingerprint);
    // The wording ADI wrote is kept for recovery.
    expect(edited.original_generated_text).toBe(proposed.text);
  });
});