import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { waitUntil } from 'base44:runtime';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { draftSummaries } from '../../shared/sharedProposalDrafts.js';
import { sharedProposalReadScope } from '../../shared/sharedProposalDocuments.js';
import { reportDocumentRetrievalFailure } from '../../shared/systemHealth/documentRetrievalIncident.js';

const rows = page => Array.isArray(page) ? page : page?.items || [];

export default async function (request) {
  let base44 = null;
  let user = null;
  let scope = null;
  let body = {};
  // System Health: a proposal that cannot be found is expected (it may have been deleted).
  // A proposal id that matches more than one stored record exists but cannot be served, which
  // is authoritative evidence of a retrieval fault.
  const reportNotFound = (documentExists) => {
    waitUntil(reportDocumentRetrievalFailure(base44, {
      error: { status: 404 }, user, scope, operation: 'readSharedProposalDocument', body, documentExists,
    }).catch(() => {}));
  };
  try {
    base44 = createClientFromRequest(request);
    user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorised' }, { status: 401 });
    const access = await resolveAccountAccess(base44, user);
    if (!access?.allowed || access.capabilities?.soundProof !== true) {
      return Response.json({ error: 'Sound Proof access is required.' }, { status: 403 });
    }
    body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return Response.json({ error: 'Invalid request.' }, { status: 400 });
    const resolved = await sharedProposalReadScope(base44, user, body);
    scope = resolved.scope;
    const { entities } = resolved;
    if (body.action==='list_drafts' && scope.viaShared && !body.proposal_id) {
      const page=await entities.Proposal.filter({status:{$in:['generated','edited','reviewed','approved']}},
        {sort:'-updated_date',limit:100});
      const drafts=draftSummaries(Array.isArray(page)?page:page?.items,scope);
      const fresh=(await sharedProposalReadScope(base44,user,body)).scope;
      if (!fresh.viaShared || fresh.shared.grant.id!==scope.shared.grant.id ||
          fresh.shared.grant.generation!==scope.shared.grant.generation ||
          fresh.project.account_id!==scope.project.account_id || fresh.version.id!==scope.version.id)
        return Response.json({error:'Draft access changed.'},{status:403});
      return Response.json({drafts});
    }
    if (!scope.viaShared || !body.proposal_id) return Response.json({ error: 'Proposal not found.' }, { status: 404 });
    const proposals = rows(await entities.Proposal.filter({ id: body.proposal_id }, { limit: 2 }));
    if (proposals.length !== 1) {
      if (proposals.length > 1) reportNotFound(true);
      return Response.json({ error: 'Proposal not found.' }, { status: 404 });
    }
    const proposal = proposals[0];
    const sections = rows(await entities.ProposalSection.filter({ proposal_id: proposal.id }, { limit: 100 }));
    // Shared readers see the proposal itself, never the originating dealer's
    // private working notes or the identity on the approval receipt.
    const {review_receipts, dealer_notes, ...visible}=proposal;
    return Response.json({ proposal:visible, sections:sections.map(({dealer_notes,...section})=>section) });
  } catch (error) {
    if (base44 && user) {
      waitUntil(reportDocumentRetrievalFailure(base44, { error, user, scope, operation: 'readSharedProposalDocument', body: body || {} }).catch(() => {}));
    }
    return Response.json({ error: 'Proposal could not be read.' }, { status: error.status || 503 });
  }
}