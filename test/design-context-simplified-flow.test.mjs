// Simplified Design Context flow, driven through the real review hook against an in-memory server.
import {register} from 'node:module';
import assert from 'node:assert/strict';
register('./_mount-loader.mjs',import.meta.url);
const {installBrowserGlobals}=await import('../src/test/mocks/browserGlobals.mjs');installBrowserGlobals();
const cache=new Map();window.sessionStorage={getItem:k=>cache.get(k)||null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
const {base44}=await import('../src/test/mocks/base44ClientMock.mjs');
const {contextRevision}=await import('../base44/shared/designContext/designContextPersistence.js');
const React=await import('react');const {default:Renderer,act}=await import('react-test-renderer');
const {useDesignContextReview}=await import('@/components/adi/designContext/useDesignContextReview');
const {setSharedReadContext}=await import('@/components/state/sharedProjectStore');
setSharedReadContext('owner:account-a','review');

const q={question_id:'seating_forward_of_rear_wall',question:'Is there a reason for the space behind the seating?',area:'seating',decision_fingerprint:'fp1'};
const q2={question_id:'single_row_in_large_room',question:'Why a single row?',area:'layout',decision_fingerprint:'fp2'};
let record=null,openQuestions=[q],deferred=[],saves=[];
// The in-memory server: a confirmed answer for the question means discovery has nothing to ask.
base44.entities={DesignContext:{filter:async()=>record?[record]:[]}};
base44.functions={invoke:async(name,payload)=>{
  if(name==='discoverDesignContextQuestions'){
    const answered=(record?.context_items||[]).some(i=>i.question_id===q.question_id&&i.status==='answered');
    return{data:{ok:true,design_revision:'rev',context_revision:contextRevision(record),
      questions:answered?[]:openQuestions,deferred_question_ids:answered?[]:deferred,
      saved_items:record?.context_items||[],project_context:record?.project_context??null}};
  }
  saves.push(payload);
  const next={id:'ctx',project_id:'proj',version_id:'v1',updated_at:String(saves.length),context_items:payload.context_items,project_context:payload.project_context};
  record=next;
  return{data:{ok:true,saved:true,verified:true,context_revision:contextRevision(next)}};
}};
async function mount(){let api;function Host(){api=useDesignContextReview({projectId:'proj',versionId:'v1'});return null;}
let tree;await act(async()=>{tree=Renderer.create(React.createElement(Host));});return{get api(){return api},tree};}
async function start(h){let settled=false,result;let promise;await act(async()=>{promise=h.api.review().then(r=>{settled=true;result=r;return r});});
return{promise,get settled(){return settled},get result(){return result}};}
let passed=0;const check=(v,msg)=>{assert.ok(v,msg);passed++;};
const reset=()=>{record=null;openQuestions=[q];deferred=[];saves=[];cache.clear();};

// 1. A design requiring no dialogue: report creation proceeds without displaying one.
reset();openQuestions=[];
{const h=await mount();const r=await start(h);
 check(r.settled,'no question: review resolves immediately');check(!h.api.isReviewing,'no question: no dialogue is shown');
 check(saves.length===0,'no question: nothing is written');check(r.result.skippedQuestionIds.length===0,'no question: nothing skipped');
 check(r.result.contextRevision==='dc2:none','no question: current context revision is confirmed');act(()=>h.tree.unmount());}

// 2. One meaningful question, then Skip: report continues, nothing recorded or overwritten.
reset();record={id:'ctx',project_id:'proj',version_id:'v1',updated_at:'0',context_items:[],project_context:'Existing note.'};
{const before=JSON.stringify(record);const h=await mount();const r=await start(h);
 check(!r.settled&&h.api.isReviewing,'one question: dialogue is shown');check(h.api.Dialog().props.questions.length===1,'one question only');
 await act(async()=>{await h.api.skip();});
 check(r.settled,'skip: report creation continues');check(saves.length===0,'skip: no save call');check(JSON.stringify(record)===before,'skip: existing context and notes untouched');
 check(r.result.skippedQuestionIds.join()===q.question_id,'skip: the question is excluded for this generation only');
 check(r.result.contextRevision===contextRevision(record),'skip: verified against the saved revision');check(!h.api.isReviewing,'skip: dialogue closed');act(()=>h.tree.unmount());}

// 3. Save an answer and optional notes, then reopen: nothing is asked again.
reset();
{const h=await mount();const r=await start(h);
 const row={...q,status:'answered',answer:'A bar sits behind the seats.'};
 await act(async()=>{await h.api.proceed([row],'Client hosts film nights.');});
 check(r.settled&&saves.length===1,'answer: saved once and report continues');
 check(saves[0].context_items[0].answer==='A bar sits behind the seats.'&&saves[0].project_context==='Client hosts film nights.','answer: answer and notes saved against the version');
 check(r.result.contextRevision===contextRevision(record),'answer: save verified by read-back');check(r.result.skippedQuestionIds.length===0,'answer: nothing skipped');act(()=>h.tree.unmount());
 const again=await mount();const ar=await start(again);
 check(ar.settled&&!again.api.isReviewing,'reopen: no dialogue');check(saves.length===1,'reopen: no further write');
 check(record.project_context==='Client hosts film nights.','reopen: notes retained');act(()=>again.tree.unmount());}

// 4. Create Report with the answer left empty never records an answer and keeps existing notes.
reset();
{const h=await mount();const r=await start(h);
 await act(async()=>{await h.api.proceed([{...q,status:'unanswered',answer:''}],'');});
 check(r.settled&&saves.length===0,'empty answer, no notes: nothing is written');check(r.result.skippedQuestionIds.join()===q.question_id,'empty answer: question stays unanswered');act(()=>h.tree.unmount());}
reset();record={id:'ctx',project_id:'proj',version_id:'v1',updated_at:'0',context_items:[],project_context:'Existing note.'};
{const h=await mount();const r=await start(h);
 await act(async()=>{await h.api.proceed([{...q,status:'unanswered',answer:''}],'Existing note.');});
 check(r.settled&&record.project_context==='Existing note.','notes carried through unchanged');act(()=>h.tree.unmount());}

// 5. Clearing saved notes is a real change: it is written and verified, not rejected as unverifiable.
reset();record={id:'ctx',project_id:'proj',version_id:'v1',updated_at:'0',context_items:[],project_context:'Old note.'};
{const h=await mount();const r=await start(h);
 await act(async()=>{await h.api.proceed([{...q,status:'unanswered',answer:''}],'');});
 check(r.settled&&saves.length===1&&saves[0].project_context===null,'cleared notes are saved and verified');check(!record.project_context,'cleared notes persisted');act(()=>h.tree.unmount());}

// 6. Only the most relevant question is shown; the rest are deferred, never treated as answered.
reset();openQuestions=[q];deferred=[q2.question_id];
{const h=await mount();const r=await start(h);
 check(h.api.Dialog().props.questions.length===1,'deferred: one question presented');
 await act(async()=>{await h.api.skip();});
 check(r.result.skippedQuestionIds.includes(q2.question_id),'deferred: excluded for this generation, not answered');check(saves.length===0,'deferred: nothing written');act(()=>h.tree.unmount());}
reset();openQuestions=[q];deferred=[q2.question_id];
{const h=await mount();const r=await start(h);
 await act(async()=>{await h.api.proceed([{...q,status:'answered',answer:'Reason.'}],null);});
 check(r.result.skippedQuestionIds.join()===q2.question_id,'deferred: excluded when the shown question is answered');
 check(!record.context_items.some(i=>i.question_id===q2.question_id),'deferred: never saved as an answer');act(()=>h.tree.unmount());}

// 7. A failed load never manufactures a successful review; Skip cannot bypass it.
reset();
{const original=base44.functions.invoke;base44.functions.invoke=async()=>{throw Error('down');};
 const h=await mount();const r=await start(h);
 check(!r.settled&&h.api.isReviewing,'load failure: dialogue stays open');
 await act(async()=>{await h.api.skip();});check(!r.settled,'load failure: skip does not release report creation');
 base44.functions.invoke=original;act(()=>h.tree.unmount());await r.promise;}

console.log(passed+' simplified Design Context flow assertions passed');