import { resolvesSelection } from './publicationSelectionIdentity.js';
import { documentError, requireDocumentContext, writeSharedReportSnapshot } from './controlledDocumentWrite.js';
import { reportRowEvidenceState, selectCanonicalReportSnapshot } from './reportSnapshotCanonical.js';
import { validateReportEvidence } from './reportEvidenceCompleteness.js';
import { loadCacheRecord, findPublication } from './publishedEngineeringAuthority.js';
import { auditEngineeringPublication } from './publicationGateAuthority.js';
import { cacheMatchesSharedIdentity } from './sharedEngineeringEvidence.js';

export async function requireReportPublication(scope, fingerprint) {
  const { project, version, entities } = scope;
  if (!fingerprint || fingerprint !== version.published_fingerprint) {
    throw documentError(409, 'The engineering publication changed. Reopen the current design.');
  }
  const cache = await loadCacheRecord({ entities }, project.id, version.id,
    ['id','account_id','project_id','version_id','current_fingerprint','completed_by_fingerprint','engineering_publications']);
  const publication = findPublication(cache, fingerprint);
  if (publication?.publication_contract_version>=2 && !resolvesSelection(project,version,cache,publication))
    throw documentError(409,'Results need updating. Open the design to update them.');
  if (!cacheMatchesSharedIdentity(cache, project, version)
    || !auditEngineeringPublication(publication, {
      expectedFingerprint: fingerprint, project,
      bassAuthorityAvailable: Object.keys(cache?.completed_by_fingerprint || {}).length > 0,
    }).complete) {
    throw documentError(409, 'The authoritative engineering publication could not be verified.');
  }
}

export async function saveSharedReportSnapshot({ scope, user, body }) {
  if (!scope.viaShared) throw documentError(403, 'A controlled project is required.');
  const { project, version, entities } = scope;
  const input = body.record;
  if (input?.project_id !== project.id || input?.version_id !== version.id
    || input.report_type !== 'project' || input.report_schema_version !== 1
    || !input.payload || Array.isArray(input.payload) || typeof input.payload !== 'object') {
    throw documentError(400, 'The snapshot does not match the selected report.');
  }
  const fingerprint = input.source_fingerprints?.engineeringFingerprint;
  await requireReportPublication(scope, fingerprint);
  const revision = await requireDocumentContext(scope, body.context_revision);
  const result = await entities.ReportSnapshot.filter({
    account_id: project.account_id, project_id: project.id, version_id: version.id, report_type: 'project',
  }, { sort: '-generated_at', limit: 50 });
  const rows = Array.isArray(result) ? result : result?.items;
  if (!Array.isArray(rows)) throw documentError(409, 'Saved reports could not be verified.');
  const previous = selectCanonicalReportSnapshot(rows, { reportType: 'project', currentFingerprint: fingerprint });
  const evidence = input.payload.reportEvidence;
  const validation = validateReportEvidence(evidence, 'project', {
    projectId: project.id, versionId: version.id, sourceFingerprint: fingerprint,
  });
  if (evidence && (evidence.identity?.project_id !== project.id || evidence.identity?.version_id !== version.id
    || evidence.identity?.source_fingerprint !== fingerprint || evidence.report_type !== 'project')) {
    throw documentError(409, 'The report evidence belongs to a different engineering publication.');
  }
  if (previous && ((!evidence && previous.payload?.reportEvidence)
    || (!validation.complete && reportRowEvidenceState(previous) === 'ready'))) return previous;
  if (evidence?.proposal_ready === true && !validation.complete) {
    throw documentError(409, 'The report cannot be saved as proposal-ready with incomplete evidence.');
  }

  const generationKeys = ['generated_at', 'generated_by', 'status', 'status_reason', 'status_updated_at'];
  const generation = Object.fromEntries(generationKeys.filter(key => input[key] !== undefined).map(key => [key, input[key]]));
  return writeSharedReportSnapshot({
    scope, user, body: { ...body, context_revision: revision }, previous,
    record: {
      ...generation,
      report_schema_version: 1,
      context_revision: revision,
      source_fingerprints: input.source_fingerprints,
      payload: { ...input.payload, design_intent: previous?.payload?.design_intent ?? null },
    },
  });
}
