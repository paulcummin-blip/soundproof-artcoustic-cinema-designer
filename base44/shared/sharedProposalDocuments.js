import { sharedGenerationRow } from './proposalGeneration/proposalGenerationEntity.js';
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
  let template, recovery;
  let admittedProposal;
  function save(entity, record, prior = null, group = null) {
    const next = writes.then(async () => {
      const fresh = group || await resolveDocumentAccess(base44, user, body, true, {distinguishReadFailure:true});
      if (!fresh.viaShared || fresh.project.account_id!==identity.account_id ||
          fresh.version.id!==identity.version_id || fresh.project.id!==identity.project_id ||
          fresh.shared.grant.id!==scope.shared.grant.id || fresh.shared.grant.generation!==scope.shared.grant.generation) throw documentError(409,'The shared design changed.');
      await requireReportPublication(fresh, fingerprint);
      // The controlled writer reads context, version and live grant again after admission.
      if (!group) await requireDocumentContext(fresh, contextRevision);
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
    expectSections: rows => { template = rows; },
    async saveSections(rows, patchFor) {
      // Exactly one validated, server-defined set in this invocation. No scope
      // crosses a writer call or survives into another request. Each mutation
      // still has independent grant admission, live lease, context, version,
      // publication, conditional update and read-back settlement.
      if (!admittedProposal || !template || rows.length!==template.length ||
          rows.some((r,i)=>r.proposal_id!==admittedProposal.id || r.section_type!==template[i].section_type ||
             r.order_index!==i || r.account_id!==identity.account_id)) throw documentError(409,'Check the proposal sections.');
      const fresh=await resolveDocumentAccess(base44,user,body,true,{distinguishReadFailure:true});
      await requireDocumentContext(fresh,contextRevision);
      const live=items(await fresh.entities.Proposal.filter({...identity,id:admittedProposal.id},'-updated_date',2));
      if (live.length!==1 || live[0].status!=='generating' ||
          live[0].document_operation_id!==admittedProposal.document_operation_id ||
          live[0].updated_date!==admittedProposal.updated_date) throw documentError(409,'The proposal changed during writing.');
      const stored=[];
      for (let i=0;i<rows.length;i++) {
        const section=rows[i], previous=recovery?.prior[i], patch=patchFor(section);
        if (previous && !patch) stored.push(previous);
        else stored.push(await save('ProposalSection',previous?patch:{...section,...patch},previous,fresh));
      }
      const check=await fresh.entities.ProposalSection.filter({...identity,proposal_id:admittedProposal.id},'order_index',rows.length+1);
      if (!Array.isArray(check) || check.length!==rows.length || stored.some((record,i)=>!check.some(
          row=>row.id===record.id && row.document_operation_id===record.document_operation_id &&
          row.updated_date===record.updated_date && row.order_index===i && row.section_type===template[i].section_type))) {
        throw documentError(409,'The saved sections changed. Check the proposal before continuing.');
      }
      return stored;
    },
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
          const resume = await findInterruptedHeader(scope,header,{requireMatch:true,template,actor:user.id,
            onVerified:value=>{ recovery=value; }});
          if (recovery?.stalled) {
            // Never take over an operation which progressed while it was being checked.
            const check=await resolveDocumentAccess(base44,user,body,true,{distinguishReadFailure:true});
            if (!check.viaShared || check.shared.grant.id!==scope.shared.grant.id ||
                check.shared.grant.generation!==scope.shared.grant.generation ||
                check.version.updated_date!==scope.version.updated_date ||
                check.project.updated_date!==scope.project.updated_date)
              throw documentError(409,'Check access to the saved design before retrying.');
            const op=recovery.op;
            if (!op.id || !op.updated_date) throw documentError(409,'Check proposal progress before retrying.');
            const claim=await scope.entities.MonitoredOperation.updateMany({...identity,id:op.id,
              operation_id:resume.creation_request_id,operation_type:'proposal_generation',state:op.state,
              current_stage:'preparing_evidence',updated_date:op.updated_date},{$set:{
              state:'failed',error_code:'OPERATION_STALLED',completed_at:new Date().toISOString(),
              diagnostic_summary:'Confirmed stall before writing. Empty sections and no generation verified on retry.'}});
            if (claim?.updated!==1) throw documentError(409,'Check proposal progress before retrying.');
          }
          unsettledHeader = true;
          const stored = await save('Proposal', header, resume);
          unsettledHeader = false;
          admittedProposal=stored;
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
      ProposalGeneration: { create: row => {
        if (!admittedProposal || (row.proposal_id || row.draft_proposal_id)!==admittedProposal.id)
          throw documentError(409,'Check the source proposal before saving its generation.');
        return save('ProposalGeneration', sharedGenerationRow(row,admittedProposal));
      } },
    },
  };
}
