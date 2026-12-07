import { readIssuedDocumentRecords, signIssuedDocumentRecord } from '../../shared/issuedDocumentRead.js';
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
    const scope = await resolveDocumentAccess(base44, user, body, false, { distinguishReadFailure: true });
    const result = body.record_id
      ? { signed_url: await signIssuedDocumentRecord(base44.asServiceRole, scope, body.record_id) }
      : { items: await readIssuedDocumentRecords(scope), published_fingerprint: scope.version.published_fingerprint || null };
    if (scope.viaShared) await resolveDocumentAccess(base44, user, body, false, { distinguishReadFailure: true });
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: 'Document retrieval unavailable.' }, { status: error.status || 503 });
  }
}
