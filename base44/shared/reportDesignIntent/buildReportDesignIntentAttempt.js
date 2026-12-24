import { withPrivatePhotos } from '../privateProjectImage.js';
import { currentBrief, asBrief } from '../clientBrief.js';
import { freezeInstallerComments } from '../installerDirection.js';
import { REPORT_MODEL } from './reportWriter.js';
/**
 * buildReportDesignIntentAttempt.js (shared)
 * ------------------------------------------
 * THE PURE GENERATION CORE: one Project Report Design Intent attempt, end to end, in
 * exactly the order production runs it — the saved project, the saved design version,
 * the Project Report the narrative belongs to, the writer's own switch, the frozen
 * report evidence, the confirmed report geometry, the Project Library's pictures, and
 * then runReportDesignIntent, the ONE writer.
 *
 * IT CANNOT WRITE. There is no create, no update, no delete, no publish, no approval,
 * no readiness change and no snapshot save anywhere in this module, and it imports no
 * persistence helper. Every entity client it uses is INJECTED rather than constructed,
 * so the caller decides what it is physically able to reach. It reads, it writes with
 * the model, and it returns.
 *
 * It is the single generation authority both callers share, so the narrative the
 * production save wrapper saves and the narrative the admin preview shows are produced
 * by one writer, one evidence read, one interpretation input and one prompt version,
 * and the two can never drift apart:
 *
 *   generateAndSaveReportDesignIntent()  →  this core  →  the one production write
 *   previewReportDesignIntent()          →  this core  →  nothing at all
 *
 * It returns the writer's own result AND the generation result built from it — the
 * generated text, the word count, the prompt and its fingerprint, the validation
 * result, the evidence used and the evidence excluded — so a caller that must never
 * write can report the full outcome without reaching for anything else.
 *
 * Pure apart from the injected calls: no React, no SDK, no runtime-specific APIs.
 */

import { readProposalReportEvidence } from '../proposalReportEvidenceReader.js';
import { GPT_WRITER_FLAG_FIELD, resolveGptWriterFlag } from '../proposalWriter/proposalWriterFlag.js';
import { DESIGN_INTENT_REFUSAL, runReportDesignIntent } from './reportDesignIntentRunner.js';
import { buildReportGeometryContext } from './reportGeometryContext.js';
import { buildReportVisualContext } from './reportVisualContext.js';
import { buildDesignIntentGenerationReport } from './reportDesignIntentGenerationReport.js';
import { contextRevision, readContextRecord } from '../designContext/designContextPersistence.js';
import { recordedIntentFromContext } from '../designContext/designContextModel.js';

/** Why a generation attempt could not be set up at all. */
export const DESIGN_INTENT_ATTEMPT_BLOCK = Object.freeze({
  INVALID_REQUEST: 'invalid_request',
  PROJECT_NOT_FOUND: 'project_not_found',
  VERSION_NOT_FOUND: 'version_not_found',
  NO_REPORT: 'project_report_missing',
  /**
   * A PREPARE-ONLY read could not be set up: the writer's switch is off for this
   * login, or the frozen report evidence could not be read. No narrative was
   * written and nothing was saved.
   */
  PREPARE_FAILED: 'report_evidence_unavailable',
});

/** A setup refusal, in the shape every caller reports. */
function blocked(code, status, error, reason = null) {
  return { ok: false, block: { code, status, error, reason } };
}

