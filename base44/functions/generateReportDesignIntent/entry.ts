import { writerIncidentFields } from '../../shared/adiWriter/writerLimitDiagnostics.js';
import { observeDocumentSpend, reportSpendIdentity, runtimeForSpend } from '../../shared/guardian/documentSpend.js';
import { writerImage } from '../../shared/privatePhotoRead.js';
import { WRITER_PROMPT_VERSION } from '../../shared/proposalWriter/writerContractSchema.js';
import { reportWriter } from '../../shared/reportDesignIntent/reportWriter.js';
import { sharedReportNarrativeAccess } from '../../shared/sharedReportNarrativeAccess.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { generateAndSaveReportDesignIntent } from '../../shared/reportDesignIntent/generateAndSaveReportDesignIntent.js';
import { buildReportDesignIntentAttempt } from '../../shared/reportDesignIntent/buildReportDesignIntentAttempt.js';
import { recordSystemIncident } from '../../shared/systemHealth/incidentRecorder.js';
import { writerUnavailabilityIsExpected } from '../../shared/reportDesignIntent/writerAvailability.js';
import { safeDiagnostic } from '../../shared/systemHealth/clientIncidentPolicy.js';

/**
 * Extract the rejected decision_summary passage from a refused writer draft,
 * so an administrator can see the exact wording the validator refused. The draft
 * is the provider's raw output (a JSON string or an already-parsed object).
 * Returns the bounded section text, or null when it cannot be read.
 */
