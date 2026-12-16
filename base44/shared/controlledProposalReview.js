import {readSharedGeneration} from './proposalGeneration/proposalGenerationEntity.js';
import {documentError,resolveDocumentAccess,writeSharedDocument} from './controlledDocumentWrite.js';
import {requireReportPublication} from './saveSharedReportSnapshot.js';
import {alreadyIssued} from './proposalApproval/documentDecision.js';

const rows = page=>Array.isArray(page)?page:page?.items;
const blocked = ()=>documentError(403,'This proposal is read-only.');
const changed = ()=>documentError(409,'The saved proposal changed. Reopen it before continuing.');

// Only the review surface of a single controlled draft. Loading an issued
// document remains a separate, read-only Library operation.
export async function controlledReview(api,user,access,body) {
  if(body.shared!==true)return null;
  if(!access?.allowed||!access.capabilities?.soundProof||body.draft_proposal_id||
    ![body.project_id,body.version_id,body.proposal_id].every(x=>typeof x==='string' && !!x.trim()))throw blocked();
  const scope=await resolveDocumentAccess(api,user,body,true);
  const {project,version,entities:db,shared}=scope;
  if(!scope.viaShared || !project.account_id || version.account_id!==project.account_id ||
    version.project_id!==project.id || !shared?.grant?.active)throw blocked();
  const key={project_id:project.id,version_id:version.id,account_id:project.account_id};
  const id=body.proposal_id;
  const found=rows(await db.Proposal.filter({...key,id},'-updated_date',2));
  if(found?.length!==1)throw blocked();
  const p=found[0];
  const selected=p.selected_version_ids?.length?p.selected_version_ids:[p.version_id];
  if(p.id!==id||Object.keys(key).some(k=>p[k]!==key[k])||selected.length!==1||selected[0]!==version.id||
    p.metadata?.brief_coverage_required===undefined||!['single','system_summary'].includes(p.proposal_type)||
    ['archived','sent','accepted','issued'].includes(p.status))throw blocked();

  const current = async()=>{
    const fresh=await resolveDocumentAccess(api,user,body,true);
    if(!fresh.viaShared||fresh.shared.grant.id!==shared.grant.id||
        fresh.shared.grant.generation!==shared.grant.generation||
        fresh.project.account_id!==project.account_id || fresh.project.updated_date!==project.updated_date ||
        fresh.version.updated_date!==version.updated_date || fresh.version.published_fingerprint!==version.published_fingerprint)throw changed();
    return fresh;
  };
  const fingerprint=p.engineering_snapshot?.identity?.engineeringFingerprint;
  async function verify(){
    if(!fingerprint || fingerprint!==version.published_fingerprint)throw changed();
    await requireReportPublication(scope,fingerprint);
    checked=true;
  }
  const sections=new Map();
  const child=entity=>({filter:async(query,opts)=>{
    const page=await db[entity].filter({...query,...key,proposal_id:id},opts);
    const records=rows(page);
    if(!Array.isArray(records)||records.some(row=>row.proposal_id!==id || Object.keys(key).some(k=>row[k]!==key[k])))throw blocked();
    if(entity==='ProposalSection') for(const row of records)sections.set(row.id,row);
    if(entity==='ProposalGeneration') {
      const result=records.map(readSharedGeneration);
      return Array.isArray(page)?result:{...page,items:result};
    }
    return page;
  }});
  let checked=false;
  async function save(entity,record,previous){
    if(!checked){await verify();checked=true;}
    const fresh=await current();
    if(await alreadyIssued(api,p))throw blocked();
    return writeSharedDocument({scope:fresh,user,body:{editing_session:body.editing_session,editing_fence:body.editing_fence},
      entity,record,previous,type:entity==='Proposal'?{}:{proposal_id:id}});
  }
  const entities={
    Project:{get:async x=>x===project.id?project:null},
    Proposal:{get:async x=>x===id?p:null,update:(x,patch)=>{
      if(x!==id)throw blocked();
      return save('Proposal',patch,p);
    }},
    ProposalGeneration:child('ProposalGeneration'),
    ProposalEdit:{...child('ProposalEdit'),create:record=>{
      if(record.proposal_id!==id||record.generation_id!==body.generation_id)throw blocked();
      return save('ProposalEdit',record,null);
    }},
    ProposalSection:{...child('ProposalSection'),update:(x,patch)=>{
      const previous=sections.get(x);
      if(!previous)throw blocked();
      return save('ProposalSection',patch,previous);
    }},
    ProposalAsset:{filter:(_query,opts)=>db.ProposalAsset.filter({project_id:project.id,account_id:project.account_id},opts)}
  };
  return {entities,current,verify,proposal:p,saveDecision:patch=>save('Proposal',patch,p)};
}

// No audit rows, writer input, approvals, private notes or acting identities.
export function reviewFields(layer){
  const v=layer.document_validation;
  return {proposal_id:layer.proposal_id,document_revision:layer.document_revision,
    document_approved:layer.document_approved,document_issued:layer.document_issued,
    photo_layout:layer.photo_layout,original_paragraphs:layer.original_paragraphs,
    generation:{generation_id:v.generation_id},
    fields:(layer.fields||[]).map(({section,title,text})=>({section,title,text})),
    document_validation:{valid:v.valid,blocked_reason:v.blocked_reason,options_text:v.options_text,
      document_sections:(v.document_sections||[]).map(({id,section_type,title,body,is_enabled,order_index,metadata})=>
        ({id,section_type,title,body,is_enabled,order_index,metadata}))}};
}
