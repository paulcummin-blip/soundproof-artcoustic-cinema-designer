import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { sharedProposalReadScope } from '../../shared/sharedProposalDocuments.js';

const rows = page => Array.isArray(page) ? page : page?.items || [];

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
    const { scope, entities } = await sharedProposalReadScope(base44, user, body);
    if (!scope.viaShared || !body.proposal_id) return Response.json({ error: 'Proposal not found.' }, { status: 404 });
    const proposals = rows(await entities.Proposal.filter({ id: body.proposal_id }, { limit: 2 }));
    if (proposals.length !== 1) return Response.json({ error: 'Proposal not found.' }, { status: 404 });
    const proposal = proposals[0];
    const sections = rows(await entities.ProposalSection.filter({ proposal_id: proposal.id }, { limit: 100 }));
    return Response.json({ proposal, sections });
  } catch (error) {
    return Response.json({ error: 'Proposal could not be read.' }, { status: error.status || 503 });
  }
}
