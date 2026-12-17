import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {resolveAccountAccess} from '../../shared/accountAccessAuthority.js';
import {resolveDocumentAccess} from '../../shared/controlledDocumentWrite.js';
import {approvedSummary, currentBrief, makeBrief, writeFilter, extractInput, extractionRequest, unsafeLine} from '../../shared/clientBrief.js';

const fail=(status,code)=>Response.json({code},{status});
export default async function(req) {
  try {
    const api=createClientFromRequest(req);
    const user=await api.auth.me();
    if(!user) return fail(401,'SIGN_IN');
    const access=await resolveAccountAccess(api,user);
    if(!access?.allowed || !access?.capabilities?.soundProof) return fail(403,'NO_ACCESS');
    const body=await req.json();
    // Pilot only. Never enable provider processing through a browser flag.
    if(body.action==='interpret'){
      if(!access.isMasterAdmin || body.fictional!==true) return fail(403,'PILOT_ONLY');
      if(typeof body.source!=='string'||body.source.length>32000) return fail(400,'SOURCE_LENGTH');
      const clean=extractInput(body.source);
      if(!clean) return fail(400,'NO_CONTEXT');
      const output=await api.integrations.Core.InvokeLLM(extractionRequest(clean,body.existing||{}));
      const additions=approvedSummary(output);
      const review=typeof output.review==='string'&&!unsafeLine(output.review)?output.review.slice(0,900):'';
      return Response.json({additions,review});
    }
    if(!['read','save'].includes(body.action)||typeof body.project_id!=='string'||!body.project_id) return fail(400,'INVALID');
    const saving=body.action==='save';
    const id=body.project_id;
    const own=await api.entities.Project.get(id).catch(()=>null);
    const versionId=body.version_id||own?.active_version_id;
    let project=own, viaShared=false;
    if(!own||own.controlled_save||versionId){
      if(!versionId||typeof versionId!=='string') return fail(403,'NO_ACCESS');
      const scope=await resolveDocumentAccess(api,user,{...body,version_id:versionId},saving);
      project=scope.project;
      viaShared=scope.viaShared;
      if(scope.version.project_id!==id || (scope.version.account_id && project.account_id!==scope.version.account_id)) return fail(403,'NO_ACCESS');
    }
    const account=access.user?.account_id||access.account?.id;
    if(project?.id!==id||!project.account_id||(!viaShared&&!access.isMasterAdmin&&project.account_id!==account)) return fail(403,'NO_ACCESS');
    const current=currentBrief(project);
    if(!saving) return Response.json(current);
    if(current.revision!==body.revision) return fail(409,'STALE');
    const summary=approvedSummary(body.summary);
    if(JSON.stringify(current.summary)===JSON.stringify(summary)) return Response.json(current);
    const record=makeBrief(summary);
    const table=api.asServiceRole.entities.Project;
    // Scope has verified the project and any active editing lease. A revision
    // change (including a competing first write) must never overwrite another edit.
    if(viaShared) await resolveDocumentAccess(api,user,{...body,version_id:versionId},true);
    await table.updateMany(writeFilter(project),{$set:record});
    const stored=await table.get(id);
    if(stored?.approved_client_brief!==record.approved_client_brief) return fail(409,'STALE');
    return Response.json(currentBrief(stored));
  }catch(e){
    // Do not copy request, provider details, exception text or source into telemetry.
    if(e?.status===403||e?.status===404) return fail(403,'NO_ACCESS');
    if(e?.status===409) return fail(409,'STALE');
    // A rejected brief names only the heading and a fixed reason code, never the text.
    if(e?.message==='INVALID') return Response.json({code:'BRIEF_UNAVAILABLE',field:e.field,reason:e.reason},{status:400});
    return fail(503,'BRIEF_UNAVAILABLE');
  }
}