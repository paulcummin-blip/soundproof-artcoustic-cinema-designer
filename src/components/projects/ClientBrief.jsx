import BriefFiles,{Elapsed,withDocuments} from './BriefFiles';
import React, {useState,useEffect} from 'react';
import {base44} from '@/api/base44Client';
import {documentEditingFields} from '@/components/state/documentEditingAuthority';
import {useAuth} from '@/lib/AuthContext';
import {isStrictMasterAdmin} from '@/lib/accountAccess';
import {asBrief, approvedSummary, headings, extractInput, describeRejection} from '../../../shared/clientBrief.js';

export const choices=[
  ['project','Who will use the cinema?',['Family','Couple','Film enthusiast','Friends and entertaining','Individual']],
  ['uses','What do they enjoy?',['Movies','Live music','Sport','Gaming','Television and streaming','Music']],
  ['priorities','What matters most?',['Immersive sound','Clear dialogue','Powerful bass','Picture quality','Discreet installation','Interior design','Ease of use','Exceptional performance','Value for money']],
];
const primary='rounded-md bg-[#213428] text-white px-4 py-2 text-sm font-medium disabled:opacity-50';
const link='text-sm text-[#213428] underline underline-offset-4';
const field='w-full resize-y rounded-lg bg-white border border-[#d6d5cf] p-3 text-sm text-[#1b1a1a] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#213428]';
const invoke=async payload=>(await base44.functions.invoke('manageClientBrief',payload)).data;
const scope=(projectId,versionId)=>({project_id:projectId,version_id:versionId||undefined,...documentEditingFields(projectId)});
export function useProjectBrief(projectId,versionId){
  const [record,set]=useState(null);
  const [nonce,retry]=useState(0);
  useEffect(()=>{
    if(!projectId)return;
    let live=true;
    set(null);
    invoke({...scope(projectId,versionId),action:'read'}).then(r=>{
      if(live)set({...r,projectId});
    }).catch(()=>{if(live)set({projectId,error:true});});
    return ()=>{live=false;};
  },[projectId,versionId,nonce]);
  return {record:record?.projectId===projectId?record:null,refresh:()=>retry(x=>x+1),
    saved:r=>set({...r,projectId})};
}

export function ProjectBrief({projectId,versionId,initial,onStage,onDirty,readOnly=false,hidePrepareWhenSaved=false}){
  const store=useProjectBrief(projectId,versionId);
  return <BriefEditor key={projectId||'new'} {...{projectId,versionId,onDirty,onStage,readOnly,hidePrepareWhenSaved}}
    store={projectId?store:{record:{summary:initial||{},revision:''},saved:r=>onStage(r.summary)}}/>;
}

