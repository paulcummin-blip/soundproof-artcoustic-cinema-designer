// Only the fixed English catalogue supplies writer input. Browser text can only
// select an existing entry. No customer record is ever a source of translations.
import { STANDARD_ENGLISH } from './standardEnglish.js';
import { digest, TranslationError } from './documentSource.js';
import { validateTranslation } from './validateTranslation.js';
import { translateBatch, reviewTranslations, TRANSLATION_PROMPT_VERSION } from './translationWriter.js';
import { normaliseTypography } from './languages.js';
import { estimateDocumentSpend, referenceFx } from '../../guardian/documentSpend.js';
import { outputAllowance } from '../../guardian/documentBudget.js';

const fail = (message,status=409)=>{throw new TranslationError(status,message)};
const sameContext = new Set(['Professional Home Cinema Engineering','About Sound Proof','Project','Reference','Dynamic Range','Spatial Resolution','Timbre Matching','Seating position','Room dimensions','Front Elevation','Room plan']);
const excluded = /^(?:⚠|Achieved$|Assumed$|FAIL$|Yes$|No$|FC and SUB$|Early reflections have not|Target basis:|TARGET BASIS:|Graded on the minimum|Does not achieve|The selected|Level \d for )/;
const fixed = new Map([...STANDARD_ENGLISH].filter(s=>!excluded.test(s)).map(s=>[s,s]));
// Finite caption vocabulary only. Never interpolate a value from project input.
for(let n=1;n<=21;n++){
  const name='RP22 Parameter '+n; fixed.set(name,name);
  if(n<=12)for(let seat=1;seat<=20;seat++){
    const caption='Row '+n+' - Seat '+seat;
    fixed.set(caption,caption);
  }
  if(n<=12)for(const label of ['Row ','Seat ','ROW ']){
    const text=label+n;fixed.set(text,text);
  }
}
const contextFor=(type,english)=>sameContext.has(english)?'common':type;
const keyFor=(type,english)=>digest(['sound-proof-print-v1',contextFor(type,english),'en-GB',english]);
const scopeOf=(locale,revision)=>digest(['shared-copy-v1',locale,revision]);
const invalid=(english,text,locale,terms)=> typeof text!=='string'||!text.trim()||
  /(?:@|https?:|www\.|[\r\n]|[\u0000-\u001f])/i.test(text)||
  validateTranslation({english,text,locale,terms,identities:[]}).length>0;
const rowsOf=page=>{
  const rows=Array.isArray(page)?page:page?.items;
  if(!Array.isArray(rows)||page?.hasMore||page?.nextCursor||rows.length>=500)
    fail('The complete language history could not be checked. No further translation was requested.');
  return rows;
};
export async function libraryHistory(store,locale,revision){
  const scope=await scopeOf(locale,revision);
  const rows=rowsOf(await store.AdiLanguageBatch.filter({scope},'-created_date',500));
  const current=new Map();
  let total=0, unknown=false;
  for(const row of rows){
    if(row.locale!==locale||row.scope!==scope||row.glossary!==revision||!row.id)fail('Unexpected language record.');
    if(Number.isFinite(row.pence)) total+=row.pence;
    else unknown=true;
    for(const [key,text] of Object.entries(row.entries||{})){
      if(!current.has(key)) current.set(key,{id:row.id,text});
    }
  }
  return {current,scope,total:unknown?null:Math.round(total*100)/100};
}

// Never look up another account. Match against the in-memory English constants,
// substitute only an exact, checked copy and leave all other wording private.
export async function libraryPlan({store,locale,revision,terms,type,items,identities=[],history}){
  const past=history||await libraryHistory(store,locale,revision);
  const unique=new Map(), matches={}, links={}, missing=new Map();
  for(const item of items){
    const english=fixed.get(item.english);
    if(!english||identities.some(name=>name&&english.includes(name)))continue;
    const key=await keyFor(type,english);
    const existing=past.current.get(key);
    const valid=existing&&!invalid(english,existing.text,locale,terms);
    if(valid){
      matches[item.id]=existing.text;
      links[item.id]={key,batch:existing.id};
    }else missing.set(key,{key,english});
    unique.set(key,{key,english,text:valid?existing.text:'',version:existing?.id||null});
  }
  return {matches,links,missing:[...missing.values()],entries:[...unique.values()],total:past.total};
}

