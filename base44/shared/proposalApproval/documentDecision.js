// PROPOSAL-04. Only the editorial decision changes. All existing evidence,
// writer, publication, private-note and complete-document checks run first.
import {projectPhoto} from './projectPhoto.js';
import {authorizeProposalExport} from '../proposalEdit/proposalExportAuthorization.js';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export async function digest(value){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(canonical(value))));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function documentKey(p,v){
 return digest([p.id,p.project_id,p.account_id,p.title,p.proposal_type,p.version_id,p.selected_version_ids,p.engineering_snapshot,
  p.client_brief,p.metadata,p.photo_layout||'',v.generation_id,v.edit_id,v.image_revision,v.document_sections.map(s=>[s.id,s.section_type,s.title,s.body,s.is_enabled,s.order_index,s.metadata])]);
}
export function decisions(p){
 try{const rows=JSON.parse(p.review_receipts||'[]');return Array.isArray(rows)?rows:[];}catch{return [];}
}
export async function hasDecision(p,v){
 if(!v.valid||!p.review_receipts)return false;
 const key=await documentKey(p,v);
 return decisions(p).at(-1)?.revision===key;
}
export async function alreadyIssued(api,p){
 if(!p?.review_receipts && p?.metadata?.brief_coverage_required===undefined)return false;
 const page=await api.asServiceRole.entities.ProjectAssetExport.filter({project_id:p.project_id,source_record_id:p.id},{fields:['id'],limit:1});
 return (Array.isArray(page)?page:page.items).length>0;
}
export async function verifyCurrent(entities,p,origin){
 const ids=p.selected_version_ids?.length?p.selected_version_ids:[p.version_id];
 const versions=await Promise.all(ids.map(id=>entities.ProjectVersion.get(id)));
 return versions.every((v,i)=>v?.project_id===p.project_id &&
  v.published_fingerprint && v.published_fingerprint===(i===0?p.engineering_snapshot?.identity?.engineeringFingerprint:
  origin?.gpt_input?.evidence_pack?.options?.find(x=>x.facts?.version_id===v.id)?.facts?.fingerprints?.engineering));
}
export function matchPreview(p,v,b){
 return authorizeProposalExport({validation:v,proposal:p,request:{rendered_sections:b.rendered_sections,engineering_snapshot:b.engineering_snapshot}});
}
export function validCrop(x){
 return x&&typeof x==='object'&&[x.x,x.y,x.zoom].every(Number.isFinite)&&x.x>=0&&x.x<=100&&x.y>=0&&x.y<=100&&x.zoom>=1&&x.zoom<=2;
}
export async function decisionAction({api,user,access,p,v,body:b,layer,origin,control=null}){
 const revision=await documentKey(p,v);
 layer.document_revision=revision;
 layer.document_approved=v.valid && decisions(p).at(-1)?.revision===revision;
 layer.photo_layout=p.photo_layout||'';
 layer.document_issued=await alreadyIssued(api,p);
 const fail=(message,status=409)=>Response.json({error:message},{status});
 if(!['save_photo','check_pages','approve_document'].includes(b.action))return null;
 if(!access?.allowed || !access.capabilities?.soundProof || (!control && !access.isMasterAdmin && (!p.account_id||p.account_id!==(access.user?.account_id||access.account?.id))))return fail('Editing access is required.',403);
 const parent=await (control?.entities || api.entities).Project.get(p.project_id);
 if(layer.document_issued || !parent || parent.account_id!==p.account_id || (!control && parent.controlled_save) || ['archived','issued','sent','accepted'].includes(p.status))return fail('This proposal is read-only. Use a new editable revision.',403);
 if(b.revision!==revision)return fail('This proposal changed. Reopen it before continuing.');
 const table=api.asServiceRole.entities.Proposal;
 const condition={id:p.id,account_id:p.account_id,project_id:p.project_id,status:p.status,photo_layout:p.photo_layout===undefined?{$exists:false}:p.photo_layout,review_receipts:p.review_receipts===undefined?{$exists:false}:p.review_receipts};
 if(b.action==='save_photo'){
  if(!/^(cover|slot-[a-zA-Z0-9_-]{1,120})$/.test(b.slot))return fail('Choose a photograph from the proposal.');
  const edits=JSON.parse(p.photo_layout||'{}');
  if(!b.photo)delete edits[b.slot];
  else if(b.photo.removed===true){
    if(b.slot==='cover'||/^slot-(extra|flow)-/.test(b.slot))return fail('Choose a body photograph.');
    edits[b.slot]={removed:true};
  }
  else{
   if(!validCrop(b.photo))return fail('Check the crop.');
   const {id,x,y,zoom,mode,anchor}=b.photo;
   const positioned=mode!==undefined||anchor!==undefined;
   if(positioned && (b.slot==='cover'||!['full','left','right'].includes(mode)||
      typeof anchor!=='string'||!/^[a-z_]{1,64}-[0-9]{1,4}$/.test(anchor)||
      !['system_design_summary','executive_summary','design_philosophy','system_overview','spatial_resolution','dynamic_range','timbre_matching','performance','products','overall_design','conclusion'].includes(anchor.split('-')[0])||
      !v.document_sections.some(s=>s.section_type===anchor.split('-')[0]&&s.is_enabled!==false)))
     return fail('Choose a highlighted paragraph.');
   if(positioned&&Object.entries(edits).some(([k,e])=>k!==b.slot&&e.anchor===anchor))return fail('That paragraph already has a photograph. Choose another.');
   if(b.slot.startsWith('slot-flow-')&&!positioned)return fail('Choose a position.');
   const project=b.photo.source==='project';
   const asset=project && id ? await api.entities.ProposalAsset.get(id) : id?await api.entities.ArtcousticImage.get(id):null;
   if(project&&!projectPhoto(asset,p))return fail('Choose a photograph available for this design.',403);
   if(/^slot-(extra|flow)-/.test(b.slot)&&!asset)return fail('Choose a photograph.');
   if(id && (!asset?.file_url||asset.archived===true))return fail('This image is no longer in the library.');
   edits[b.slot]={...(positioned?{mode,anchor}:{}),id:id||null,url:asset?.file_url||null,x,y,zoom,...(project?{source:"project",caption:asset.artcoustic_label|| (asset.artcoustic_library_id?"Artcoustic imagery (illustrative)":"") }:{})};
  }
  const value=JSON.stringify(edits);
  if(control)await control.saveDecision({photo_layout:value});
  else await table.updateMany(condition,{$set:{photo_layout:value}});
  if((await table.get(p.id))?.photo_layout!==value)return fail('The image choice changed. Reopen and check it.');
  return Response.json({ok:true,layout:edits,revision:await documentKey({...p,photo_layout:value},v)});
 }
 const check=matchPreview(p,v,b);
 if(!check.allowed)return fail(check.reason);
 if(control){await control.verify();await control.current();}
 else if(!(await verifyCurrent(api.entities,p,origin)))return fail('Engineering changed. Create a new revision from the current design.');
 if(b.action==='check_pages')return Response.json({ok:true,revision});
 if(!/^[a-f0-9]{64}$/.test(b.pdf_sha256)||!Number.isSafeInteger(b.pages)||b.pages<1)return fail('Review the finished PDF before approving it.');
 const history=decisions(p);
 if(history.at(-1)?.pdf_sha256===b.pdf_sha256 && history.at(-1)?.pages===b.pages && layer.document_approved)return Response.json({ok:true,revision});
 const receipt={revision,pdf_sha256:b.pdf_sha256,pages:b.pages,approved_by:user.id,approved_at:new Date().toISOString(),generation_id:v.generation_id,edit_id:v.edit_id||null};
 const value=JSON.stringify([...history,receipt]);
 if(control)await control.saveDecision({review_receipts:value});
 else await table.updateMany(condition,{$set:{review_receipts:value}});
 if((await table.get(p.id))?.review_receipts!==value)return fail('Approval was not confirmed. Reopen and check the revision.');
 return Response.json({ok:true,revision});
}
