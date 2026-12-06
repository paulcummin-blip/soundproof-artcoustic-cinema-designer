import { sharedProposalReadScope } from '../../shared/sharedProposalDocuments.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { readProposalReportEvidence } from '../../shared/proposalReportEvidenceReader.js';

export default async function(req) {
  try {
    const client = createClientFromRequest(req);
    const user = await client.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const { project_id, version_ids, shared } = await req.json();
    if (!project_id || !Array.isArray(version_ids) || !version_ids.length) return Response.json({ error: 'Project and version IDs are required.' }, { status: 400 });
    const access = shared === true && version_ids.length === 1
      ? await sharedProposalReadScope(client, user, { project_id, version_id: version_ids[0] }) : null;
    const entities = access?.entities || client.entities;
    const page = await entities.ProjectVersion.filter({ project_id, id: { $in: version_ids } }, { limit: 50 });
    const rows = Array.isArray(page) ? page : page?.items || [];
    const versions = version_ids.map(id => rows.find(v => v.id === id));
    if (versions.some((v) => !v)) return Response.json({ error: 'Selected version not found in this project.' }, { status: 404 });
    // The version's publication history is read through the service role — the
    // same door the version's own published-engineering read uses — so this gate
    // compares the two publications the readiness card compares.
    const snapshots = await readProposalReportEvidence(entities, project_id, versions, {
      authorityEntities: client.asServiceRole.entities,
    });
    return Response.json({ snapshots });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 409 });
  }
}