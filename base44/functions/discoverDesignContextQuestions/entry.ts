import { upstreamFailure } from '../../shared/sharePilotDiagnostics.js';
import { contextRevision, readContextRecord } from '../../shared/designContext/designContextPersistence.js';
import { resolveDesignContextAccess } from '../../shared/designContext/designContextAccess.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { discoverDesignContextQuestions } from '../../shared/designContext/designContextDiscovery.js';
import { confirmedDecisions, partitionByDecisionCurrency } from '../../shared/designContext/designContextModel.js';
import { decisionKeyForQuestion } from '../../shared/designContext/designContextDecisionIdentity.js';
import { installerTextForVersions } from '../../shared/installerDirection.js';
import { selectQuestionToPresent } from '../../shared/designContext/designContextExistingEvidence.js';

/**
 * Discover the design context questions for a project version.
 *
 * Reads the project and version, runs the hybrid discovery (deterministic checks
 * plus guarded AI discovery), and returns the questions that still need answers.
 * Questions that have been answered or confirmed as no-reason (with a matching
 * decision fingerprint) are not asked again; they are returned as saved_items
 * for the designer to review.
 *
 * Only the authorised version's answers are returned for review. Suppression
 * uses decision metadata. A read-back never invokes question discovery.
 */
export default async function(req) {
  let stage = "authentication";
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { project_id, version_id } = body || {};
    if (!project_id || !version_id) {
      return Response.json({ error: 'project_id and version_id are required.' }, { status: 400 });
    }

    stage = "account";
    const accessContext = await resolveAccountAccess(base44, user);
    if (accessContext?.allowed !== true || accessContext.capabilities?.soundProof !== true) {
      return Response.json({ error: 'Sound Proof access is required.' }, { status: 403 });
    }

    stage = "authority";
    const scope = await resolveDesignContextAccess(base44, user, {
      projectId: project_id, versionId: version_id, distinguishReadFailure: true,
    });
    if (scope.status) {
      if (scope.status === 503) console.warn(JSON.stringify({ event: 'context_access_unavailable', stage, upstream: scope.upstream_status }));
      return Response.json({ error: scope.error, stage, retry_after: scope.retry_after, rate_limited: scope.upstream_status === 429 }, { status: scope.status });
    }
    const { project, version, entities, viaShared } = scope;

    stage = body.read_only === true ? "readback" : "answers";
    const savedRecord = await readContextRecord(entities, project_id, version_id, viaShared ? project.account_id : null);
    if (body.read_only === true) return Response.json({ ok: true, record: savedRecord, design_revision: version.updated_date });
    stage = "questions";
    const savedItems = Array.isArray(savedRecord?.context_items) ? savedRecord.context_items : [];

    // Discover questions from the current design state.
    const allQuestions = await discoverDesignContextQuestions({
      version,
      project,
      invokeLLM: (request) => base44.integrations.Core.InvokeLLM(request),
    });

    // Partition saved items into current and stale using decision-level
    // identity: a saved answer under one question ID suppresses an equivalent
    // question about the same underlying decision, even when the question ID
    // differs.
    const { current: currentSaved, stale: staleSaved } = partitionByDecisionCurrency(savedItems, allQuestions);

    // Suppress questions about decisions that have a confirmed saved answer.
    const suppress = confirmedDecisions(currentSaved);

    // BRIEF-03: a decision the installer's comments already EXPLAIN for this version is
    // not asked about again. Project-wide comments apply to every version; a statement
    // that names another version does not. A bare mention without a reason suppresses nothing.
    const installerText = installerTextForVersions(project?.installer_comments, [version?.version_number]);

    // Questions whose decision has not been confirmed by a saved answer.
    const unconfirmed = allQuestions.filter((q) => {
      const dk = decisionKeyForQuestion(q);
      return !dk || !suppress.has(dk);
    });

    // The answer may already exist: in ADI's own applied recommendations, the
    // Installer's Comments or the approved Client Brief. ADI never asks the designer
    // to explain what ADI recommended. Only the single most relevant question that
    // remains is presented; any others are deferred and never treated as answered.
    const { presented: questionsToAsk, deferred, covered } = selectQuestionToPresent(unconfirmed, {
      version, project, installerText,
    });

    // The saved items to show for review (both current and stale).
    const savedForReview = [...currentSaved, ...staleSaved].map((item) => ({
      question_id: item.question_id,
      question: item.question,
      area: item.area,
      status: item.status,
      answer: item.answer,
      decision_fingerprint: item.decision_fingerprint,
      answered_at: item.answered_at,
      answered_by: item.answered_by,
      needs_reconfirmation: staleSaved.some((s) => s.question_id === item.question_id),
    }));

    return Response.json({
      ok: true,
      shared_context: viaShared,
      context_revision: contextRevision(savedRecord),
      design_revision: version.updated_date,
      questions: questionsToAsk,
      deferred_question_ids: deferred.map((q) => q.question_id),
      covered_by_existing_evidence: covered,
      saved_items: savedForReview,
      project_context: typeof savedRecord?.project_context === 'string' ? savedRecord.project_context.trim() : null,
      has_questions: questionsToAsk.length > 0,
      has_saved: savedForReview.length > 0,
    });
  } catch (error) {
    // No designer text, project notes, user identifiers or raw SDK messages.
    const response = error?.originalError?.response ?? error?.response;
    const upstream = Number(response?.status ?? error?.status) || null;
    const retry = upstreamFailure(error).retry_after;
    console.warn(JSON.stringify({ event: 'context_operation_failed', stage, upstream, retry }));
    const status = upstream === 429 || upstream >= 500 ? 503 : 500;
    return Response.json({ error: "We couldn’t confirm the latest answers.", stage,
      rate_limited: upstream === 429, retry_after: retry }, { status });
  }
}