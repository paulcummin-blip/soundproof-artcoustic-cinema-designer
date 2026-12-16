import { verifyIssuedHistory } from '../../shared/issuedHistory.js';
import { upstreamFailure } from '../../shared/sharePilotDiagnostics.js';
import { sharedReadiness } from '../../shared/sharedProposalReadiness.js';
import { readIssuedDocumentRecords, signIssuedDocumentRecord } from '../../shared/issuedDocumentRead.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { waitUntil } from 'base44:runtime';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { resolveDocumentAccess } from '../../shared/controlledDocumentWrite.js';
import { reportDocumentRetrievalFailure } from '../../shared/systemHealth/documentRetrievalIncident.js';

export default async function (request) {
  let base44 = null;
  let user = null;
  let scope = null;
  let body = {};
  try {
    base44 = createClientFromRequest(request);
    user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorised' }, { status: 401 });
    const access = await resolveAccountAccess(base44, user);
    if (!access?.allowed || access.capabilities?.soundProof !== true) {
      return Response.json({ error: 'Sound Proof access is required.' }, { status: 403 });
    }
    // A malformed request is the caller's fault, not a retrieval failure.
    body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return Response.json({ error: 'Invalid request.' }, { status: 400 });
    scope = await resolveDocumentAccess(base44, user, body, false, { distinguishReadFailure: true });
    if (body.purpose === 'proposal_readiness' && !body.record_id) {
      return Response.json(await sharedReadiness(scope,
        () => resolveDocumentAccess(base44,user,body,false,{ distinguishReadFailure:true }),
        globalThis.Deno?.env.get('SOUND_PROOF_SHARED_EDITING_ENABLED')));
    }
    // Check earlier editions together. This path never signs or regenerates a PDF.
    if (body.purpose === 'issued_history' && !body.record_id) {
      const items = await readIssuedDocumentRecords(scope);
      const history = await verifyIssuedHistory(base44.asServiceRole, scope, items);
      const fresh = await resolveDocumentAccess(base44, user, body, false, { distinguishReadFailure: true });
      if (fresh.project.id !== scope.project.id || fresh.project.account_id !== scope.project.account_id ||
          fresh.version.id !== scope.version.id || fresh.version.updated_date !== scope.version.updated_date ||
          fresh.version.published_fingerprint !== scope.version.published_fingerprint) {
        return Response.json({ error: 'Design changed during verification.' }, { status: 409 });
      }
      return Response.json({ history, published_fingerprint: fresh.version.published_fingerprint });
    }
    const result = body.record_id
      ? await signIssuedDocumentRecord(base44.asServiceRole, scope, body.record_id, {withReceipt:true})
      : { items: await readIssuedDocumentRecords(scope), published_fingerprint: scope.version.published_fingerprint || null };
    if (scope.viaShared) await resolveDocumentAccess(base44, user, body, false, { distinguishReadFailure: true });
    return Response.json(result);
  } catch (error) {
    // System Health: only a genuine inability to retrieve is reported (see the policy).
    // Access restrictions and ordinary missing documents are expected and never recorded.
    if (base44 && user) {
      waitUntil(reportDocumentRetrievalFailure(base44, { error, user, scope, operation: 'readIssuedProjectDocuments', body: body || {} }).catch(() => {}));
    }
    const upstream = Number(error.upstream_status ?? error.response?.status ?? error.status);
    const stage = error.stage==='access'?'access':body?.record_id?'sign':body?.purpose==='proposal_readiness'?'readiness':'list';
    const upstream_status = Number.isInteger(upstream) && upstream>=400 && upstream<=599 && (error.upstream_status || error.response?.status || upstream===429) ? upstream : null;
    console.warn('document_read', {stage,upstream_status});
    const hint = error.retry_after ?? upstreamFailure(error).retry_after;
    return Response.json({ error: 'Document retrieval unavailable.',stage,upstream_status,
      ...(upstream_status === 429 ? {rate_limited:true, retry_after:hint} : {}),
    }, { status: error.status || 503 });
  }
}