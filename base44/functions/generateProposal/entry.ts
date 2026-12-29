import { observeDocumentSpend } from '../../shared/guardian/documentSpend.js';
import { draftReviewMessage } from '../../shared/proposalWriter/draftReviewMessage.js';
import { WRITER_PROMPT_VERSION } from '../../shared/proposalWriter/writerContractSchema.js';
import { writingBrief, unsafeLine } from '../../shared/clientBrief.js';
import { sharedProposalGenerationAccess } from '../../shared/sharedProposalDocuments.js';
import { contextRevision } from '../../shared/designContext/designContextPersistence.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.49';
import { readProposalReportEvidence } from '../../shared/proposalReportEvidenceReader.js';
import { prepareProposalEvidence, prepareProposalInterpretation } from '../../shared/proposalDraftPipeline.js';
import { resolveSections } from '../../shared/proposalGenerationPrompts.js';
// ── THE APPROVED WRITER IS THE GENERATION AUTHORITY ──
// The copy is written by the approved proposal writer (its own prompt, its own
// contract, its own validator) from the frozen evidence pack built from the
// canonical Technical Report evidence below. The proposal it writes becomes the
// proposal record's own sections, so the editor and the PDF read the copy the
// validator passed rather than a second, separately written draft.
import { generationEntityPayload } from '../../shared/proposalGeneration/proposalGenerationEntity.js';
import { draftAttemptRecord } from '../../shared/proposalGeneration/proposalGenerationRecord.js';
import { runProposalCopyGeneration } from '../../shared/proposalGeneration/proposalGenerationRunner.js';
import { mergeHighlightRows, selectHighlightRows } from '../../shared/engineeringSnapshotEvidence.js';
import { composeWriterSectionBodies } from '../../shared/proposalWriter/writerSectionMapping.js';
// ── THE CLIENT NARRATIVE REGISTER'S DETERMINISTIC HALF ──
// The writer's contract refuses the phrasing that makes a proposal read like a
// machine; these two rules make the published copy agree by removing it, so a
// channel count used as a selling point, a layer the design does not have, a
// mechanism explained, a boundary distance quoted in the main narrative or the
// seating explained in acoustic terms can never reach a client even when the model
// writes it. Wording only: no figure, level, product or claim is touched.
import { prepareGeneratedBody } from '../../shared/proposalEdit/generatedBody.js';
import { normaliseNarrativeSteer } from '../../shared/proposalWriter/writerNarrativeSteerRules.js';
import { readProjectOptionGuidance } from '../../shared/proposalWriter/readProjectOptionGuidance.js';
import { premiumWriter } from '../../shared/adiWriter/premiumWriter.js';
import { HIGHLIGHTS_SECTION_TYPE, PRESENTED_OPTIONS_SECTION_TYPE, resolveSectionTitle } from '../../shared/systemDesignSummarySections.js';
import { comparisonSectionMetadata, verifyComparisonPersisted } from '../../shared/comparisonPersistence.js';
import { formatInterpretationForLog } from '../../shared/adiProjectInterpretation.js';
import { normaliseClarificationAnswers } from '../../shared/proposalClarification/clarificationAnswers.js';
import { freezeInstallerComments } from '../../shared/installerDirection.js';
import { recordedIntentFromContext } from '../../shared/designContext/designContextModel.js';
import { loadCacheRecord, findPublication } from '../../shared/publishedEngineeringAuthority.js';
// The proposal-specific reuse verdict, shared with the report-evidence reader:
// wording-only publication moves are safe, but a changed client-facing Display
// authority requires refreshed Technical Report evidence before generation.
import { proposalEvidenceMoveIsSafe } from '../../shared/designIdentityComparison.js';
import { selectCanonicalReportSnapshotsByKey } from '../../shared/reportSnapshotCanonical.js';
import { recordProposalGenerationIncident } from '../../shared/systemHealth/incidentRecorder.js';
import { buildDealerFailureMessage, isRecoveryAvailable, FAILURE_TYPE } from '../../shared/systemHealth/incidentMessages.js';
import { startOperation, reportOperationProgress, completeOperation, failOperation, OPERATION_TYPE } from '../../shared/systemHealth/operationMonitor.js';

// ── ONE proposal readiness authority ──
// The gate below is decided by the SAME per-version rule the Step 5 table shows
// (src/components/proposal/sourceAuthority/proposalReadinessAuthority.js mirrors
// this module and a test asserts the two agree word for word). It states, per
// selected version, whether that version's canonical PROJECT REPORT is current
// and proposal-ready, and it names the version by the name the designer saved —
// never as "Level 1 version · V2". No other report is a proposal prerequisite:
// readiness is read from the Technical Report alone.
import {
  resolveCalculationAuthority,
  resolveProposalReadinessGate,
  resolveVersionReadiness,
} from '../../shared/proposalReadinessAuthority.js';

// The generic blocking rule — the wording the client authority uses when a
// block cannot be attributed to a named version and source.
// (src/components/proposal/sourceAuthority/proposalSourceAuthority.js). The
// frontend cannot import from base44/ and vice versa, so the sentence lives in
// both places and a test asserts they match.
const PROPOSAL_SOURCE_REQUIRED_MESSAGE =
  'Create the Technical Report for every selected version before creating a proposal. This ensures the proposal uses the current project data and RP22 results.';

// Section definitions and prompts are shared with the write-free preview pipeline.