export async function assertReferences({store,locale,revision,links,master,terms}){
  if(!links||!Object.keys(links).length)return;
  const {current}=await libraryHistory(store,locale,revision);
  for(const [id,link] of Object.entries(links)){
    const english=fixed.get(master.sections[id]);
    const live=current.get(link.key);
    if(!english||!live||live.id!==link.batch||link.key!==await keyFor(master.type,english)||invalid(english,live.text,locale,terms))
      fail('Standard wording has changed. Refresh this translation before creating a new PDF.');
  }
}

// One short-lived reservation per locale and terminology revision also covers
// overlapping groups of passages. Re-read after acquisition before paying.
export async function writeLibrary({store,locale,revision,terms,type,keys,makeWriter,replace}){
  const scope=await scopeOf(locale,revision);
  const query={document_key:'language-'+scope,active:true};
  const holds=store.DocumentCostHold;
  const held=await holds.create(query);
  if(!held?.id)fail('Language preparation is unavailable.');
  let release=true;
  try{
    const active=rowsOf(await holds.filter(query,'created_date',500));
    if(active.length!==1||active[0].id!==held.id)
      fail('This language is being prepared. Reopen the translation to check progress.');
    const past=await libraryHistory(store,locale,revision);
    const pending=[];
    for(const {key,english} of keys){
      if(!fixed.has(english)||key!==await keyFor(type,english))fail('Unknown standard wording.');
      const live=past.current.get(key);
      if(replace){
        if(keys.length!==1||!live?.text||live.id!==replace.version)fail('This wording has changed. Reopen the library.');
      }else if(live&&!invalid(english,live.text,locale,terms))continue;
      pending.push({key,english});
    }
    if(!pending.length)return {added:0,pence:0,calls:0};
    if(pending.length>40||pending.reduce((a,i)=>a+i.english.length,0)>4000)fail('Unexpected language batch size.');
    const fx=referenceFx(globalThis.Deno?.env?.get('SOUND_PROOF_USD_TO_GBP'));
    const write=makeWriter();
    const entries={};
    const items=pending.map(({english},i)=>({id:'t'+i,english}));
    const cost=()=>estimateDocumentSpend([{calls:write.calls}],fx);
    let attempted=false;
    write.reserveBudget=async details=>{
      const used=cost();
      if(!used.complete)fail('Language usage could not be verified.');
      // Bound each separate setup operation, including corrections. Never spend
      // the document allowance here, or transfer private work to this budget.
      const tokens=await outputAllowance({...details,remaining:50-used.estimated_pence,fx});
      attempted=true;
      return tokens;
    };
    let problem;
    try{
      if(replace?.withdraw){
        entries[pending[0].key]=null;
      }else if(replace){
        const text=normaliseTypography(replace.text||'');
        if(text.length>6000||invalid(items[0].english,text,locale,terms))fail('Check the figures, wording and terminology.');
        const review=await reviewTranslations(write,{locale,items:[{...items[0],translation:text}]});
        if(Object.keys(review).length)fail('The editorial check did not pass. The previous wording is unchanged.');
        entries[pending[0].key]=text;
      }else{
        const result=await translateBatch({write,items,locale,terms,identities:[],document:type});
        for(const [i,{id,english}] of items.entries()){
          const text=result.sections[id];
          if(!result.review[id]?.length&&!invalid(english,text,locale,terms))entries[pending[i].key]=text;
        }
      }
    }catch(error){problem=error}
    const usage=cost();
    const count=Object.keys(entries).length;
    const ok=usage.complete&&(!attempted||usage.calls>0);
    if(write.calls.length||attempted||count){
      release=false;
      const saved=await store.AdiLanguageBatch.create({
        scope,locale,glossary:revision,kind:replace?(replace.withdraw?'withdraw':'correction'):'setup',
        model:write.identity.model,prompt_version:TRANSLATION_PROMPT_VERSION,
        entries:ok?entries:{},pence:ok?usage.estimated_pence:null,
        calls:write.calls.map(c=>({requested_model:c.requested_model,returned_model:c.returned_model,
          provider_response_id:c.provider_response_id,usage:c.usage,explicit_no_breakpoints:c.explicit_no_breakpoints}))
      });
      if(!ok||!saved?.id)fail('Language cost or storage is unconfirmed. Check it before retrying.');
      release=true;
    }
    if(problem)throw problem;
    if(count!==pending.length)fail('Some standard wording did not pass review. Checked passages were kept.');
    return {added:count,pence:usage.estimated_pence,calls:usage.calls};
  }finally{
    if(release)await holds.updateMany({id:held.id,active:true},{$set:{active:false}});
  }
}
