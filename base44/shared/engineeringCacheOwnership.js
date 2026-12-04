// SECURITY-01 — engineering cache ownership audit and (approval-gated) backfill.
// Ownership of a Stage 1 / Stage 2 placement cache record is established only
// through the stored Project and ProjectVersion it names. Historical records have
// no account_id; they stay readable by their owner through that verified identity
// whether or not they are ever stamped. This module reports every record and, only
// with an explicit approval token, stamps account_id on records that resolve
// reliably. It never deletes or rewrites cache content and it denies nothing by
// itself: unresolved records are reported, and the gateway refuses them.

export const BACKFILL_APPROVAL_TOKEN = 'SECURITY-01-BACKFILL-APPROVED';
export const AUDITED_ENTITIES = ['Stage1PlacementCache', 'Stage2PlacementCache'];
const MAX_PAGE = 200;
const MAX_REPORTED = 200;
const str = (v) => (typeof v === 'string' ? v.trim() : '');

export async function classifyCacheRecord(entities, row, memo = { projects: new Map(), versions: new Map() }) {
  const projectId = str(row?.project_id);
  const versionId = str(row?.version_id);
  if (!projectId || !versionId) return { state: 'unresolved', reason: 'MISSING_IDENTITY' };
  if (!memo.projects.has(projectId)) {
    const found = await entities.Project.filter({ id: projectId }, '-created_date', 2);
    memo.projects.set(projectId, Array.isArray(found) && found.length === 1 ? found[0] : null);
  }
  const project = memo.projects.get(projectId);
  if (!project) return { state: 'unresolved', reason: 'PROJECT_NOT_FOUND' };
  const projectAccount = str(project.account_id);
  if (!projectAccount) return { state: 'unresolved', reason: 'PROJECT_HAS_NO_ACCOUNT' };
  const key = `${projectId}:${versionId}`;
  if (!memo.versions.has(key)) {
    const found = await entities.ProjectVersion.filter({ id: versionId, project_id: projectId }, '-created_date', 2);
    memo.versions.set(key, Array.isArray(found) && found.length === 1 ? found[0] : null);
  }
  const version = memo.versions.get(key);
  if (!version) return { state: 'unresolved', reason: 'VERSION_NOT_FOUND' };
  if (str(version.account_id) && str(version.account_id) !== projectAccount) return { state: 'unresolved', reason: 'VERSION_ACCOUNT_MISMATCH' };
  const stamped = str(row.account_id);
  if (stamped && stamped !== projectAccount) return { state: 'unresolved', reason: 'ACCOUNT_MISMATCH' };
  return stamped ? { state: 'owned', accountId: projectAccount } : { state: 'backfillable', accountId: projectAccount };
}

/**
 * Dry-run by default. With { apply: true, approval: BACKFILL_APPROVAL_TOKEN } only
 * the account_id of records that resolve reliably is stamped.
 */
export async function auditEngineeringCacheOwnership(entities, { apply = false, approval, entity, skip = 0, pageSize = MAX_PAGE } = {}) {
  const names = AUDITED_ENTITIES.filter((n) => !entity || n === entity);
  const willApply = apply === true && approval === BACKFILL_APPROVAL_TOKEN;
  const size = Math.min(Math.max(Number(pageSize) || MAX_PAGE, 1), MAX_PAGE);
  const memo = { projects: new Map(), versions: new Map() };
  const report = { mode: willApply ? 'APPLIED' : 'DRY_RUN', approvalRequiredToApply: apply === true && !willApply, entities: {} };
  for (const name of names) {
    const rows = await entities[name].filter({}, 'created_date', size, Math.max(Number(skip) || 0, 0));
    const out = { scanned: rows.length, owned: 0, backfillable: 0, stamped: 0, unresolved: 0, unresolvedRecords: [], hasMore: rows.length === size };
    for (const row of rows) {
      const c = await classifyCacheRecord(entities, row, memo);
      if (c.state === 'owned') out.owned += 1;
      else if (c.state === 'backfillable') {
        out.backfillable += 1;
        if (willApply) { await entities[name].update(row.id, { account_id: c.accountId }); out.stamped += 1; }
      } else {
        out.unresolved += 1;
        if (out.unresolvedRecords.length < MAX_REPORTED) out.unresolvedRecords.push({ id: row.id, project_id: row.project_id ?? null, version_id: row.version_id ?? null, reason: c.reason });
      }
    }
    report.entities[name] = out;
  }
  return report;
}