export default async function(req) {
  let base44 = null;
  let proposal = null;
  let sharedAccess = null;
  let sectionRecords = [];
  let incidentContext = null;
  let proposalWriter = null;
  let reviewMessage = null;
  let protectNarrative = false;
  let requestProjectId = null;
  let requestAccountId = null;
  let requestId = null;
  let requestVersionId = null;
  let runtimeEnvironment = 'production';

  try {
    base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    protectNarrative = Boolean(body.design_rationale || body.proposal_brief || body.client_brief || body.clarification_answers || body.narrative_steer);
    const { request_id, project_id, version_id, account_id, narrative_goal, proposal_type, selected_version_ids, parent_proposal_id, clarification_answers, narrative_steer } = body;
    const rationale = typeof body.design_rationale === 'string' ? body.design_rationale.trim() : '';
    if (rationale.length > 1500 || unsafeLine(rationale)) {
      return Response.json({ error: 'Review the design notes before generating.' }, { status: 400 });
    }
    requestId = request_id || null;
    requestVersionId = selected_version_ids?.[0] || version_id || null;
    runtimeEnvironment = body.runtime_environment === 'preview'
      || /preview|sandbox|localhost/.test(req.headers.get('origin') || '') ? 'preview' : 'production';
    // The designer's narrative steer: the subjects they want weighed and the
    // subjects kept out of the client-facing narrative. Soft preferences only:
    // they change no evidence, no result and no table, and they are never turned
    // into required sections.
    const narrativeSteerRecord = normaliseNarrativeSteer(
      narrative_steer && typeof narrative_steer === 'object'
        ? {
          ...narrative_steer,
          // A steer that names only keys is still a steer: its exclusions must
          // reach the narrative suppression below.
          excluded_topics: [
            ...(Array.isArray(narrative_steer.excluded_topics) ? narrative_steer.excluded_topics : []),
            ...(Array.isArray(narrative_steer.excluded_topic_keys) ? narrative_steer.excluded_topic_keys : []),
          ],
        }
        : null,
    );
    const excludedNarrativeTopics = narrativeSteerRecord.excluded_topics;
    let engineering_snapshot = null;

    if (!request_id) return Response.json({ error: 'request_id required' }, { status: 400 });
    if (!project_id) return Response.json({ error: 'project_id required' }, { status: 400 });

    if (body.shared === true || body.editing_session) {
      if (Array.isArray(selected_version_ids) && (selected_version_ids.length !== 1
        || (version_id && version_id !== selected_version_ids[0]))) {
        return Response.json({ error: 'Exactly one shared version is required.' }, { status: 400 });
      }
      sharedAccess = await sharedProposalGenerationAccess(base44, user, { ...body, version_id: requestVersionId });
    }
    const entities = sharedAccess?.entities || base44.entities;
    const existing = await entities.Proposal.filter({ creation_request_id: request_id, project_id });
    if (existing?.[0]) {
      const existingSections = await entities.ProposalSection.filter({ proposal_id: existing[0].id });
      const expectedSectionCount = resolveSections(existing[0].proposal_type || 'single').length;
      if (existing[0].status === 'generated' && existingSections.length === expectedSectionCount) {
        return Response.json({
          proposal_id: existing[0].id,
          proposal: existing[0],
          section_count: existingSections.length,
          status: 'generated',
          idempotent_replay: true,
        });
      }
      return Response.json({
        error: 'This proposal request is already in progress or requires recovery.',
        proposal_id: existing[0].id,
      }, { status: 409 });
    }

    // ── Load project data ──
    const projects = await entities.Project.filter({ id: project_id });
    const project = projects?.[0];
    if (!project) return Response.json({ error: 'Project not found' }, { status: 404 });

    // ── The account this proposal belongs to ──
    // The draft is written from the frozen evidence pack alone, so no brand
    // asset and no live project field is loaded for the writer. The account is
    // still resolved and checked, because it is what the proposal, its sections
    // and its generation record are scoped to.
    const effectiveAccountId = project.account_id;
    requestProjectId = project_id;
    requestAccountId = effectiveAccountId;
    if (!effectiveAccountId) {
      return Response.json({ error: 'Project account is missing.' }, { status: 409 });
    }
    if (account_id && account_id !== effectiveAccountId) {
      return Response.json({ error: 'Project account does not match the active account.' }, { status: 403 });
    }

    // Freeze the approved project revision for this new narrative only.
    let client_brief;
    try { client_brief = writingBrief(project,body); }
    catch { return Response.json({error:'The Client Brief changed or needs review. Reopen it before generating.'},{status:409}); }
    protectNarrative ||= Boolean(client_brief);
    // ── Start operation monitoring (fail-open) ──
    await startOperation(base44, {
      operation_id: request_id,
      operation_type: OPERATION_TYPE.PROPOSAL_GENERATION,
      runtime_environment: runtimeEnvironment,
      account_id: effectiveAccountId,
      project_id: requestProjectId,
      version_id: requestVersionId,
      initial_stage: 'preparing_evidence',
      initiated_by: user.id,
    });

    // ── Resolve version IDs ──
    // New proposals pass selected_version_ids[] and proposal_type.
    // Legacy calls pass a single version_id — treat as a single proposal.
    const resolvedType = proposal_type || 'single';
    const resolvedVersionIds = Array.isArray(selected_version_ids) && selected_version_ids.length > 0
      ? selected_version_ids
      : version_id
        ? [version_id]
        : [];
    if (!['single', 'comparison', 'system_summary'].includes(resolvedType)) {
      return Response.json({ error: 'Unsupported proposal_type.' }, { status: 400 });
    }
    const expectedVersionCountValid = resolvedType === 'comparison'
      ? resolvedVersionIds.length >= 2 && new Set(resolvedVersionIds).size === resolvedVersionIds.length
      : resolvedVersionIds.length === 1;
    if (!expectedVersionCountValid) {
      return Response.json({
        error: resolvedType === 'comparison'
          ? 'Comparison reports require at least two versions.'
          : 'This report type requires exactly one version.',
      }, { status: 400 });
    }

    const projectVersions = await entities.ProjectVersion.filter({ project_id });
    const projectVersionIds = new Set((projectVersions || []).map((item) => item.id));
    const invalidVersionIds = resolvedVersionIds.filter((id) => !projectVersionIds.has(id));
    if (invalidVersionIds.length > 0) {
      return Response.json({ error: 'One or more selected versions do not belong to this project.' }, { status: 400 });
    }

    // For backward compatibility, version_id = first selected version.
    const legacyVersionId = resolvedVersionIds[0] || null;

    // ── Revision link ──
    // Regenerating a saved proposal creates a NEW proposal linked to the one it
    // revises. The original is never modified: not its sections, not its status,
    // and not its current-version flag, so a proposal that has already been sent
    // stays exactly as it was and stays visible.
    let parentProposal = null;
    let revisionNumber = 1;
    const parentProposalId = typeof parent_proposal_id === 'string' ? parent_proposal_id.trim() : '';
    if (parentProposalId) {
      const parents = await entities.Proposal.filter({ id: parentProposalId });
      parentProposal = parents?.[0] || null;
      if (!parentProposal) {
        return Response.json({
          error: 'The proposal this regeneration was started from no longer exists.',
        }, { status: 404 });
      }
      if (String(parentProposal.project_id) !== String(project_id)) {
        return Response.json({
          error: 'The proposal this regeneration was started from belongs to another project.',
        }, { status: 400 });
      }
      const parentVersion = Number(parentProposal.version);
      revisionNumber = (Number.isFinite(parentVersion) && parentVersion > 0 ? parentVersion : 1) + 1;
    }

    // ── STAGE 1: ADI project interpretation ──
    // Before any client-facing text is written, ADI reads the selected version
    // data and states the design story: what this room is, what the design is
    // trying to achieve, where it is strongest, what limits it, and which
    // results are reliable enough to be used as evidence.
    //
    // STAGE 2 (the section writer below) then uses the results only as evidence
    // inside that story. Engineering data -> design interpretation -> narrative.
    //
    // The interpretation is saved with the report and logged, so the story a
    // report was written from can be audited later.
    // Never copy evidence, writer or provider error text to telemetry.
    protectNarrative = true;
    let suppliedSnapshots;
    try {
      suppliedSnapshots = await readProposalReportEvidence(entities, project_id,
        resolvedVersionIds.map((id) => projectVersions.find((version) => version.id === id)),
        // The version's publication history is read through the service role, the
        // same door the version's own published-engineering read uses.
        { authorityEntities: base44.asServiceRole.entities });
    } catch (error) {
      await failOperation(base44, {
        operation_id: request_id,
        error_code: 'EVIDENCE_READ_FAILED',
        diagnostic_summary: 'Evidence read failed.',
      });
      return Response.json({ error: error.message }, { status: 409 });
    }
    engineering_snapshot = suppliedSnapshots[0].snapshot;
    // ── Evidence traceability ──
    // The exact evidence each version's facts were read from: the version's
    // Technical Report evidence, the version, when the evidence was generated
    // and its content fingerprint. A proposal that later disagrees with a report
    // can therefore be traced back to the evidence it actually read.
    const reportEvidenceCitations = suppliedSnapshots.map((entry) => ({
      version_id: entry.version_id,
      ...(entry.evidence?.citation || {}),
    }));
    const versionLabelById = new Map(
      resolvedVersionIds.map((id, index) => {
        const record = (projectVersions || []).find((version) => version.id === id);
        return [id, `Version ${record?.version_number ?? index + 1} - ${record?.version_name || 'Untitled'}`];
      }),
    );

    // ── The per-version frozen evidence contract ──
    // A comparison report receives the frozen engineering evidence for EVERY
    // selected version, so neither the calculated comparison table nor the
    // narrative can ever fall back to a single version's results.
    const { versionEvidence, comparisonTable } = prepareProposalEvidence(suppliedSnapshots, projectVersions || [], resolvedType);

    // A comparison is only generated from calculated evidence for every
    // version: a missing version would force an invented comparison value.
    if (resolvedType === 'comparison') {
      const missingEvidence = resolvedVersionIds.filter((id) => {
        const evidence = versionEvidence.find((version) => String(version.version_id) === String(id));
        return !evidence || evidence.available !== true;
      });
      if (missingEvidence.length > 0) {
        await failOperation(base44, {
          operation_id: request_id,
          error_code: 'COMPARISON_EVIDENCE_MISSING',
          diagnostic_summary: `Comparison evidence missing for versions: ${missingEvidence.join(', ')}`,
        });
        return Response.json({
          error: 'Comparison evidence could not be built for both selected versions. Create a current Technical Report for each version, then try again.',
          missing_version_ids: missingEvidence,
        }, { status: 409 });
      }

      // A comparison without a table is not a comparison. The Key Performance
      // Highlights section is a calculated table, never a prose page under a
      // table's heading, so a table that cannot be built fails visibly here with
      // the reason instead of producing an empty section.
      if (comparisonTable.rows.length === 0) {
        await failOperation(base44, {
          operation_id: request_id,
          error_code: 'COMPARISON_TABLE_EMPTY',
          diagnostic_summary: 'Comparison table could not be built: no rows.',
        });
        return Response.json({
          error: 'Comparison evidence could not be built for both selected versions. Create a current Technical Report for each version, then try again.',
          comparison_versions: comparisonTable.versions,
        }, { status: 409 });
      }
    }

    // ── SOURCE AUTHORITY: no current Technical Report, no proposal ──
    // A proposal is downstream of the version's Technical Report, which is rendered
    // from the version's published engineering result. Every selected version is
    // judged on its own canonical Technical Report by the one shared readiness
    // authority — the same verdict, for the same version, in the same words as
    // the Step 5 table. The engineering source is the PUBLISHED result alone: a
    // browser-session handoff is not visible here and so is never accepted as
    // readiness.
    // The CANONICAL saved report per version and report type — the same rule the
    // report pages and the Step 5 readiness table apply. Complete evidence comes
    // first, then the row frozen against the version's CURRENT published
    // authority, and only then the newest: a stale or incomplete duplicate never
    // displaces the valid Current report, so the gate judges the report the
    // designer actually generated.
    const savedReportPage = await entities.ReportSnapshot.filter(
      { project_id, version_id: { $in: resolvedVersionIds }, report_type: 'project' },
      { sort: '-generated_at', limit: 50 });
    const savedReportRows = Array.isArray(savedReportPage) ? savedReportPage : savedReportPage.items;
    const savedReportByKey = selectCanonicalReportSnapshotsByKey(
      Array.isArray(savedReportRows) ? savedReportRows : [],
      {
        currentFingerprintByVersion: new Map(
          (projectVersions || []).map((version) => [version.id, version.published_fingerprint || null]),
        ),
      },
    );

    const versionPublicationById = new Map();
    const cacheRecordByVersionId = new Map();
    for (const versionId of resolvedVersionIds) {
      const versionRecord = (projectVersions || []).find((version) => version.id === versionId);
      const pointer = String(versionRecord?.published_fingerprint || '').trim();
      // The cache row is read for EVERY selected version, not only for one that
      // has a publication pointer: it holds the version's completed calculation
      // authority, the calculated engineering result its Technical Report renders.
      // Read through the service role, exactly as the version's own
      // published-engineering read reads it: the verdict below is then taken from
      // the same two publications the readiness card compares.
      const cacheRecord = await loadCacheRecord(base44.asServiceRole, project_id, versionId);
      if (cacheRecord) cacheRecordByVersionId.set(versionId, cacheRecord);
      const publication = pointer && cacheRecord ? findPublication(cacheRecord, pointer) : null;
      if (publication) versionPublicationById.set(versionId, publication);
    }

    const readinessRows = resolvedVersionIds.map((versionId) => {
      const versionRecord = (projectVersions || []).find((version) => version.id === versionId) || null;
      const publication = versionPublicationById.get(versionId) || null;
      // THE canonical saved Technical Report — the only report source a proposal
      // is gated on. No other saved report is consulted.
      const savedProjectReport = savedReportByKey.get(`${versionId}::project`) || null;
      // The version's calculated engineering result: the publication when it has
      // one, otherwise the completed calculation authority of the SAME design its
      // Technical Report was generated from — the rule the client applies too.
      const calculationAuthority = resolveCalculationAuthority({
        cacheRecord: cacheRecordByVersionId.get(versionId) || null,
        savedProjectReport,
      });
      // The SAME presentation-only verdict the report-evidence reader applies,
      // from the two publications' own frozen physical facts: one rule, asked
      // once, so this gate's rows and the reader that supplies the evidence can
      // never state two verdicts about one saved report. A bass or seating change
      // is never excused, and an absent comparison leaves the strict verdict.
      const presentationOnlyMove = proposalEvidenceMoveIsSafe(
        cacheRecordByVersionId.get(versionId) || null,
        {
          frozenFingerprint: savedProjectReport?.source_fingerprints?.engineeringFingerprint || null,
          currentFingerprint: publication?.engineering_fingerprint || null,
        },
      );
      return resolveVersionReadiness({
        version: versionRecord,
        savedProjectReport,
        presentationOnlyMove,
        currentFingerprints: {
          engineeringFingerprint: publication?.engineering_fingerprint || null,
          // When the version has no publication to speak for it, the completed
          // calculation authority supplies its bass fingerprint, so a saved report
          // is judged against the design the version actually holds. A version WITH
          // a publication keeps the publication's own values, exactly as before.
          calculationFingerprint: publication?.provenance?.bass_fingerprint
            || (publication ? null : calculationAuthority?.fingerprint)
            || null,
          seatPriorityFingerprint: publication?.engineering_summary?.seatPriorityFingerprint || null,
        },
      });
    });

    const readinessGate = resolveProposalReadinessGate({ rows: readinessRows, minVersions: 1 });
    // Saved-report reader above is the gate. A lagging publication pointer
    // must not override the report's captured source.
    if (!suppliedSnapshots.length) {
      // Name every blocked version and what it is ACTUALLY missing, from the same
      // authority the client's readiness table reads, so the panel and the gate
      // can never contradict one another.
      await failOperation(base44, {
        operation_id: request_id,
        error_code: 'READINESS_GATE_FAILED',
        diagnostic_summary: `Readiness gate blocked: ${readinessGate.message || PROPOSAL_SOURCE_REQUIRED_MESSAGE}`.slice(0, 200),
      });
      return Response.json({
        error: readinessGate.message || PROPOSAL_SOURCE_REQUIRED_MESSAGE,
        source_blockers: readinessGate.rows
          .filter((row) => !row.ready)
          .flatMap((row) => row.blockers.map((blocker) => ({
            version_id: row.versionId,
            version_name: row.versionName,
            source: blocker.source,
            state: blocker.state,
            label: blocker.label,
          }))),
      }, { status: 409 });
    }

    // The report identity carried into the prompt: the current publication for
    // the primary version. Proves every project fact came from a report.
    const primaryPublication = versionPublicationById.get(legacyVersionId) || null;
    const sourceIdentity = {
      project_id,
      version_id: legacyVersionId,
      version_label: versionLabelById.get(legacyVersionId) || null,
      engineering_fingerprint: primaryPublication?.engineering_fingerprint || null,
      published_at: primaryPublication?.published_at || null,
    };
    // ── The designer's saved design context for each version ──
    // The designer's confirmed explanations of design decisions the engineering
    // evidence does not establish. Read per version and passed to the
    // interpretation as recorded intent, so the writer can explain WHY a decision
    // was made without inventing a motivation.
    const recordedIntentByVersion = new Map();
    for (const versionId of resolvedVersionIds) {
      try {
        const contextPage = await entities.DesignContext.filter(
          { project_id, version_id: versionId },
          { limit: 1 },
        );
        const contextRows = Array.isArray(contextPage) ? contextPage : contextPage?.items || [];
        if (sharedAccess && contextRows.length > 1) throw new Error('The saved Design Context is ambiguous.');
        const contextRecord = contextRows[0] || null;
        sharedAccess?.confirmContextRevision(contextRevision(contextRecord));
        const contextItems = Array.isArray(contextRecord?.context_items) ? contextRecord.context_items : [];
        // The version's optional Design Note travels as additional recorded intent, the
        // same way the Technical Report carries it. It is context for the writer, never
        // a source of figures, levels, products or performance claims.
        const designNote = typeof contextRecord?.project_context === 'string' ? contextRecord.project_context.trim() : '';
        const recordedIntent = [
          ...recordedIntentFromContext(contextItems),
          ...(designNote ? [`project_context: ${designNote}`] : []),
        ];
        if (recordedIntent.length > 0) recordedIntentByVersion.set(versionId, recordedIntent);
      } catch (error) {
        if (sharedAccess) throw error;
        // A context that cannot be read is simply no recorded intent: the
        // writer describes the arrangement without inventing a motivation.
      }
    }

    // ── BRIEF-03: the installer's professional direction, frozen for THIS proposal ──
    // The Installer's Comments are read from the project this request was authorised
    // against, once, and kept verbatim with their provenance in the proposal's own
    // metadata. Every later surface (writer, rewrite, regeneration, coverage) reads that
    // frozen record and never the live Project, so a later edit to the comments cannot
    // change this proposal.
    const installerFrozen = freezeInstallerComments({
      text: project.installer_comments,
      projectId: project_id,
      versions: resolvedVersionIds.map((id) => ({
        version_id: id,
        version_number: (projectVersions || []).find((version) => version.id === id)?.version_number ?? null,
      })),
      capturedAt: new Date().toISOString(),
      capturedBy: user.full_name || user.email || null,
    });

    const { primaryInterpretation, comparisonReading } = prepareProposalInterpretation({
      suppliedSnapshots, project, client_brief, resolvedType, resolvedVersionIds, versionLabelById,
      recordedIntentByVersion, installerFrozen,
    });
    console.log(`[generateProposal] prompt=${WRITER_PROMPT_VERSION} ADI stage 1 interpretation | ${formatInterpretationForLog(primaryInterpretation)}`);

    // ── The designer's clarifications ──
    // The answers to ADI's questions are project-specific context: the designer's own
    // explanation of a decision the frozen evidence records no reason for. They are
    // kept separately from the Client Brief — the brief is never written into — and a
    // passed question is stored as passed, never as an answer. Nothing is inferred,
    // nothing is shared, and no reusable design knowledge is created here.
    const clarificationRecords = normaliseClarificationAnswers(clarification_answers, {
      projectId: project_id,
      versionIds: resolvedVersionIds,
      user,
      now: new Date().toISOString(),
    });

    // The exact section layout is known before admission. Shared proposals
    // write finished sections once, never two rounds of placeholder saves.
    const sectionDefs = resolveSections(resolvedType);
    const sectionTemplate = sectionDefs.map((s, i) => ({
      account_id: effectiveAccountId, section_type:s.type, section_key:s.key,
      title:resolveSectionTitle(s.type,s.title,resolvedType), body:'',
      ...(resolvedType === 'comparison' && s.type === HIGHLIGHTS_SECTION_TYPE
        ? { metadata: comparisonSectionMetadata(comparisonTable) } : {}),
      dealer_notes:'', order_index:i, is_enabled:true, locked:false,
    }));
    sharedAccess?.expectSections(sectionTemplate);
    // ── Create Proposal record ──
    proposal = await entities.Proposal.create({
      project_id,
      account_id: effectiveAccountId,
      creation_request_id: request_id,
      proposal_type: resolvedType,
      selected_version_ids: resolvedVersionIds,
      version_id: legacyVersionId,
      title: project.name || 'Untitled Proposal',
      status: 'generating',
      narrative_goal: narrative_goal || 'luxury_cinema',
      client_brief: client_brief || '',
      // A regeneration is a linked revision, never an overwrite: this record
      // points at the proposal it revises, and the original is left untouched.
      ...(parentProposal ? {
        parent_proposal_id: parentProposal.id,
        version: revisionNumber,
        version_label: `Revision ${revisionNumber}`,
      } : {}),
      // The frozen Engineering Snapshot assembled by the frontend. The snapshot
      // is frozen at generation time, so later Room Designer edits do NOT
      // silently change an existing proposal.
      engineering_snapshot: engineering_snapshot || null,
      // The Stage 1 ADI project interpretation is saved with the report, so the
      // design story a report was written from can be audited later.
      metadata: {
        // This proposal was created under the Steering Brief workflow, so the
        // editorial coverage gate applies to it: it may not be issued or sent to
        // the client until its copy meaningfully addresses the designer's brief.
        // Existing proposals predate this flag and are never blocked by it.
        brief_coverage_required: Boolean(client_brief),
        ...(rationale ? { design_rationale: rationale } : {}),
        project_brief_revision: body.brief_revision ?? null,
        without_brief: body.without_brief === true,
        ...(body.proposal_brief && !body.without_brief ? { proposal_brief_added: true } : {}),
        project_interpretation: primaryInterpretation,
        // The Installer's Comments this proposal was written from, frozen verbatim with
        // their provenance. A separate, identifiable source: never merged into the Client
        // Brief, the Design Notes or the clarification answers.
        ...(installerFrozen ? { installer_comments: installerFrozen } : {}),
        // The designer's narrative steer, kept with the proposal it shaped: the
        // subjects to weigh and the subjects kept out of the client-facing
        // narrative. Stored so a regeneration is written under the same steer.
        narrative_steer: narrativeSteerRecord,
        // The report identity every project fact in this proposal came from: the
        // primary version and its published engineering fingerprint. Kept with
        // the proposal, so the report a draft was written from stays auditable.
        source_identity: sourceIdentity,
        // The designer's own answers to ADI's clarification questions, kept with the
        // proposal they were given for. Each record carries the question it answers,
        // where it came from, and the project and version identity it belongs to; a
        // passed question carries no answer. These answers stay inside this project
        // and are never shared as reusable design knowledge.
        ...(clarificationRecords.length > 0 ? { clarification_answers: clarificationRecords } : {}),
        // The evidence this proposal was generated from, per version.
        report_evidence: reportEvidenceCitations,
        ...(comparisonReading ? { comparison_reading: comparisonReading } : {}),
        // The comparison data contract: one frozen evidence entry per selected
        // version, plus the calculated table the report renders. Section
        // regeneration reuses this exactly.
        ...(resolvedType === 'comparison'
          ? { selected_versions: versionEvidence, comparison_table: comparisonTable }
          : {}),
      },
    });

    // Read the persisted record, not the create response, before any writing.
    if (resolvedType === 'comparison') {
      await verifyComparisonPersisted(base44, proposal.id, comparisonTable, versionEvidence);
    }

    const initialSections = sectionTemplate.map(row => ({...row, proposal_id:proposal.id}));
    sectionRecords = sharedAccess ? initialSections : await entities.ProposalSection.bulkCreate(initialSections);

    // ── ONE ATTEMPT BY THE APPROVED WRITER ──
    // The writer is given the frozen evidence pack built from the canonical
    // Technical Report evidence read above, and nothing else. The versions read for
    // the readiness gate ARE that evidence, so the pack is built from the same
    // frozen rows the gate judged rather than from a second read.
    //
    // Generating a proposal IS the writer's job, so this path is not gated on the
    // writer's controlled-test flag. The model is the premium authority both customer
    // documents share (ADI-WRITER-03A) and no setting overrides it here. There is no
    // second generator here and no fallback to one — a refusal, a provider failure or a draft that fails the
    // contract is reported as a failed generation and nothing is saved.
    const generatedAt = new Date().toISOString();
    await reportOperationProgress(base44, { operation_id: request_id, stage: 'writing_proposal' });
    proposalWriter = premiumWriter(Deno.env.get('OPENAI_API_KEY'));
    const attempt = await observeDocumentSpend(base44, proposalWriter, {
      documentType: 'client_proposal', identity: ['create', request_id], stage: 'proposal_generation',
      projectId: project_id, versionId: requestVersionId, accountId: effectiveAccountId, testData:req, runtimeEnvironment,
    }, () => runProposalCopyGeneration({
      automaticRedraft: true,
      editorialReview: true,
      proposal,
      projectId: project_id,
      accountId: effectiveAccountId,
      existingGenerations: [],
      flag: { enabled: true },
      user,
      now: generatedAt,
      readEvidence: async () => suppliedSnapshots,
      invokeLLM: proposalWriter,
      // The designer's own seating or layout alternatives, read from the images
      // they marked as options. They are a BRIEF for the writer, never published
      // copy: the writer's own prose is what the document prints.
      readOptionGuidance: () => readProjectOptionGuidance(entities, project_id, resolvedVersionIds, effectiveAccountId),
      // The ADI interpretation Stage 1 has just built for this proposal, handed to
      // the writer as the design story it writes from. It is the same object saved
      // with the proposal above, and the runner still verifies it before it is used.
      savedInterpretation: primaryInterpretation,
      // The designer's own answers to ADI's clarification questions, handed to the
      // writer as design intent for the section each one belongs to. They are never
      // printed as standalone text and never treated as engineering evidence.
      clarificationAnswers: clarificationRecords,
      // The Optional Design Notes the dealer approved in the wizard (already length and
      // privacy checked above), handed to the writer directly as professional context.
      designRationale: rationale,
    }));

    if (!attempt.ok) {
      // A refusal read nothing, sent nothing and wrote nothing: the reason is the
      // whole outcome and it is reported as it stands.
      console.error(`[generateProposal] approved writer refused | code=${attempt.code}`);
      incidentContext = {
        failureType: FAILURE_TYPE.WRITER_REFUSAL,
        errorCode: attempt.code || 'WRITER_REFUSAL',
        generationId: null,
        recoveryAttempted: false,
        recoverySuccessful: false,
      };
      throw new Error(attempt.message);
    }

    // ── The attempt's audit record, filed BEFORE the draft is judged ──
    // A copy that arrived and broke the writer's own contract is the event a
    // designer most needs to be able to inspect, so the record is written before
    // the validity gate rather than after it: a record written only for a draft
    // that passed leaves the failure with nothing stored to diagnose.
    //
    // A generation that passed its contract is filed on the proposal that goes on
    // to carry its copy, and it is stored exactly once. Anything else — a rejected
    // draft, a draft awaiting review, a provider that returned nothing — is filed
    // on the DRAFT identity it was written under: the temporary proposal id, with
    // no proposal id. The proposal such an attempt belongs to is rolled back
    // below, so no record is left pointing at a proposal that no longer exists.
    //
    // Either way the record comes from the same builder, so its generation ID and
    // its record fingerprint follow the identity it is actually stored under. The
    // entity is append-only: nothing here updates or rewrites an earlier attempt,
    // and a completed record is never mutated to say something else.
    const auditRecord = attempt.valid === true
      ? attempt.record
      : draftAttemptRecord(attempt.record, { draftProposalId: proposal.id });
    await entities.ProposalGeneration.create(
      generationEntityPayload({ record: auditRecord, accountId: effectiveAccountId }),
    );

    await reportOperationProgress(base44, { operation_id: request_id, stage: 'validating' });

    if (attempt.valid !== true) {
      // The draft arrived and broke the writer's own contract. It is never
      // published and never replaced by another generator — but it is retained in
      // full, under the draft identity written above, so the rejection is
      // diagnosable after the proposal itself has gone.
      const violations = Array.isArray(attempt.validation_errors) ? attempt.validation_errors : [];
      console.error(
        `[generateProposal] approved writer draft rejected | generation=${auditRecord.generation_id} `
        + `status=${attempt.status} provider=${attempt.provider || 'none'} violations=${violations.length} `
        + `first=${violations[0]?.code || 'none'} section=${violations[0]?.section || 'none'}`,
      );
      incidentContext = {
        failureType: attempt.record.provider_error ? FAILURE_TYPE.PROVIDER_FAILED : FAILURE_TYPE.DRAFT_REJECTED,
        errorCode: attempt.record.provider_error ? 'PROVIDER_FAILED' : 'DRAFT_REJECTED',
        generationId: auditRecord.generation_id,
        violationCodes: violations.map((v) => v?.code).filter(Boolean),
        recoveryAttempted: attempt.correction?.attempted === true,
        recoverySuccessful: attempt.correction?.succeeded === true,
        recoverySummary: attempt.correction?.reason === 'automatic_redraft'
          ? 'Replacement draft did not pass all checks.'
          : attempt.correction?.attempted
          ? (attempt.correction?.succeeded ? 'Bounded wording correction succeeded.' : 'Bounded wording correction attempted but failed.')
          : 'No automatic recovery available.',
      };
      reviewMessage = draftReviewMessage(violations, resolvedVersionIds.length === 1);
      throw new Error(WRITER_DRAFT_REJECTED_MESSAGE);
    }

    // What the writer was given beyond the pack, logged so a live draft can always
    // be traced to the interpretation and the brief it was written from.
    const designContext = attempt.record.gpt_input?.design_interpretation || {};
    console.log(
      `[generateProposal] design context | interpretation=${designContext.available === true
        ? `${designContext.source} versions=${(designContext.provenance?.version_ids || []).length}`
        : `refused:${designContext.refusal || 'none'}`} `
      + `| brief=${attempt.record.gpt_input?.editorial_brief?.supplied === true ? 'supplied' : 'none'}`
      + `| clarifications=${attempt.clarification_answers_supplied === true
        ? `${attempt.record.gpt_input?.clarification_answers?.answers?.length || 0} answered`
        : 'none'}`,
    );

    // ── Publish the validated copy into the proposal's own sections ──
    // The editor, the image planner, the page-break rules and the printed pack
    // all read the report's own section set, so the validated copy is published
    // into it rather than into a structure of the writer's own. A writer section
    // this report type has no home for is a failure, never a silent omission.
    const { bodies, unmapped } = composeWriterSectionBodies({
      output: attempt.record.gpt_output,
      mode: attempt.record.evidence_pack?.mode || 'single',
      sectionTypes: sectionDefs.map((section) => section.type),
    });
    if (bodies.length === 0 || unmapped.length > 0) {
      console.error(
        `[generateProposal] validated copy could not be published | report_type=${resolvedType} `
        + `unmapped=${unmapped.join(', ') || 'none'} bodies=${bodies.length}`,
      );
      incidentContext = {
        failureType: FAILURE_TYPE.SECTION_MAPPING_FAILED,
        errorCode: 'SECTION_MAPPING_FAILED',
        generationId: attempt.record.generation_id,
        unmappedSections: unmapped,
        recoveryAttempted: false,
        recoverySuccessful: false,
      };
      throw new Error(
        `The validated copy could not be published into a ${resolvedType} report, so no proposal was saved.`,
      );
    }

    // The composed copy is the copy a client reads, so it is put through the client
    // narrative register's two wording rules before it is published: parameter
    // commentary and an absent-feature framing are removed here. Nothing else is
    // changed — the sentence that states an assessed result stays exactly where it
    // is — and the attempt's own stored output is untouched, so the audit record
    // still shows precisely what the writer returned.
    // The editor and export both check this preparation against the frozen response.
    const bodyByType = new Map(bodies.map((body) => [
      body.section_type,
      prepareGeneratedBody(body.html, excludedNarrativeTopics),
    ]));
    // The calculated highlights rows are frozen engineering evidence, not copy:
    // they are read from the same frozen snapshot the report was generated from,
    // so the table the highlights page prints is unchanged by this pass. A
    // comparison keeps the calculated comparison table its section already
    // carries, and is therefore left alone here.
    const summaryHighlightRows = resolvedType === 'system_summary'
      ? mergeHighlightRows(selectHighlightRows(engineering_snapshot), null)
      : null;

    await reportOperationProgress(base44, { operation_id: request_id, stage: 'saving' });

    const contentPatch = section => {
      const html = bodyByType.get(section.section_type);
      if (!html) return section.section_type === PRESENTED_OPTIONS_SECTION_TYPE ? {is_enabled:false} : null;
      return {
        body:html,
        ...(summaryHighlightRows && section.section_type === HIGHLIGHTS_SECTION_TYPE
          ? {metadata:{highlight_rows:summaryHighlightRows}} : {}),
        last_gpt_generated_at:generatedAt,
      };
    };
    if (sharedAccess) {
      sectionRecords = await sharedAccess.saveSections(initialSections, contentPatch);
    } else {
      await Promise.all(sectionRecords.map(section => {
        const patch = contentPatch(section);
        return patch ? entities.ProposalSection.update(section.id,patch) : null;
      }));
    }

    if (resolvedType === 'comparison') {
      const highlights = sectionRecords.find(s => s.section_type === HIGHLIGHTS_SECTION_TYPE);
      await verifyComparisonPersisted(base44, proposal.id, comparisonTable, versionEvidence, highlights?.id);
    }

    // ── Update Proposal status ──
    await entities.Proposal.update(proposal.id, { status: 'generated' });

    await completeOperation(base44, { operation_id: request_id, proposal_id: proposal.id });

    const completedProposal = { ...proposal, status: 'generated' };
    return Response.json({
      proposal_id: proposal.id,
      proposal: completedProposal,
      section_count: sectionRecords.length,
      status: 'generated',
      editorial_review: attempt.editorial?.status || null,
      editorial_sections: attempt.editorial?.changed || [],
      writing_review: attempt.correction?.succeeded ? attempt.correction.reason : 'first_pass',
      idempotent_replay: false,
    });
  } catch (error) {
    console.error('[generateProposal] generation failed', incidentContext?.errorCode || 'UNEXPECTED_ERROR');
    // A document create may commit before its receipt is verified. Never
    // claim rollback merely because the caller did not receive a row.
    const unconfirmed = !proposal?.id && sharedAccess?.headerUnverified?.() === true;
    if (unconfirmed) incidentContext = { ...incidentContext, errorCode: 'PROPOSAL_HEADER_UNVERIFIED' };
    // An unavailable evidence read produced no writer output. Keep the empty
    // header discoverable for a verified retry instead of orphaning a draft.
    const retryEmpty = Boolean(sharedAccess && proposal?.id && !unconfirmed &&
      incidentContext?.errorCode==='evidence_unavailable');
    const cleanupSucceeded = unconfirmed || retryEmpty ? false : proposal?.id
      ? sharedAccess
        ? await sharedAccess.entities.Proposal.update(proposal.id, { status: 'draft' }).then(() => false, () => false)
        : await rollbackCreatedProposal(base44, proposal.id, sectionRecords)
      : true;

    // ── Record a system health incident (fail-open) ──
    // The incident is recorded AFTER cleanup so the proposal_id reflects
    // whether the proposal survived. If recording fails, the original error
    // is still returned without an incident reference.
    let incidentResult = null;
    if (base44) {
      try {
        incidentResult = await recordProposalGenerationIncident(base44, {
          project_id: requestProjectId || null,
          account_id: requestAccountId || null,
          proposal_id: cleanupSucceeded ? null : (proposal?.id || null),
          error: incidentContext?.errorCode || 'Proposal generation failed.',
          operation_id: requestId,
          version_id: requestVersionId,
          runtime_environment: runtimeEnvironment,
          error_detail: protectNarrative ? (incidentContext?.failureType || 'Unexpected generation failure') : String(error?.message || 'Proposal generation failed.').slice(0, 2000),
          component_stack: protectNarrative ? '' : String(error?.stack || '').slice(0, 6000),
          data_committed: unconfirmed ? null : !cleanupSucceeded,
          data_integrity_summary: unconfirmed ? 'Proposal creation not confirmed. Check the original operation before retrying.' : cleanupSucceeded
            ? 'Proposal and all sections were rolled back. No durable data was committed.'
            : 'Proposal record or sections could not be fully rolled back. Partial data may remain and requires admin review.',
          writer: proposalWriter,
          incidentContext: incidentContext || {},
        });
      } catch (recordingErr) {
        // Fail-open: the original error is still returned.
        console.error('[generateProposal] incident recording failed');
      }
    }

    const failureType = incidentContext?.failureType || FAILURE_TYPE.UNEXPECTED_ERROR;
    const errorCode = incidentContext?.errorCode || 'UNEXPECTED_ERROR';
    const dealerMessage = buildDealerFailureMessage(failureType, errorCode);
    const recoveryAvailable = isRecoveryAvailable(failureType, errorCode);

    // ── Mark the monitored operation as failed (fail-open) ──
    if (base44) {
      await failOperation(base44, {
        operation_id: requestId,
        error_code: errorCode,
        diagnostic_summary: `Failure type: ${failureType}. Error code: ${errorCode}.`,
        incident_reference: incidentResult?.reference || null,
        data_committed: unconfirmed ? null : !cleanupSucceeded,
        data_integrity_summary: unconfirmed ? 'Proposal creation not confirmed. Check the original operation before retrying.' : cleanupSucceeded
          ? 'Proposal and all sections were rolled back. No durable data was committed.'
          : 'Proposal record or sections could not be fully rolled back. Partial data may remain and requires admin review.',
      });
    }

    return Response.json({
      error: cleanupSucceeded && !unconfirmed && recoveryAvailable && reviewMessage ? reviewMessage : dealerMessage,
      cleanup_succeeded: unconfirmed ? false : cleanupSucceeded,
      proposal_id: cleanupSucceeded ? null : proposal?.id || null,
      incident_reference: incidentResult?.reference || null,
      incident_recorded: incidentResult?.recorded === true,
      recovery_available: recoveryAvailable && failureType !== FAILURE_TYPE.DRAFT_REJECTED && !unconfirmed && (cleanupSucceeded || retryEmpty),
      retry_empty_proposal: retryEmpty,
    }, { status: error?.status || 500 });
  }
}

