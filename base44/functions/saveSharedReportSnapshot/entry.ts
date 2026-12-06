import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { resolveDocumentAccess } from '../../shared/controlledDocumentWrite.js';
import { saveSharedReportSnapshot } from '../../shared/saveSharedReportSnapshot.js';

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
    const scope = await resolveDocumentAccess(base44, user, body, true);
    const snapshot = await saveSharedReportSnapshot({ scope, user, body });
    return Response.json({ snapshot });
  } catch (error) {
    return Response.json({ error: error.status ? error.message : 'The report save could not be verified.' }, { status: error.status || 500 });
  }
}
