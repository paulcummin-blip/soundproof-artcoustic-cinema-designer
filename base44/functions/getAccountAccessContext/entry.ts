import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { upstreamFailure, createDiagnosticThrottle } from '../../shared/sharePilotDiagnostics.js';
import { resolveAccountAccess, RS_VERIFICATION_UNAVAILABLE } from '../../shared/accountAccessAuthority.js';
import { recordAuthIncident, recordAccessDenialDiagnostic, safeAuthCorrelation, expectedAuthFailure } from '../../shared/systemHealth/authIncident.js';
import { recordServerJourneyOutcome } from '../../shared/systemHealth/accessJourney.js';
import { waitUntil } from 'base44:runtime';

const logThrottle = createDiagnosticThrottle();
const readStages = new Set(['authoritative_user_read', 'account_lookup']);

// Correlate verified-session failures without exposing account authority to the browser.
export default async function(req) {
  let base44, sessionUser, correlationId, stage='authenticated_session', journey={};
  try {
    base44=createClientFromRequest(req);
    const body=await req.json().catch(()=>({}));
    correlationId=safeAuthCorrelation(body.correlation_id);
    // Only the first start of a browser tab (or a retry after a failure) asks for a journey record; routine
    // revalidation never does, so it adds no System Health writes.
    journey={enabled:body.journey===true,entry_type:body.entry_type,prior_login_redirects:body.prior_login_redirects,
      activation_attempted:body.activation_attempted===true,frontend_build_id:body.frontend_build_id,runtime_environment:body.runtime_environment};
    sessionUser=await base44.auth.me();
    if(!sessionUser) return Response.json({allowed:false,reason:'UNAUTHENTICATED',correlation_id:correlationId},{status:401});
    stage='resolveAccountAccess';
    const resolved=await resolveAccountAccess(base44,sessionUser,{onStage:value=>{stage=value;}});
    // The diagnostic detail is for the protected System Health record only; it is never sent to the browser.
    const {diagnostic:_diagnostic,...context}=resolved;
    if(context.allowed) {
      return Response.json({...context,correlation_id:correlationId},{status:200,headers:{'cache-control':'no-store'}});
    }
    // Every denial that shows a support reference first stores a diagnostic that the reference names.
    // Recording never throws and never alters the decision.
    const recorded=await recordAccessDenialDiagnostic(base44,{user:sessionUser,context:resolved,stage,correlationId});
    const unavailable=context.reason===RS_VERIFICATION_UNAVAILABLE;
    const denialStatus=unavailable?503:context.reason==='ACCOUNT_SUSPENDED'?423:403;
    // The attempt record is written after the response is on its way; it never delays or alters the decision.
    waitUntil(recordServerJourneyOutcome(base44,{user:sessionUser,reason:context.reason,stage:resolved.diagnostic?.stage||stage,
      correlationId,incidentReference:recorded?.reference||null,accountId:context.account?.id||null,httpStatus:denialStatus,
      approvalOutcome:resolved.diagnostic?.rs?.outcome||null,journey}).catch(()=>{}));
    return Response.json({
      ...context,correlation_id:correlationId,incident_reference:recorded?.reference||null,
      ...(unavailable?{retryable:true,message:'We have identified your sign-in but could not complete your account verification. Please try again.'}:{}),
    },{
      // 503 = temporary and retryable; 403/423 = a confirmed refusal. Access is withheld in every case.
      status:denialStatus,
      headers:{'cache-control':'no-store'},
    });
  } catch(error) {
    const status=Number(error?.response?.status||error?.status||0);
    if(stage==='authenticated_session' && [401,403].includes(status)) {
      return Response.json({allowed:false,reason:'UNAUTHENTICATED',correlation_id:correlationId},{status:401});
    }
    const upstream = upstreamFailure(error);
    if (upstream.upstream_status === 429) {
      const retryAfter = upstream.retry_after;
      const verifiedRead = readStages.has(stage);
      if (logThrottle(`account-limit|${sessionUser?.id}|${stage}`)) {
        console.warn(JSON.stringify({ event: 'account_access_rate_limit', correlation_id: correlationId, stage, ...upstream }));
      }
      waitUntil(recordServerJourneyOutcome(base44, { user: sessionUser, reason: 'ACCESS_CONTEXT_FAILED', stage, correlationId,
        httpStatus: verifiedRead ? 503 : 500, journey }).catch(() => {}));
      return Response.json({
        allowed: false, reason: 'ACCESS_CONTEXT_FAILED', correlation_id: correlationId,
        rate_limited: true,
        ...(retryAfter != null ? { retry_after: retryAfter } : {}),
        ...(verifiedRead ? { rate_limit_scope: 'account_access_reads' } : {}),
        message: 'Sound Proof could not complete the account check. Please retry.',
      }, { status: verifiedRead ? 503 : 500, headers: {
        'cache-control': 'no-store', ...(retryAfter != null ? { 'Retry-After': retryAfter } : {}),
      } });
    }
    const reason=error?.message==='ACCOUNT_OPERATION_BUSY'?'ACCOUNT_OPERATION_BUSY':'ACCESS_CONTEXT_FAILED';
    const incident=reason==='ACCOUNT_OPERATION_BUSY'||expectedAuthFailure(error)?null:
      await recordAuthIncident(base44,{user:sessionUser,stage,correlationId,error});
    waitUntil(recordServerJourneyOutcome(base44,{user:sessionUser,reason:reason==='ACCOUNT_OPERATION_BUSY'?reason:'ACCESS_CONTEXT_FAILED',stage,
      correlationId,incidentReference:incident?.reference||null,httpStatus:reason==='ACCOUNT_OPERATION_BUSY'?409:500,journey}).catch(()=>{}));
    console.error(JSON.stringify({event:'account_access_failed',correlation_id:correlationId,stage,reason}));
    return Response.json({
      allowed:false,reason,stage,correlation_id:correlationId,
      incident_reference:incident?.reference||null,
      message:reason==='ACCOUNT_OPERATION_BUSY'?'Another account operation is completing. Please retry.':'Sound Proof could not complete the account check. Please retry or quote the support reference.',
    },{status:reason==='ACCOUNT_OPERATION_BUSY'?409:500,headers:{'cache-control':'no-store'}});
  }
}