/**
 * The sentence a draft that failed the approved writer's own contract is
 * reported with. The reasons themselves are logged server-side; the designer is
 * told what happened to the proposal and what to do about it.
 */
const WRITER_DRAFT_REJECTED_MESSAGE =
  'ADI couldn\'t complete the proposal. Your project and design information are safe. Please try again.';

async function rollbackCreatedProposal(base44, proposalId, knownSections = []) {
  if (!base44 || !proposalId) return true;
  try {
    const discovered = await base44.entities.ProposalSection.filter({ proposal_id: proposalId });
    const sectionIds = [...new Set([
      ...knownSections.map((section) => section?.id),
      ...(discovered || []).map((section) => section?.id),
    ].filter(Boolean))];

    const sectionDeletes = await Promise.allSettled(
      sectionIds.map((sectionId) => base44.entities.ProposalSection.delete(sectionId))
    );
    const sectionsRemoved = sectionDeletes.every((result) => result.status === 'fulfilled');
    if (!sectionsRemoved) {
      await base44.entities.Proposal.update(proposalId, { status: 'draft' });
      return false;
    }

    await base44.entities.Proposal.delete(proposalId);
    return true;
  } catch {
    try {
      await base44.entities.Proposal.update(proposalId, { status: 'draft' });
    } catch {
      // Best effort: a remaining Draft card is safer than a misleading Generated card.
    }
    return false;
  }
}