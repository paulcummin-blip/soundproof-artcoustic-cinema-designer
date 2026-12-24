import {documentEditingFields} from '@/components/state/documentEditingAuthority';
import React,{useCallback,useState,useEffect,useRef,lazy,Suspense} from 'react';
import {base44} from '@/api/base44Client';
import useProposalEditLayer from '../generation/useProposalEditLayer';
import ProposalPrintDocument from '../export/ProposalPrintDocument';
import ProposalPrintStyles from '../export/ProposalPrintStyles';
import TranslateProposalButton from '@/components/documentTranslation/TranslateProposalButton';
import {captureCompositionToPdf} from '@/components/library/compositionCapture';
import {storeIssuedDocument} from '@/components/library/issuedDocument/recordIssuedExport';
import {documentTypeForProposalType} from '@/components/library/issuedDocument/issuedDocumentTypes';
import {resolveProposalExportSource} from '@/components/library/issuedDocument/proposalExportSource';
import {buildProposalReportTitle} from '@/components/report/reportPdfTitle';
import {unresolvedPackageQuantities} from '../print/proposalPackAuthority';
import {equipmentQuantityMessage} from '../print/equipmentQuantityAuthority';
import {prepareReview} from './prepareReview';
import {action04,soft04,messageOf,EditPassage,EditPhoto} from './ReviewTools';
import BriefEditor from '@/components/projects/ClientBrief';
import {asBrief} from '../../../../shared/clientBrief.js';
const ReviewPdf=lazy(()=>import('./ReviewPdf'));
const hashPdf=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');


