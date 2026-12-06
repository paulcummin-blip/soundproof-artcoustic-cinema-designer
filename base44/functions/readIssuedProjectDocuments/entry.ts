import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { resolveDocumentAccess } from '../../shared/controlledDocumentWrite.js';

export default async function (request) {
  try {
    const base44 = createClientFromRequest(request);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorised' }, { status: 401 });
    const access = await resolveAccountAccess(base44, user);
    if (!access?.allowed || access.capabilities?.soundProof !== true) {
      return Response.json({ error: 'Sound Proof access is required.' }, { status: 403 });
    }
    const body = await request.json();
    const scope = await resolveDocumentAccess(base44, user, body);
    const { project, version, entities } = scope;
    const query = { project_id: project.id, version_id: version.id,
      ...(project.account_id ? { account_id: project.account_id } : {}),
      document_type: { $in: ['project', 'speaker_design', 'proposal'] },
      ...(body.record_id ? { id: body.record_id } : {}),
    };
    const result = await entities.ProjectAssetExport.filter(query, { sort: '-exported_at', limit: body.record_id ? 2 : 200 });
    const items = Array.isArray(result) ? result : result?.items;
    if (!Array.isArray(items)) return Response.json({ error: 'Document retrieval unavailable.' }, { status: 503 });
    if (!body.record_id) return Response.json({ items, published_fingerprint: version.published_fingerprint || null });
    if (items.length !== 1 || !items[0].file_uri) return Response.json({ error: 'Document file not found.' }, { status: 404 });
    const signed = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
      file_uri: items[0].file_uri, expires_in: 60,
    });
    return Response.json({ signed_url: signed.signed_url });
  } catch (error) {
    return Response.json({ error: 'Document retrieval unavailable.' }, { status: error.status || 503 });
  }
}