/**
 * Build one generation attempt.
 *
 * @param {Object} input
 * @param {Object} input.entities — the user-scoped entity client (read-only use)
 * @param {Object} input.authorityEntities — the engineering-authority entity client
 * @param {Function} input.invokeLLM — the server-side provider call
 * @param {string} input.projectId
 * @param {string} input.versionId
 * @param {Object} [input.user]
 * @param {string|null} [input.writerAccountId] — account verified for the authenticated writer login
 * @param {string} [input.accountIdFallback] — the login's account, where the
 *   project itself states none
 * @param {boolean} [input.isMasterAdmin]
 * @param {string} [input.now]
 * @param {Function} [input.evidenceReader] — an injected evidence read, for tests
 *   that exercise the whole core without a live project. A caller that supplies none
 *   (production and the preview both supply none) gets the canonical reader below, so
 *   the evidence a preview writes from is the production evidence and not a second path.
 * @returns {Promise<Object>} `{ ok: true, project, version, snapshot, flag, attempt,
 *   pack, writerInput, generation }` or `{ ok: false, block }`
 */
export async function buildReportDesignIntentAttempt({
  entities,
  authorityEntities,
  invokeLLM,
  readPrivatePhoto,
  projectId = null,
  versionId = null,
  user = null,
  accountIdFallback = null,
  writerAccountId,
  isMasterAdmin = false,
  now = null,
  evidenceReader = null,
  /**
   * PREPARE ONLY: read the project, the version, the flag, the frozen report
   * evidence and the scoped writer input, and make NO provider call and NO write.
   * It is how a caller that needs the very same evidence and the very same contract
   * for another purpose gets them from this one authority. Default false: the
   * production save and the admin preview generate exactly as they always have.
   */
  reuseVerified = false,
  prepareOnly = false,
  /**
   * Temporary skip exclusions for this generation only. A skipped question's
   * previously saved answer is NOT deleted — it remains for future generations.
   * These IDs exclude it from the writer's recorded intent for this run.
   */
  skipQuestionIds = [],
  expectedContextRevision = null,
} = {}) {
  if (!projectId || !versionId) {
    return blocked(DESIGN_INTENT_ATTEMPT_BLOCK.INVALID_REQUEST, 400, 'project_id and version_id are required.');
  }

  const project = await entities.Project.get(projectId).catch(() => null);
  if (!project?.id) return blocked(DESIGN_INTENT_ATTEMPT_BLOCK.PROJECT_NOT_FOUND, 404, 'That project was not found.');

  const version = await entities.ProjectVersion.get(versionId).catch(() => null);
  if (!version?.id || String(version.project_id || '') !== String(projectId)) {
    return blocked(DESIGN_INTENT_ATTEMPT_BLOCK.VERSION_NOT_FOUND, 404, 'That design version is not part of this project.');
  }

  // The saved Project Report this narrative belongs to. A report that has not been
  // generated has no frozen evidence to write from, so no attempt is made.
  const snapshotPage = await entities.ReportSnapshot.filter(
    { project_id: projectId, version_id: versionId, report_type: 'project' },
    { limit: 1 },
  );
  const snapshot = (snapshotPage?.items || [])[0] || null;
  if (!snapshot) {
    return blocked(
      DESIGN_INTENT_ATTEMPT_BLOCK.NO_REPORT,
      409,
      'The Project Report has not been generated for this version yet, so there is no frozen evidence to write from.',
      DESIGN_INTENT_REFUSAL.NO_EVIDENCE,
    );
  }

  // ── THE PROJECT LIBRARY'S CONCEPT VISUALS, for the writer's experience context ──
  // Read with the DESIGNER'S OWN session, never the service role, so the same
  // record-level access that governs the Library governs this read. A library that
  // cannot be read is simply no visual context at all: the attempt continues and
  // writes the text-only narrative it has always written. The renders are
  // NON-AUTHORITATIVE: they add no fact, override no canonical value, and are read
  // only as soft context for the room the client is buying.
  const assetPage = await entities.ProposalAsset
    .filter({ project_id: projectId }, { limit: 100 })
    .catch(() => null);
  const libraryImages = Array.isArray(assetPage) ? assetPage : assetPage?.items || [];

  // ── THE SAVED DESIGNER CONTEXT for this version ──
  // The designer's own explanations of design decisions the engineering evidence
  // does not establish. Read with the designer's session so the same access that
  // governs the context governs this read. An unreadable or changed context blocks
  // generation; it must never be mistaken for an intentionally empty context.
  let contextRecord;
  try { contextRecord = await readContextRecord(entities, projectId, versionId); }
  catch { return blocked('design_context_unverified', 409, 'The saved design answers could not be verified. Please retry saving before generating.'); }
  const confirmedContextRevision = contextRevision(contextRecord);
  if (expectedContextRevision && expectedContextRevision !== confirmedContextRevision) {
    return blocked('design_context_changed', 409, 'The saved design answers changed. Please review and save them again before generating.');
  }
  let clientBrief;
  try { clientBrief = asBrief(currentBrief(project).summary); }
  catch { return blocked('invalid_client_brief', 409, 'Review the saved Client Brief before generating the report.'); }
  const installerDirection = freezeInstallerComments({
    text: project.installer_comments, projectId,
    versions: [{ version_id: version.id, version_number: version.version_number }],
  });
  const allContextItems = Array.isArray(contextRecord?.context_items) ? contextRecord.context_items : [];
  // Apply temporary skip exclusions: a question the designer skipped for this
  // generation has its previously saved answer excluded from the writer's
  // recorded intent. The saved answer is NOT deleted — it remains in storage
  // for future generations. Only the IDs the caller explicitly skipped are
  // excluded; all other saved answers are passed through as before.
  const skipSet = new Set(
    (Array.isArray(skipQuestionIds) ? skipQuestionIds : [])
      .map((id) => String(id || ''))
      .filter(Boolean),
  );
  const contextItems = skipSet.size > 0
    ? allContextItems.filter((item) => !skipSet.has(String(item?.question_id || '')))
    : allContextItems;
  const recordedIntent = recordedIntentFromContext(contextItems);
  // The optional free-text Project Context the designer supplied at the bottom
  // of the Design Context dialog. Carried to the writer as semantic input, never
  // as a source of figures or performance claims, and never overwrites the
  // per-question answers above.
  const projectContext = (typeof contextRecord?.project_context === 'string'
    && contextRecord.project_context.trim()) ? contextRecord.project_context.trim() : null;

  // ── The writer's own switch, before any evidence is read ──
  const configResult = await authorityEntities.SystemConfig.filter({}, { limit: 1 });
  const configRecord = (Array.isArray(configResult) ? configResult : (configResult?.items || []))[0] || null;
  const flag = { ...resolveGptWriterFlag({
    config: configRecord?.[GPT_WRITER_FLAG_FIELD] || null,
    accountId: writerAccountId === undefined
      ? (project.account_id || accountIdFallback || null)
      : writerAccountId,
    email: user?.email || null,
    isMasterAdmin: isMasterAdmin === true,
  }), model: REPORT_MODEL };

  // The exact pack and writer input the writer is given, captured through the
  // runner's own observability hook so the generation result below describes what
  // this attempt actually read rather than a second evidence path.
  let captured = { pack: null, writerInput: null };
  const onEvidencePack = ({ pack, writerInput }) => {
    captured = { pack, writerInput };
  };

  const attempt = await runReportDesignIntent({
    flag,
    versionIds: [version.id],
    clientBrief, installerDirection,
    project,
    // The evidence the narrative is saved against: the exact source inputs the
    // saved Project Report was generated from.
    sourceFingerprints: snapshot.source_fingerprints || null,
    user,
    now,
    // The designer's confirmed explanations of design decisions the engineering
    // evidence does not establish. Passed to the interpretation as recorded
    // intent, so the writer can explain WHY a decision was made without
    // inventing a motivation.
    recordedIntent,
    // The optional free-text Project Context. Semantic input for the writer only.
    projectContext,
    readEvidence: evidenceReader || (async ({ versionIds }) => {
      const page = await entities.ProjectVersion.filter(
        { project_id: projectId, id: { $in: versionIds } },
        { limit: 50 },
      );
      const rows = page?.items || [];
      const versions = versionIds.map((id) => rows.find((row) => row.id === id));
      if (versions.some((row) => !row)) {
        throw new Error('That design version could not be read, so its saved report evidence is unavailable.');
      }
      return readProposalReportEvidence(entities, projectId, versions, {
        authorityEntities,
        technicalReport: true,
      });
    }),
    invokeLLM: withPrivatePhotos(invokeLLM,readPrivatePhoto,project,libraryImages,version.id),
    // ── THE REPORT'S OWN GEOMETRY, CONFIRMED ──
    // The room and the seat coordinates that produced this saved report and its
    // drawings, read from the report's own frozen geometry and confirmed against the
    // saved design version. Where the saved version has moved to a different room it
    // is not used at all, and the writer is given the pack exactly as before.
    readGeometryContext: async ({ evidence }) => buildReportGeometryContext({
      reportEvidence: evidence?.[0]?.evidence?.project || null,
      version,
      projectId,
      versionId: version.id,
      reportSnapshotId: snapshot.id,
    }),
    readVisualContext: async () => buildReportVisualContext({
      assets: libraryImages,
      versionId: version.id,
      // THE PROJECT'S OWN BRIEF GATES THE EXPERIENCE ACKNOWLEDGEMENT. Where this
      // project records a brief, the room's intended use and the shared experience it
      // is for may be acknowledged gently; where it records none, the writer is told
      // plainly that no intended use is stated and none is invented. It changes no
      // fact, no image and no fingerprint.
      briefSupplied: Boolean(clientBrief || installerDirection),
    }),
    onEvidencePack,
    restoreCandidate: reuseVerified && snapshot.payload?.design_intent?.model === REPORT_MODEL && expectedContextRevision && snapshot.payload?.design_intent?.context_revision === confirmedContextRevision
      ? snapshot.payload.design_intent : null,
    prepareOnly,
  });

  // ── PREPARE ONLY: the frozen pack and the scoped writer input, and no narrative ──
  // Nothing was generated, so there is no attempt to report and no generation to
  // build. The switch and the evidence are the only two ways this can fail, and
  // both are stated as a block exactly as every other setup failure is.
  if (prepareOnly === true) {
    if (attempt?.prepared !== true) {
      return blocked(
        DESIGN_INTENT_ATTEMPT_BLOCK.PREPARE_FAILED,
        409,
        attempt?.detail || 'The frozen report evidence could not be prepared for writing.',
        attempt?.reason || null,
      );
    }
    return {
      ok: true,
      prepared: true,
      project,
      version,
      snapshot,
      flag,
      pack: captured.pack,
      writerInput: captured.writerInput,
    };
  }

  // A context change during writing must never publish a narrative for another revision.
  if (attempt.ok) {
    let current;
    try { current = await readContextRecord(entities, projectId, versionId); }
    catch { return blocked('design_context_unverified', 409, 'The saved design answers could not be verified after writing. Nothing was accepted.'); }
    if (contextRevision(current) !== confirmedContextRevision) {
      return blocked('design_context_changed', 409, 'The saved design answers changed during writing. Nothing was accepted.');
    }
    const latest = await entities.Project.get(projectId).catch(() => null);
    if (!latest || (latest.approved_client_brief ?? null) !== (project.approved_client_brief ?? null)
        || (latest.installer_comments ?? null) !== (project.installer_comments ?? null)) {
      return blocked('design_context_changed', 409, 'The brief or installer comments could not be confirmed. Please retry.');
    }
    attempt.record.context_revision = confirmedContextRevision;
  }
  return {
    ok: true,
    project,
    version,
    snapshot,
    flag,
    attempt,
    pack: captured.pack,
    writerInput: captured.writerInput,
    generation: buildDesignIntentGenerationReport({
      attempt,
      writerInput: captured.writerInput,
      pack: captured.pack,
      snapshot,
    }),
  };
}

export default buildReportDesignIntentAttempt;