export default function ReviewStudio({proposal:p,shared=false,paused=false,context,versions,images,records,comparison,comparisonBlock,identity,brief,library,revise}){
 const reviewAccess=useCallback(()=>shared?{shared:true,project_id:p.project_id,version_id:p.version_id,
   proposal_id:p.id,...documentEditingFields(p.project_id)}:{},[shared,p.id,p.project_id,p.version_id]);
 const readAction=async args=>(await base44.functions.invoke('readProposalEditLayer',{...args,...reviewAccess()})).data;
 const {layer,loading,error,refresh}=useProposalEditLayer({proposalId:p.id,reviewAccess});
 const v=layer?.document_validation, type=documentTypeForProposalType(p.proposal_type);
 const [stage,setStage]=useState('edit'),[panel,select]=useState(null),[dirty,mark]=useState(false);
 const [ready,setReady]=useState(false),[busy,status]=useState(''),[notice,warn]=useState(''),[retry,again]=useState(0);
 const [book,show]=useState(null),[proof,setProof]=useState(null),[pdfReady,display]=useState(false);
 const [page,see]=useState(0),[saved,confirm]=useState(false),[approved,setApproved]=useState(null);
 const frame=useRef(null),lock=useRef(false),scroll=useRef(0),last=useRef(null),selection=useRef(null);
 const revision=layer?.document_revision;
 const snapshot=v?.document_sections||[];
 const outdated=!!brief.record?.revision&&!p.metadata?.without_brief&&asBrief(brief.record.summary)!==(p.client_brief||'');
 const key=JSON.stringify([revision,context.projectName,context.dealerName,context.logoUrl,context.heroImageUrl,context.coverImageUrl,images.map(a=>[a.id,a.file_url]),versions,!!comparison,retry]);
 const onSelect=item=>{if(!lock.current&&!selection.current){mark(false);select(item);warn('');}};
 selection.current=panel;
 const remember=()=>{scroll.current=frame.current?.contentWindow?.scrollY||0;};
 useEffect(()=>{
  if(layer?.document_issued||!v||!context.projectName||!revision||!frame.current)return;
  if(proof&&proof.key!==key){setProof(null);setStage('edit');display(false);}
  let live=true,dispose;
  setReady(false);warn('');show(null);
  const timeout=setTimeout(()=>{if(live)warn('The pages are taking longer than expected. Check the images and try again.');},35000);
  const tick=requestAnimationFrame(async()=>{
   try{
    const result=await prepareReview({frame:frame.current,documentType:type,layer,onSelect,position:scroll.current,valid:()=>live});
    if(!live)return;
    dispose=result.dispose;show(result);setReady(true);warn('');
   }catch(e){if(live)warn(messageOf(e));}finally{clearTimeout(timeout);}
  });
  return ()=>{live=false;cancelAnimationFrame(tick);clearTimeout(timeout);dispose?.();};
 },[key]);
 useEffect(()=>{
  if(!dirty&&!busy)return;
  const leave=e=>{e.preventDefault();e.returnValue='';};
  window.addEventListener('beforeunload',leave);
  return ()=>window.removeEventListener('beforeunload',leave);
 },[busy,dirty]);
 const close=()=>{select(null);mark(false);};
 const issues=error||comparisonBlock||v?.blocked_reason||(layer&&!revision?'The document revision is unavailable. Reopen the draft.':'');
 const args={proposal_id:p.id,revision,rendered_sections:snapshot,engineering_snapshot:p.engineering_snapshot};
 async function work(label,fn){
   if(lock.current)return;
   lock.current=true;status(label);warn('');
   try{await fn();}catch(e){warn(messageOf(e));}finally{lock.current=false;status('');}
 }
 async function changed(next){
   remember();setReady(false);setProof(null);confirm(false);mark(false);
   select(next||null);await refresh();if(!next)again(x=>x+1);
 }
 function photo(save){
  return work('Saving image…',async()=>{
   const res=await readAction({proposal_id:p.id,revision,action:'save_photo',slot:panel.slot,photo:save});
   if(!res?.ok)throw Error('The image was not saved.');
   await changed();
  });
 }
 function finish(){
  if(!ready||issues||dirty||!book?.snapshot||panel)return;
  return work('Checking the final pages…',async()=>{
    if(proof?.key===key){display(false);setStage('proof');return;}
    const missing=unresolvedPackageQuantities(p.engineering_snapshot);
    if(missing.length)throw Error(equipmentQuantityMessage(missing));
    const [check,who,source]=await Promise.all([readAction({...args,action:'check_pages'}),identity(),resolveProposalExportSource(p)]);
    if(!check?.ok||source.sourceStatusAtExport!=='current')throw Error('The saved design needs checking before approval.');
    const filename=buildProposalReportTitle(who?.projectName||context.projectName,p.proposal_type,{dealerName:who?.dealerName,clientName:who?.clientName,projectReference:who?.projectReference,versionNames:who?.versionNames||versions});
    const artifact=await captureCompositionToPdf({...book.snapshot,onProgress:({message})=>status((message||'Preparing PDF…').replace(/report/gi,'proposal'))});
    if(artifact.pageCount!==book.snapshot.compositionInventory.length)throw Error('The page count changed. Please check the proposal.');
    const sha=await hashPdf(artifact.blob);
    setProof({artifact,snapshot:book.snapshot,key,filename,sha});display(false);setStage('proof');
  });
 }
 function issue(){
   if(!proof||proof.key!==key||!pdfReady||saved)return;
   return work('Confirming approval…',async()=>{
    const res=await readAction({...args,action:'approve_document',pdf_sha256:proof.sha,pages:proof.artifact.pageCount});
    if(!res.ok||res.revision!==revision)throw Error('Approval was not confirmed.');
    setApproved(proof.sha);status('Saving the approved PDF…');
    const result=await storeIssuedDocument({
     identity:{projectId:p.project_id,proposalId:p.id,accountId:p.account_id,documentType:type,title:p.title,filename:proof.filename,
       resolveSource:async()=>{const source=await resolveProposalExportSource(p);if(source.sourceStatusAtExport!=='current')throw Error('The design changed during approval.');return source;}},
     snapshot:{...proof.snapshot,reviewedPdf:proof.artifact},
     onProgress:()=>status('Verifying the Project Library copy…')
    });
    if(!result?.record?.id)throw Error('Registration could not be confirmed. Check the Project Library.');
    confirm(true);setStage('complete');
   });
 }
 function download(){
   const a=document.createElement('a');const url=URL.createObjectURL(proof.artifact.blob);
   a.href=url;a.download=proof.filename.replace(/\.pdf$/i,'')+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 const pages=<>{v&&<ProposalPrintDocument proposal={p} projectName={context.projectName||p.title} dealerName={context.dealerName} projectReference={context.projectReference}
   versionNames={versions} coverImageUrl={context.coverImageUrl} heroImageUrl={context.heroImageUrl} logoUrl={context.logoUrl}
   sections={snapshot} validatedOptionsCopy={snapshot.some(s=>s.section_type==='presented_options'&&s.is_enabled!==false&&s.body)?'':v.options_text}
   projectImages={images} recoveredComparisonTable={comparison}/>}
  <ProposalPrintStyles/></>;
 // ADI-INT-02. Offered once the English is approved and saved.
 const translate=!shared&&v?.valid&&<TranslateProposalButton proposal={p} identity={identity} projectName={context.projectName} versionNames={versions} photoLayout={layer?.photo_layout||''} className={soft04} disabled={!context.projectName||!!comparisonBlock}/>;
 if(layer?.document_issued&&!saved)return <article className="bg-white mx-auto my-16 p-10 max-w-xl">
    <span className="uppercase tracking-widest text-xs">Issued proposal</span>
    <h1 className="text-2xl my-4">{p.title}</h1>
    <p>The approved PDF is in the Project Library. Start a new revision to make changes. The original stays as issued.</p>
    <div className="flex flex-wrap gap-3 mt-6"><button className={soft04} onClick={library}>Project Library</button>
      {translate}
      <button className={action04} onClick={revise}>New revision</button></div>{pages}</article>;
 const editing=stage==='edit',checking=stage==='proof';
 return <div className="h-screen flex flex-col min-h-0 bg-[#ecece8] text-[#202e25]">
  <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-white py-4 px-6">
   <div><button className="text-xs tracking-widest uppercase text-[#636b63]" onClick={library} disabled={dirty||!!busy}>‹ Project Library</button>
    <h1 className="text-[21px] font-normal leading-tight mt-1">{context.projectName||p.title}</h1></div>
   <div className="flex items-center gap-3 text-sm">
   {editing?<><button className={soft04} disabled={!!panel||!!busy} onClick={()=>select({brief:true})}>Client Brief</button>
    <button className={action04} disabled={!ready||!!issues||!!panel||dirty||!!busy||loading} onClick={finish}>Finish</button></>:
    checking?<><button className={soft04} disabled={!!busy} onClick={()=>setStage('edit')}>Back to editing</button>
    <button className={action04} disabled={!pdfReady||!!busy||proof?.key!==key} onClick={issue}>{approved===proof?.sha?'Retry storage':'Approve & save PDF'}</button></>:
    <><button className={soft04} onClick={revise}>New revision</button>{translate}<button className={action04} onClick={download}>Download PDF</button></>}
   </div>
  </header>
  {(notice||issues)&&<div role="alert" className="bg-[#fff1e1] text-sm px-6 py-3">{notice||issues} {!ready&&!busy&&<button className="underline ml-3" onClick={()=>{again(x=>x+1);refresh();}}>Try again</button>}</div>}
  {busy&&<div role="status" className="bg-[#213428] text-white text-sm py-3 px-6">{busy}</div>}
  {outdated&&editing&&<div role="status" className="px-6 py-2 text-sm bg-[#f6eddc]">The Client Brief has changed. Your edits are intact. <button className="underline" disabled={!!panel||!!busy} onClick={revise}>Create a revision with the new brief</button></div>}
  <div className="flex flex-1 min-h-0 relative">
   <aside className="hidden xl:block w-[188px] shrink-0 bg-white border-r p-5 overflow-auto">
    <h2 className="text-lg">{editing?'Review & Edit':checking?'Final review':'Saved'}</h2>
    <p className="text-sm my-3 text-[#65695f]">{editing?'Select a paragraph or photograph to change it.':checking?'Approve these pages once to save them to the Project Library.':'The approved PDF is in the Project Library.'}</p>
    {editing&&book?.pages.map((x,i)=><button key={i} className={'block w-full text-left p-2 mb-1 text-[13px] rounded '+(page===i?'bg-[#e7ece6]':'hover:bg-[#f5f4f0]')} onClick={()=>{x.go();see(i);}}><span className="text-[#73766b] mr-2">{String(i+1).padStart(2,'0')}</span>{x.label}</button>)}
    {!editing&&<p className="text-sm">{proof?.artifact.pageCount} pages</p>}
    {editing&&layer?.document_approved&&<p className="text-sm mt-4">Approved revision</p>}
   </aside>
   <div className="flex-1 min-w-0 relative">
    <iframe title="Review and edit proposal" className="border-0 w-full h-full" style={{visibility:editing&&ready?'visible':'hidden'}} sandbox="allow-same-origin" ref={frame}/>
    {editing&&!ready&&!notice&&!issues&&<p className="absolute inset-0 grid place-content-center text-sm">Preparing the proposal…</p>}
    {!editing&&proof&&<div className="absolute inset-0"><Suspense fallback={<p>Opening PDF…</p>}><ReviewPdf artifact={proof.artifact} onReady={display}/></Suspense></div>}
   </div>
   {panel&&editing&&<aside className="max-xl:absolute right-0 top-0 bottom-0 w-[390px] max-w-full overflow-y-auto bg-white p-5 border-l shadow-sm">
     <button className="float-right text-sm underline" disabled={dirty||!!busy} onClick={close}>Close</button>
     {panel.brief?<><BriefEditor key={p.id} projectId={p.project_id} versionId={p.version_id} store={brief} onDirty={mark}/>
     <details className="text-sm mt-5"><summary>Brief used for this draft</summary><p className="whitespace-pre-line">{p.client_brief||'Design alone'}</p></details></>:
     panel.slot?<EditPhoto item={panel} records={records} save={photo} busy={paused||!!busy} close={close}/>:
     <EditPassage reviewAccess={reviewAccess} item={panel} layer={layer} onSaved={changed} onClose={close} onDirty={mark} disabled={paused||!!busy||!ready||loading}/>}
   </aside>}
  </div>
  {pages}
 </div>
}