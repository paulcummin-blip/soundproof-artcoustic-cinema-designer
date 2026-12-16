import { storedProposalHeader, findInterruptedHeader } from './proposalHeaderReceipt.js';
import { documentError, requireDocumentContext, resolveDocumentAccess, writeSharedDocument } from './controlledDocumentWrite.js';
import { selectCanonicalReportSnapshot } from './reportSnapshotCanonical.js';
import { requireReportPublication } from './saveSharedReportSnapshot.js';

const items = result => Array.isArray(result) ? result : result?.items || [];

export async function sharedProposalReadScope(base44, user, body, write = false) {
  const scope = await resolveDocumentAccess(base44, user, body, write);
  if (!scope.viaShared) return { scope, entities: scope.entities };
  const { project, version, entities } = scope;
  const identity = { project_id: project.id, version_id: version.id, account_id: project.account_id };
  const filter = (entity, query, options) => entities[entity].filter({ ...query, ...identity }, options);
  const reads = {
    Project: { filter: async () => [project] },
    ProjectVersion: { filter: async () => [version] },
    ReportSnapshot: { filter: (_query, options) => filter('ReportSnapshot', { report_type: 'project' }, options) },
    ProjectAssetExport: { filter: (query, options) => filter('ProjectAssetExport', query, options) },
    DesignContext: { filter: (_query, options) => filter('DesignContext', {}, options) },
    ProposalAsset: { filter: (query, options) => entities.ProposalAsset.filter({
      ...query, project_id: project.id, account_id: project.account_id,
    }, options) },
    Proposal: { filter: (query, options) => filter('Proposal', query, options) },
    ProposalSection: { filter: (query, options) => filter('ProposalSection', query, options) },
  };
  return { scope, entities: reads, identity };
}

export async function sharedProposalGenerationAccess(base44, user, body) {
  const { scope, entities, identity } = await sharedProposalReadScope(base44, user, body, true);
  if (!scope.viaShared) return null;
  if (!['single', 'system_summary'].includes(body.proposal_type || 'single')) {
    throw documentError(400, 'Generate a proposal for one shared design version at a time.');
  }
  const fingerprint = scope.version.published_fingerprint;
  await requireReportPublication(scope, fingerprint);
  const assetPage = await entities.ProjectAssetExport.filter({ document_type: { $in: ['project', 'speaker_design'] } }, { limit: 200 });
  const available = new Set(items(assetPage).filter(row => row.file_uri
    && row.source_fingerprints?.engineeringFingerprint === fingerprint).map(row => row.document_type));
  if (!available.has('project') || !available.has('speaker_design')) {
    throw documentError(409, 'Create the current Technical Report and Speaker Design before generating a proposal.');
  }

  const reports = items(await entities.ReportSnapshot.filter({}, { limit: 50 }));
  const report = selectCanonicalReportSnapshot(reports, { reportType: 'project', currentFingerprint: fingerprint });
  if (!report || report.source_fingerprints?.engineeringFingerprint !== fingerprint) {
    throw documentError(409, 'The current Technical Report snapshot could not be verified.');
  }
  const proposalIds = new Set();
  let contextRevision = await requireDocumentContext(scope, report.context_revision ?? report.payload?.design_intent?.context_revision);
  let writes = Promise.resolve();
  let unsettledHeader = false;
  function save(entity, record, prior = null) {
    const next = writes.then(async () => {
      const fresh = await resolveDocumentAccess(base44, user, body, true);
      await requireReportPublication(fresh, fingerprint);
      await requireDocumentContext(fresh, contextRevision);
      if (prior && !prior.id) throw documentError(409, 'The proposal record could not be verified.');
      return writeSharedDocument({ scope: fresh, user, body: { ...body, context_revision: contextRevision }, record, previous: prior, entity, type: {} });
    });
    writes = next.catch(() => {});
    return next;
  }
  async function update(entity, id, patch) {
    if (entity === 'Proposal' && !proposalIds.has(id)) throw documentError(403, 'The proposal is outside this generation.');
    const page = await scope.entities[entity].filter({ id, ...identity }, { limit: 2 });
    const rows = items(page);
    if (rows.length !== 1 || (entity === 'ProposalSection' && !proposalIds.has(rows[0].proposal_id))) {
      throw documentError(409, 'The proposal record could not be verified.');
    }
    return save(entity, patch, rows[0]);
  }
  return {
    headerUnverified: () => unsettledHeader,
    confirmContextRevision: value => {
      if (value !== contextRevision) throw documentError(409, 'Design Context changed before proposal generation.');
    },
    entities: {
      ...entities,
      Proposal: {
        ...entities.Proposal,
        create: async row => {
          const header = storedProposalHeader(row);
          const resume = await findInterruptedHeader(scope,header,{requireMatch:true});
          unsettledHeader = true;
          const stored = await save('Proposal', header, resume);
          unsettledHeader = false;
          proposalIds.add(stored.id);
          return stored;
        },
        update: (id, patch) => update('Proposal', id, patch),
      },
      ProposalSection: {
        ...entities.ProposalSection,
        bulkCreate: async rows => {
          const stored = [];
          for (const row of rows) {
            if (!proposalIds.has(row.proposal_id)) throw documentError(403, 'The proposal is outside this generation.');
            stored.push(await save('ProposalSection', row));
          }
          return stored;
        },
        update: (id, patch) => update('ProposalSection', id, patch),
      },
      ProposalGeneration: { create: row => save('ProposalGeneration', row) },
    },
  };
}
