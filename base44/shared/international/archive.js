// Internal persistence only. No client route accepts a master, an approval or a translation.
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
export async function readTranslation(store,master,tag){
  const key=documentKey(master,tag);
  const [row]=await store.AdiTranslationRevision.filter(key,'-created_date',1);
  if(!row)return null;
  const glossary=await readTerminology(store,key.locale);
  return {row,terminologyChanged:row.glossary_revision!==(glossary?.revision||'none')};
}
