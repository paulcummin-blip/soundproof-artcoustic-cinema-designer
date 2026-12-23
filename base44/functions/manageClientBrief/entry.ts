import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {resolveAccountAccess} from '../../shared/accountAccessAuthority.js';
import {resolveDocumentAccess} from '../../shared/controlledDocumentWrite.js';
import {approvedSummary, currentBrief, makeBrief, writeFilter} from '../../shared/clientBrief.js';
import {prepareCorrespondenceForAi, preparationRequest, interpretPreparation} from '../../shared/projectBriefPreparation.js';
import {CORRESPONDENCE_LIMIT, INSTALLER_COMMENTS_LIMIT, storeCorrespondenceResponse, readCorrespondence, decideInstallerCommentsWrite} from '../../shared/projectCorrespondence.js';

import {readBriefFile} from '../../shared/briefVisualContext.js';

const fail=(status,code)=>Response.json({code},{status});
const ACTIONS=['read','save','read_correspondence','save_correspondence','save_installer_comments'];
const WRITES=['save','save_correspondence','save_installer_comments'];
// The approved brief and the installer's own comments, as the project team reads them.
const view=(project)=>({...currentBrief(project),installer_comments:typeof project?.installer_comments==='string'?project.installer_comments:''});
export default async function(req) {
  try {
    const api=createClientFromRequest(req);
    const user=await api.auth.me();
    if(!user) return fail(401,'SIGN_IN');
    const access=await resolveAccountAccess(api,user);
    if(!access?.allowed || !access?.capabilities?.soundProof) return fail(403,'NO_ACCESS');
    const body=await req.json();
    // BRIEF-02. Any signed-in dealer with Sound Proof access may ask ADI to prepare a
    // brief from correspondence they hold. The request names no project and touches no
    // stored data: the text is sent as evidence only and the result is returned to the
    // dealer for review. Nothing is written until the dealer creates or saves a project.
    if(body.action==='read_brief_file'){
      try {
        const note=await readBriefFile(body,Deno.env.get('OPENAI_API_KEY'));
        return Response.json({note});
      } catch {return fail(422,'FILE_UNREADABLE');}
    }
    if(body.action==='interpret'){
      if(typeof body.source!=='string'||body.source.length>CORRESPONDENCE_LIMIT) return fail(400,'SOURCE_LENGTH');
      const clean=prepareCorrespondenceForAi(body.source);
      if(!clean) return fail(400,'NO_CONTEXT');
      const output=await api.integrations.Core.InvokeLLM(preparationRequest({source:clean,existing:body.existing,known:body.known_dimensions}));
      return Response.json(interpretPreparation({output,source:clean}));
    }
    if(!ACTIONS.includes(body.action)||typeof body.project_id!=='string'||!body.project_id) return fail(400,'INVALID');
    const saving=WRITES.includes(body.action);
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
    const table=api.asServiceRole.entities.Project;
    // The original correspondence lives in its own service-only record. It is reached
    // only here, after the same project, account and shared-editing checks as the brief.
    if(body.action==='read_correspondence'){
      const records=await readCorrespondence(api.asServiceRole.entities.ProjectCorrespondence,{projectId:id,accountId:project.account_id});
      return Response.json({records});
    }
    if(body.action==='save_correspondence'){
      // Completes the correspondence of a project that already exists. Idempotent: an
      // initial record that is already stored is kept, so a retry never writes a second copy.
      if(typeof body.text!=='string'||body.text.length>CORRESPONDENCE_LIMIT) return fail(400,'INVALID');
      if(viaShared) await resolveDocumentAccess(api,user,{...body,version_id:versionId},true);
      // The answer carries the fingerprint of what is stored, so the browser can confirm
      // the record is the text it submitted. A different existing record is refused (409).
      const result=await storeCorrespondenceResponse(api.asServiceRole.entities.ProjectCorrespondence,{
        projectId:id,accountId:project.account_id,text:body.text,createdByName:project.created_by_name||user.full_name||null});
      return Response.json(result.body,{status:result.http});
    }
    if(body.action==='save_installer_comments'){
      const text=typeof body.installer_comments==='string'?body.installer_comments.trim():null;
      if(text===null||text.length>INSTALLER_COMMENTS_LIMIT) return fail(400,'INVALID');
      if(viaShared) await resolveDocumentAccess(api,user,{...body,version_id:versionId},true);
      // A save that names the text it started from never overwrites a newer change, and a
      // retry of a save that already committed is answered without writing a second time.
      const decision=decideInstallerCommentsWrite({current:project.installer_comments,expected:body.expected_installer_comments,text});
      if(decision==='STALE') return fail(409,'STALE');
      if(decision==='ALREADY_SAVED') return Response.json(view(project));
      await table.updateMany({id:project.id,account_id:project.account_id,controlled_save:project.controlled_save ?? {$exists:false}},{$set:{installer_comments:text}});
      const stored=await table.get(id);
      if((stored?.installer_comments||'')!==text) return fail(409,'STALE');
      return Response.json(view(stored));
    }
    const current=currentBrief(project);
    if(!saving) return Response.json(view(project));
    if(current.revision!==body.revision) return fail(409,'STALE');
    const summary=approvedSummary(body.summary);
    if(JSON.stringify(current.summary)===JSON.stringify(summary)) return Response.json(view(project));
    const record=makeBrief(summary);
    // Scope has verified the project and any active editing lease. A revision
    // change (including a competing first write) must never overwrite another edit.
    if(viaShared) await resolveDocumentAccess(api,user,{...body,version_id:versionId},true);
    await table.updateMany(writeFilter(project),{$set:record});
    const stored=await table.get(id);
    if(stored?.approved_client_brief!==record.approved_client_brief) return fail(409,'STALE');
    return Response.json(view(stored));
  }catch(e){
    // Do not copy request, provider details, exception text or source into telemetry.
    if(e?.status===403||e?.status===404) return fail(403,'NO_ACCESS');
    if(e?.status===409) return fail(409,'STALE');
    // A rejected brief names only the heading and a fixed reason code, never the text.
    if(e?.message==='INVALID') return Response.json({code:'BRIEF_UNAVAILABLE',field:e.field,reason:e.reason},{status:400});
    return fail(503,'BRIEF_UNAVAILABLE');
  }
}