function extractRejectedPassage(draft) {
  let parsed = draft;
  if (typeof draft === 'string') {
    const text = draft.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
    try { parsed = JSON.parse(text); } catch { return null; }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const sections = Array.isArray(parsed.sections) ? parsed.sections : [];
  const entry = sections.find((row) => row?.section === 'decision_summary') || null;
  const text = typeof entry?.text === 'string' ? entry.text : '';
  return text.length > 0 ? text : null;
}

/**
 * Build a bounded diagnostic summary for a refused report-narrative attempt,
 * preserving the rejected passage, the validator rule, the correction attempt
 * and result, and the final validation outcome. Diagnostic only: never saved as
 * accepted Design Intent or client-facing content.
 */
function buildNarrativeFailureDiagnostic(attempt) {
  const violations = Array.isArray(attempt.validation_errors) ? attempt.validation_errors : [];
  const violationList = violations.slice(0, 5)
    .map((v) => `${v.code || v.rejection || 'unknown'}${v.detail ? ':' + v.detail : ''}`)
    .join('; ');
  const correction = attempt.correction;
  const correctionLine = correction && correction.attempted
    ? `Correction attempted: yes. Succeeded: ${correction.succeeded ? 'yes' : 'no'}.`
    : 'Correction attempted: no.';
  const issue = violations.find(v => v?.detail?.startsWith('product_role_not_the_one_the_option_uses:')) || violations[0];
  const passage = issue?.sentence || issue?.clause ||
    (issue?.section && issue.section !== 'decision_summary' || issue?.code === 'extra_product'
      ? null : extractRejectedPassage(attempt.draft));
  const passageLine = passage
    ? `Rejected passage: ${safeDiagnostic(passage, 600)}`
    : 'Rejected passage: unavailable.';
  return [
    `Report narrative refused. Reason: ${attempt.reason || 'unknown'}.`,
    `Detail: ${attempt.detail || 'none'}.`,
    `Violations: ${violationList || 'none'}.`,
    correctionLine,
    passageLine,
  ].join(' ');
}

/**
 * Record a refused report-narrative attempt as a System Health incident,
 * preserving the full diagnostic evidence (rejected passage, validator rule,
 * correction attempt and result) for an administrator. Fail-open: a recording
 * failure never blocks the response to the dealer.
 */
async function recordNarrativeFailureIncident(base44, { attempt, accessContext, projectId, versionId, writer, reportEnvironment }) {
  try {
    const accountId = accessContext?.user?.account_id || accessContext?.account?.id || null;
    const isValidation = attempt.reason === 'validation_failed' || attempt.reason === 'accepted_text_missing';
    await recordSystemIncident(base44, {
      runtime_environment: reportEnvironment, component: 'report_generation',
      operation: 'generateReportDesignIntent',
      error_code: 'REPORT_NARRATIVE_FAILED',
      severity: isValidation ? 'high' : 'medium',
      account_id: accountId,
      project_id: projectId || null,
      version_id: versionId || null,
      ...writerIncidentFields(writer, buildNarrativeFailureDiagnostic(attempt)),
      error_detail: attempt.detail || attempt.reason || null,
      test_run_id: null,
      grouping_scope: [attempt.reason || 'unknown', attempt.detail || 'none'].join('::'),
    });
  } catch (err) {
    console.error(`[generateReportDesignIntent] failed to record incident: ${err?.message || err}`);
  }
}

/**
 * Generate the Project Report's Design Intent with the Astra writer — OPTIONAL.
 *
 * The Project Report is untouched by this function and does not depend on it: the
 * report generates, renders and prints with its own deterministic Design Intent
 * whatever happens here. This is one failure-isolated operation that, when it
 * succeeds, saves an accepted narrative beside the report it was written for.
 *
 * THE GENERATION IS NOT BUILT HERE. It is built by buildReportDesignIntentAttempt —
 * the pure generation core the admin-only read-only preview also calls — and saved by
 * generateAndSaveReportDesignIntent, the production save wrapper that is the only part
 * of the path allowed to write. This function adds the two things only production
 * does: the access decision, and the response.
 *
 * The provider is the premium writing authority both customer documents share. Its key
 * stays on the server and is never in the browser bundle or in any client payload.
 *
 * Nothing is written unless the draft passed validation. A refused, failed or
 * timed-out attempt returns the reason and stores nothing, so an incomplete draft
 * can never reach the page. The saved narrative is written against the exact
 * version and the exact evidence fingerprints it was written from, and it is never
 * regenerated on opening a report.
 */
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { project_id, version_id, generate_only, skip_question_ids, context_revision } = body || {};
    if (!project_id || !version_id) {
      return Response.json({ error: 'project_id and version_id are required.' }, { status: 400 });
    }

    const accessContext = await resolveAccountAccess(base44, user);
    if (accessContext?.allowed !== true || accessContext.capabilities?.soundProof !== true) {
      return Response.json({ error: 'Sound Proof access is required to write a report narrative.' }, { status: 403 });
    }

    // Temporary skip exclusions for this generation only. A skipped
    // question's previously saved answer is NOT deleted — it remains for
    // future generations. These IDs exclude it from the writer's recorded
    // intent for this run.
    const skipQuestionIds = Array.isArray(skip_question_ids)
      ? skip_question_ids.map((id) => String(id || '')).filter(Boolean)
      : [];

    const writer = reportWriter(Deno.env.get('OPENAI_API_KEY'));
    // Use one environment for usage and failure records. Report actions have no client environment selector.
    const reportEnvironment = runtimeForSpend(req);
    let spendSnapshot = null, spendProject = null;
    const observe = work => observeDocumentSpend(base44, writer, () => ({
      documentType: 'technical_report', identity: reportSpendIdentity(spendSnapshot), stage: generate_only ? 'narrative_regenerate' : 'narrative',
      projectId: project_id, versionId: version_id, accountId: spendProject?.account_id || accessContext.user?.account_id || accessContext.account?.id,
      testData:req, runtimeEnvironment: reportEnvironment,
    }), work);
    const coreInput = {
      onSpendSnapshot: (snapshot, project) => { spendSnapshot = snapshot; spendProject = project; },
      entities: await sharedReportNarrativeAccess(base44, user, body, generate_only !== true),
      reuseVerified: generate_only !== true && body.reuse_verified === true,
      expectedContextRevision: typeof context_revision === 'string' ? context_revision : null,
      authorityEntities: base44.asServiceRole.entities,
      readPrivatePhoto: (project,asset)=>writerImage(base44.asServiceRole,project,asset),
      invokeLLM: writer,
      projectId: project_id || null,
      versionId: version_id || null,
      user,
      // Writer eligibility belongs to the authenticated login; the project
      // remains owned by the originating dealer for evidence and storage.
      writerAccountId: accessContext.user?.account_id || accessContext.account?.id || null,
      isMasterAdmin: accessContext.isMasterAdmin === true,
      now: new Date().toISOString(),
      ...(skipQuestionIds.length > 0 ? { skipQuestionIds } : {}),
    };

    // ── GENERATE ONLY: produce a NEW narrative using the report's existing frozen
    // evidence, WITHOUT saving it. This is the deliberate Regenerate Design Intent
    // review path: the designer compares the new wording against the existing one
    // and commits it separately. Nothing is written in this mode — the existing
    // snapshot is untouched until the designer chooses to use the new version.
    if (generate_only === true) {
      const outcome = await observe(() => buildReportDesignIntentAttempt(coreInput));
      if (!outcome.ok) {
        return Response.json({ error: outcome.block.error, reason: outcome.block.reason }, { status: outcome.block.status });
      }
      const { snapshot, attempt } = outcome;
      if (!attempt.ok) {
        const expectedUnavailable = writerUnavailabilityIsExpected({
          attempt, flag: outcome.flag, writerAccountId: coreInput.writerAccountId, isMasterAdmin: coreInput.isMasterAdmin,
        });
        console.log(
          `[generateReportDesignIntent] generate-only refused reason=${attempt.reason} project=${project_id} version=${version_id} `
          + `by=${user.email || user.id} detail=${attempt.detail || 'none'} provenance=${JSON.stringify(attempt.writing_provenance || null)}`,
        );
        const diagnostics = accessContext.isMasterAdmin === true
          ? {
            reason: attempt.reason,
            detail: attempt.detail || null,
            project_id,
            version_id,
            attempted_at: new Date().toISOString(),
            validation: attempt.validation || null,
            draft: attempt.draft ?? null,
            provider: attempt.provider_identity || null,
            source_fingerprints: snapshot.source_fingerprints || null,
            input_fingerprint: outcome.generation?.input_fingerprint ?? null,
            visual_context: attempt.visual_context || null,
          }
          : null;
        // ── Preserve the full diagnostic evidence (rejected passage, validator
        // rule, correction attempt and result) in System Health for an
        // administrator. Fail-open: a recording failure never blocks the response.
        // The writer intentionally unavailable to this login is an expected state,
        // not a failure: nothing was attempted, so no incident is raised.
        if (!expectedUnavailable) {
          await recordNarrativeFailureIncident(base44, { attempt, accessContext, projectId: project_id, versionId: version_id, writer: coreInput.invokeLLM, reportEnvironment });
        }
        return Response.json({
          ok: false,
          reason: attempt.reason,
          detail: attempt.detail,
          validation_errors: diagnostics ? (attempt.validation_errors || []) : [],
          diagnostics,
          fallback: 'deterministic',
        });
      }
      console.log(
        `[generateReportDesignIntent] generate-only accepted project=${project_id} version=${version_id} `
        + `provider=${attempt.provider || 'none'} model=${attempt.model || 'none'} prompt=${attempt.prompt_version} `
        + `by=${user.email || user.id}`,
      );
      return Response.json({
        ok: true,
        generate_only: true,
        saved: false,
        reason: null,
        status: attempt.record.status,
        text: attempt.text,
        // The full narrative record the designer reviewed and will pass back to
        // commitReportDesignIntent. Carries the writer's own status, text, evidence
        // fingerprints and provider metadata — never regenerated by the commit.
        record: attempt.record,
        snapshot_id: snapshot.id,
        geometry_fingerprint: attempt.geometry_fingerprint ?? null,
        visual_fingerprint: attempt.visual_fingerprint ?? null,
        visual_context: attempt.visual_context ?? null,
        validation_errors: attempt.validation_errors || [],
      });
    }

    const outcome = await observe(() => generateAndSaveReportDesignIntent(coreInput));

    // A project, a version or a report that cannot be used is stated plainly and
    // nothing is written.
    if (!outcome.ok) {
      return Response.json({ error: outcome.block.error, reason: outcome.block.reason }, { status: outcome.block.status });
    }

    const { snapshot, attempt } = outcome;

    // ── Nothing was saved: the refused attempt's diagnostic, for a MASTER ADMIN alone ──
    // A refusal is never silent: the reason, the exact validation response and the draft
    // it refused travel back with the attempt, so the next refusal is diagnosable from
    // the response itself instead of being reconstructed from a console line. An
    // ordinary dealer is given the reason and the safe fallback, and no violation, claim
    // ID, sentence or draft reaches them. Nothing is stored: this is the response to the
    // attempt, not a record.
    if (!attempt.ok) {
      console.log(
        `[generateReportDesignIntent] prompt=${WRITER_PROMPT_VERSION} refused reason=${attempt.reason} project=${project_id} version=${version_id} `
        + `by=${user.email || user.id} detail=${attempt.detail || 'none'} provenance=${JSON.stringify(attempt.writing_provenance || null)}`,
      );

      const diagnostics = accessContext.isMasterAdmin === true
        ? {
          reason: attempt.reason,
          detail: attempt.detail || null,
          project_id,
          version_id,
          attempted_at: new Date().toISOString(),
          validation: attempt.validation || null,
          draft: attempt.draft ?? null,
          provider: attempt.provider_identity || null,
          source_fingerprints: snapshot.source_fingerprints || null,
          input_fingerprint: outcome.generation?.input_fingerprint ?? null,
          // Which pictures the refused attempt was shown, when it was shown any:
          // identity only, and never a storage address.
          visual_context: attempt.visual_context || null,
        }
        : null;

      // ── Preserve the full diagnostic evidence (rejected passage, validator
      // rule, correction attempt and result) in System Health for an
      // administrator. Fail-open: a recording failure never blocks the response.
      // The writer intentionally unavailable to this login is an expected state,
      // not a failure: nothing was attempted, so no incident is raised. A refusal
      // for any other reason, or a login whose authorisation could not be
      // established, is still recorded.
      if (!writerUnavailabilityIsExpected({
        attempt, flag: outcome.flag, writerAccountId: coreInput.writerAccountId, isMasterAdmin: coreInput.isMasterAdmin,
      })) {
        await recordNarrativeFailureIncident(base44, { attempt, accessContext, projectId: project_id, versionId: version_id, writer: coreInput.invokeLLM, reportEnvironment });
      }

      return Response.json({
        ok: false,
        reason: attempt.reason,
        detail: attempt.detail,
        // The complete violation list belongs to the diagnostic response and is
        // returned to a master admin alone.
        validation_errors: diagnostics ? (attempt.validation_errors || []) : [],
        diagnostics,
        // The report keeps its own deterministic Design Intent: nothing was
        // written, and nothing incomplete is ever displayed.
        fallback: 'deterministic',
      });
    }

    console.log(
      `[generateReportDesignIntent] accepted project=${project_id} version=${version_id} `
      + `provider=${attempt.provider || 'none'} model=${attempt.model || 'none'} prompt=${attempt.prompt_version} `
      + `contract=${attempt.contract_version} pack=${attempt.evidence_pack_fingerprint} `
      + `geometry=${attempt.geometry_fingerprint || 'none'} images=${attempt.visual_fingerprint || 'none'} `
      + `by=${user.email || user.id}`,
    );

    return Response.json({
      ok: true,
      reason: null,
      status: attempt.record.status,
      text: attempt.text,
      metadata: attempt.record,
      reused: attempt.reused === true,
      snapshot_id: outcome.snapshot_id,
      // The geometry the narrative was written from, where one was confirmed against
      // this saved report. Null states honestly that no geometry was used.
      geometry_fingerprint: attempt.geometry_fingerprint ?? null,
      // The image selection the narrative was written from, where it was shown one.
      // Null states honestly that this attempt read no pictures, and the record saved
      // beside the report carries the identity of the selection: each image's own id,
      // the revision of its file, its role and the designer's caption. Never a
      // storage address.
      visual_fingerprint: attempt.visual_fingerprint ?? null,
      visual_context: attempt.visual_context ?? null,
      validation_errors: attempt.validation_errors || [],
    });
  } catch (error) {
    return Response.json({ error: error?.message || 'The report narrative could not be generated.' }, { status: error.status || 500 });
  }
}