export default function BriefEditor({projectId,versionId,store,onStage,onDirty,readOnly=false,hidePrepareWhenSaved=false}){
  const {user}=useAuth();
  const pilot=isStrictMasterAdmin(user);
  const [source,setSource]=useState('');
  const [draft,edit]=useState(null);
  const [review,showReview]=useState('');
  const [busy,working]=useState('');
  const [error,fail]=useState('');
  const [message,say]=useState('');
  const [extra,expand]=useState(false);
  const {record,refresh,saved}=store;
  const [files,setFiles]=useState([]);
  const dirty=!!(files.length||source.trim()||draft||busy||review);
  useEffect(()=>{onDirty?.(dirty);},[dirty,onDirty]);
  if(!record)return <p role="status">Opening Client Brief…</p>;
  if(record.error)return <p role="alert">Couldn’t read the brief. <button type="button" className={link} onClick={refresh}>Try again</button></p>;
  const summary=draft??record.summary;
  const filled=Object.keys(headings).filter(k=>summary[k]);
  const reset=()=>{setFiles([]);edit(null);showReview('');fail('');setSource('');say('');expand(false);};
  const change=(k,value)=>{edit({...summary,[k]:value});say('');fail('');};
  const toggle=(k,item)=>{
    const rows=(summary[k]||'').split('\n').filter(Boolean);
    change(k,(rows.includes(item)?rows.filter(x=>x!==item):[...rows,item]).join('\n'));
  };
  async function understand(){
    const text=extractInput(source);
    if(!text)return fail('Nothing suitable to interpret. Try a few cinema preferences.');
    if(text.length>32000)return fail('Please split this conversation into smaller parts.');
    fail('');working('read');say('');
    try{
      const existing=approvedSummary(summary);
      const result=await invoke({action:'interpret',source:text,existing,fictional:true});
      const additions=approvedSummary(result.additions);
      const next={...existing};
      for(const [k,v] of Object.entries(additions)){
        if(!next[k])next[k]=v;
        else if(!next[k].toLowerCase().includes(v.toLowerCase())) next[k]+='\n'+v;
      }
      if(!result.review && asBrief(existing)===asBrief(next)){setSource("");return say('No new client details found. Your brief is unchanged.');}
      edit(next);showReview(result.review||'');setSource('');
      say(asBrief(existing)?'New points are appended below your wording. Check the changes before saving.':'Check the summary and edit anything you wish.');
    }catch(e){
      const detail=e?.field?e:e?.response?.data;
      fail(detail?.field&&detail?.reason?describeRejection(detail.field,detail.reason)+' Nothing was saved.':'Couldn’t interpret these notes. Check for private details or use the manual options. Nothing was saved.');
    }
    finally{working('');}
  }
  async function save(){
    fail('');working('save');say('');
    try{
      const clean=await withDocuments(files,record.installer_comments||'',approvedSummary(summary),invoke).catch(()=>null);
      if(!clean)return fail('ADI could not finish reading the files. Try again or remove them to save without them.');
      const result=onStage?{summary:clean,revision:''}:await invoke({...scope(projectId,versionId),action:'save',revision:record.revision,summary:clean});
      saved(result);reset();say(onStage?'Brief ready to save with the new project.':'Client Brief saved.');
    }catch(e){
      const status=e?.response?.status??e?.status;
      const detail=e?.field?e:e?.response?.data;
      fail(e?.message==='INVALID'||detail?.reason?describeRejection(detail?.field,detail?.reason):
        status===409?'The brief changed elsewhere. Copy your edits before reloading the saved brief.':
        status===403?'Editing control is required. Reopen the project with editing access.':'Save not verified. Your edits are still here. Try again.');
    }finally{working('');}
  }
  return <section className="space-y-4 text-[#1b1a1a] text-sm" aria-label="Client Brief">
    <div><h3 className="text-xl font-header mb-1">Client Brief</h3>
    <p className="text-[#545953]">Help us understand your client and what they want from their cinema.</p></div>
    <fieldset disabled={!!busy||readOnly} className="space-y-4 min-w-0">
    {!readOnly&&<BriefFiles editing files={files} setFiles={setFiles} disabled={!!review}/>}
    {pilot&&!readOnly&&!(hidePrepareWhenSaved&&filled.length)&&<div className="space-y-2">
      <label className="font-medium block" htmlFor="correspondence">{filled.length?'Add correspondence or notes':'Paste an email, conversation or your own notes.'}</label>
      <textarea id="correspondence" rows={filled.length?3:6} className={field} autoComplete="off" spellCheck={false}
        placeholder="What would make this cinema feel right for them?" value={source}
        onChange={e=>{setSource(e.target.value);fail('');say('');}}/>
      <p className="text-xs leading-5 text-[#685745]">ADI reads these notes and suggests client requirements for you to review. Only the summary you approve is saved to the project.</p>
      <button type="button" disabled={!source.trim()||!!review} className={primary} onClick={understand}>{busy==='read'?'Reading notes…':'Create Brief with ADI'}</button>
    </div>}
    {!readOnly&&<details className="rounded-lg border border-[#deddd6] bg-[#faf9f6] p-3">
      <summary className="cursor-pointer font-medium">Quick preferences</summary>
      {choices.map(([k,q,list])=><div key={k} className="mt-3"><p className="mb-2">{q}</p>
        <div className="flex flex-wrap gap-1.5">{list.map(item=>{
          const selected=(summary[k]||'').split('\n').includes(item);
          return <button type="button" key={item} aria-pressed={selected} onClick={()=>toggle(k,item)}
            className={'rounded-full px-3 py-1.5 text-xs border '+(selected?'bg-[#213428] text-white border-[#213428]':'bg-white border-[#d6d5cf]')}>{item}</button>;
        })}</div></div>)}
    </details>}
    {message&&<p role="status" className="text-[#315340]">{message}</p>}
    {review&&<div className="rounded-lg bg-[#f7f0e5] p-3 space-y-2"><strong>Check before including</strong><p>{review}</p>
      <p className="text-xs">This stays out of the brief. Edit the summary if confirmed.</p>
      <button type="button" className={link} onClick={()=>showReview('')}>Reviewed</button></div>}
    {Object.entries(headings).filter(([k])=>extra||filled.includes(k)||draft?.[k]==='').map(([k,title])=>
      <label key={k} className="block font-medium">{title}
        <textarea aria-label={title} className={field+' mt-1 font-normal min-h-[4.5rem] max-h-80 [field-sizing:content]'} rows={Math.min(9,Math.max(2,(summary[k]||'').split('\n').length+Math.floor((summary[k]||'').length/75)))} value={summary[k]||''} onChange={e=>change(k,e.target.value)}/>
        {draft&&summary[k]!==record.summary[k]&&record.summary[k]&&<span className="block text-xs font-normal text-[#6a645b] whitespace-pre-line">Saved wording · {record.summary[k]}</span>}
      </label>)}
    {!extra&&filled.length<4&&!readOnly&&<button type="button" className={link} onClick={()=>expand(true)}>{filled.length?'Add another detail':'Write a summary yourself'}</button>}
    {!readOnly&&<p className="text-xs text-[#545953]">Optional. Save only client-facing details you approve for proposals. Keep private notes separate.</p>}
    {busy==='save'&&files.length>0&&<Elapsed stage="Saving your brief…"/>}
    {error&&<p role="alert" className="text-[#8b4025]">{error}</p>}
    {!readOnly&&<div className="flex items-center gap-3">
      <button type="button" className={primary} disabled={(!draft&&!files.length)||!!review||!!source.trim()} onClick={save}>{busy==='save'?'Saving…':'Save Brief'}</button>
      {dirty&&<button type="button" className={link} onClick={reset}>Discard changes</button>}
      {error&&refresh&&<button type="button" className={link} onClick={()=>{reset();refresh();}}>Reload saved brief</button>}
    </div>}
    </fieldset>
  </section>;
}