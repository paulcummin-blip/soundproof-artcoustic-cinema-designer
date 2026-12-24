// Internal persistence only. The one client route is documentTranslation, which reads the
// accepted English itself and refuses page text that does not carry it.
// Callers pass a frozen accepted document from the authorised project reader.
// The existing English document is never written through this interface.
import {MASTER,DOCUMENTS,locale} from './policy.js';

function required(value){
  if(typeof value!=='string'||!value.trim())throw Error('Missing identity');
  return value;
}
function textMap(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||!Object.keys(value).length||
    Object.entries(value).some(([k,v])=>!k.trim()||typeof v!=='string'))throw Error('Invalid text');
  return {...value};
}
function target(tag){
  const value=locale(tag);
  if(value===MASTER)throw Error('Original is immutable');
  return value;
}
function documentKey(master,tag){
  if(master?.locale!==MASTER||master.accepted!==true||!DOCUMENTS.includes(master.type))throw Error('Accepted English master required');
  return {account_id:required(master.accountId),project_id:required(master.projectId),document_id:required(master.id),
    document_type:master.type,master_locale:MASTER,master_revision:required(master.revision),locale:target(tag)};
}
export async function recordTerminology(store,access,tag,terms){
  if(!access?.allowed||!access.isMasterAdmin)throw Error('Forbidden');
  const values=textMap(terms);
  if(Object.values(values).some(t=>!t.trim()))throw Error('Empty term');
  return store.AdiTerminologyRevision.create({locale:target(tag),revision:crypto.randomUUID(),terms:values,actor_id:required(access.user.id)});
}
export async function readTerminology(store,tag){
  const [row]=await store.AdiTerminologyRevision.filter({locale:target(tag)},'-created_date',1);
  return row||null;
}
export async function saveTranslationDraft(store,master,tag,sections,actorId){
  const key=documentKey(master,tag);
  const english=textMap(master.sections),copy=textMap(sections);
  if(Object.keys(english).length!==Object.keys(copy).length||Object.keys(english).some(k=>
    !Object.hasOwn(copy,k)||Boolean(english[k].trim())!==Boolean(copy[k].trim())))throw Error('Section mismatch');
  const glossary=await readTerminology(store,key.locale);
  return store.AdiTranslationRevision.create({...key,glossary_revision:glossary?.revision||'none',sections:copy,
    actor_id:required(actorId),status:'draft'});
}
// ADI-INT-02. Every revision is a new record: nothing here updates or deletes one. The
// English it was made from is stored beside it, so the original stays readable even after
// the live document moves on.
export async function saveTranslationRevision(store,master,tag,{sections,status,actorId,glossaryRevision,...record}){
  const key=documentKey(master,tag);
  const english=textMap(master.sections),copy=textMap(sections);
  if(!['draft','approved'].includes(status))throw Error('Invalid status');
  if(Object.keys(english).sort().join()!==Object.keys(copy).sort().join())throw Error('Section mismatch');
  return store.AdiTranslationRevision.create({...key,...record,glossary_revision:required(glossaryRevision),
    sections:copy,master_sections:english,actor_id:required(actorId),status});
}
/** A finished batch of a translation in progress. Kept apart from the document's own revisions. */
export const partId=(master,index)=>`${required(master.id)}:part:${index}`;
export async function saveTranslationPart(store,master,tag,{index,sections,actorId,glossaryRevision,...record}){
  return store.AdiTranslationRevision.create({...documentKey(master,tag),...record,document_id:partId(master,index),
    glossary_revision:required(glossaryRevision),sections:textMap(sections),actor_id:required(actorId),status:'part'});
}
export async function readTranslationParts(store,master,tag,glossaryRevision,count){
  const rows=await store.AdiTranslationRevision.filter({...documentKey(master,tag),status:'part',glossary_revision:glossaryRevision,
    document_id:{$in:Array.from({length:count},(_,i)=>partId(master,i))}},'-created_date',200);
  return Array.from({length:count},(_,i)=>rows.find(row=>row.document_id===partId(master,i))||null);
}
export async function readApprovedTranslation(store,master,tag){
  const [row]=await store.AdiTranslationRevision.filter({...documentKey(master,tag),status:'approved'},'-created_date',1);
  return row||null;
}
/** The document's revisions in one language, across every English revision it has had. */
export async function readTranslationHistory(store,master,tag,id){
  const {account_id,project_id,document_id,document_type,locale:tagKey}=documentKey(master,tag);
  const key={account_id,project_id,document_id,document_type,locale:tagKey};
  const result = await (id?store.AdiTranslationRevision.filter({...key,id:required(id)},'-created_date',1)
    :store.AdiTranslationRevision.filter(key,{sort:'-created_date',limit:30,fields:['id','status','master_revision','actor_name','created_date']}));
  // The options overload returns a cursor page. The positional overload returns rows.
  const rows = Array.isArray(result) ? result : result?.items;
  if (!Array.isArray(rows)) throw Error('Translation history unavailable');
  return rows;
}
export async function readTranslation(store,master,tag){
  const key=documentKey(master,tag);
  const [row]=await store.AdiTranslationRevision.filter(key,'-created_date',1);
  if(!row)return null;
  const glossary=await readTerminology(store,key.locale);
  return {row,terminologyChanged:row.glossary_revision!==(glossary?.revision||'none')};
}