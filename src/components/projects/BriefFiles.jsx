import React, {useState,useEffect} from 'react';
import {approvedSummary} from '../../../shared/clientBrief.js';

export function Elapsed({stage}){
  const [seconds,tick]=useState(0);
  useEffect(()=>{
    const start=Date.now();
    const id=setInterval(()=>tick(Math.floor((Date.now()-start)/1000)),1000);
    return ()=>clearInterval(id);
  },[]);
  return <div className="flex items-center justify-center gap-3 py-5 text-[#213428]">
    <span aria-hidden className="w-5 h-5 border-2 border-current border-r-transparent rounded-full animate-spin"/>
    <span role="status">{stage}</span>
    <span role="timer" className="tabular-nums">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</span>
  </div>
}

function encode({file,kind}){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve({data:reader.result,kind});
    reader.onerror=reject;
    reader.readAsDataURL(file);
  });
}

export async function withDocuments(files,context,summary,invoke){
  if(!files.length)return summary;
  let timer,expired=false;
  const read=async()=>{
    let current=summary;
    const remaining=files.slice();
    while(remaining.length){
      let bytes=0;
      const group=[];
      while(remaining.length&&group.length<12&&bytes+remaining[0].file.size<=5242880){
        bytes+=remaining[0].file.size;
        group.push(remaining.shift());
      }
      if(!group.length||expired)throw Error('FILE');
      const batch=await Promise.all(group.map(encode));
      if(expired)throw Error('TIME');
      const {note}=await invoke({action:'read_brief_file',files:batch,context,summary:current});
      if(typeof note!=='string')throw Error('READ');
      if(note)current=approvedSummary({...current,considerations:[current.considerations,note].filter(Boolean).join('\n')});
    }
    return current;
  };
  try{return await Promise.race([read(),new Promise((_,reject)=>{
    timer=setTimeout(()=>{expired=true;reject(Error('TIME'));},45000);
  })]);}finally{clearTimeout(timer);}
}

export default function BriefFiles({files,setFiles,disabled,editing=false,proposal=false}) {
  const [message,setMessage]=useState('');
  function choose(event,kind){
    const batch=Array.from(event.target.files);
    event.target.value='';
    const valid=batch.filter(f=>f.size>0&&f.size<=5*1024*1024&&['image/jpeg','image/png','image/webp','application/pdf'].includes(f.type));
    setMessage(valid.length===batch.length?'':'Some files were skipped. Use PDF, JPG, PNG or WebP up to 5 MB each.');
    setFiles(old=>old.concat(valid.map(file=>({file,kind}))));
  }
  const drop=item=>setFiles(old=>old.filter(x=>x!==item));
  const button='rounded-md border border-[#acb6ae] bg-white px-3 py-2 font-medium disabled:opacity-50';
  return <fieldset disabled={disabled} className="min-w-0 space-y-3 rounded-lg border bg-[#faf9f6] p-4 text-sm text-[#213428]">
    <h4 className="font-semibold text-base">Documents &amp; inspiration <span className="font-normal text-sm">· Optional</span></h4>
    <p>Choose plans, photos or examples of the look you have in mind. PDF, JPG, PNG or WebP up to 5 MB each.</p>
    <div className="flex flex-wrap gap-2">{[['document','Add documents'],['inspiration','Add inspiration']].map(([kind,title])=>
      <label key={kind} className={button+' cursor-pointer focus-within:ring-2'}>{title}
        <input type="file" multiple className="sr-only" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e=>choose(e,kind)}/>
      </label>)}</div>
    {!!files.length&&<>
      <p>When you {proposal?'create the proposal':editing?'save the brief':'create the project'}, ADI reads these files with your notes using OpenAI. Only the brief context is retained from the files.</p>
      {files.map((item,i)=><div key={i} className="flex flex-wrap gap-2 items-center">
        <span className="flex-1 break-all">{item.kind==='document'?'Document':'Inspiration'} · {item.file.name}</span>
        <button type="button" onClick={()=>drop(item)}>Remove</button>
      </div>)}
    </>}
    <div role="status">{message}</div>
  </fieldset>
}
