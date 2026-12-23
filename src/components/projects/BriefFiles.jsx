import React, {useState} from 'react';
import {base44} from '@/api/base44Client';

export default function BriefFiles({summary,source,onAdd,disabled}) {
  const [files,setFiles]=useState([]);
  const [hint,setHint]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [note,setNote]=useState('');
  const [used,setUsed]=useState(null);
  function choose(event,kind){
    const batch=Array.from(event.target.files);
    event.target.value='';
    const valid=batch.filter(f=>f.size>0&&f.size<=5*1024*1024&&['image/jpeg','image/png','image/webp','application/pdf'].includes(f.type));
    setMessage(valid.length===batch.length?'':'Some files were skipped. Use PDF, JPG, PNG or WebP up to 5 MB each.');
    setFiles(old=>old.concat(valid.map(file=>({file,kind}))));
  }
  async function read(item){
    setBusy(true);setMessage('');
    try {
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=reject;
        reader.readAsDataURL(item.file);
      });
      const {data:reply}=await base44.functions.invoke('manageClientBrief',{
        action:'read_brief_file',kind:item.kind,data,context:[hint,source].filter(Boolean).join('\n'),summary
      });
      if(typeof reply?.note!=='string')throw Error();
      if(!reply.note)setMessage('No additional detail to suggest.');
      else {setNote(reply.note);setUsed(item);}
    }catch {setMessage('ADI could not read this file. Try a smaller file or a crop of the room. You can continue without it.');}
    finally {setBusy(false);}
  }
  const drop=item=>setFiles(old=>old.filter(x=>x!==item));
  const button='rounded-md border border-[#acb6ae] bg-white px-3 py-2 font-medium disabled:opacity-50';
  return <fieldset disabled={disabled||busy} className="min-w-0 space-y-3 rounded-lg border bg-[#faf9f6] p-4 text-sm text-[#213428]">
    <h4 className="font-semibold text-base">Documents &amp; inspiration <span className="font-normal text-sm">· Optional</span></h4>
    <p>Choose plans, photos or examples of the look you have in mind. PDF, JPG, PNG or WebP up to 5 MB each.</p>
    <div className="flex flex-wrap gap-2">{[['document','Add documents'],['inspiration','Add inspiration']].map(([kind,title])=>
      <label key={kind} className={button+' cursor-pointer focus-within:ring-2'}>{title}
        <input type="file" multiple className="sr-only" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e=>choose(e,kind)}/>
      </label>)}</div>
    {!!files.length&&<>
      <p>Read with ADI sends the selected file and brief context to OpenAI. Sound Proof keeps only the wording you add and save. Files are temporary.</p>
      <input className="w-full rounded border p-2" aria-label="Room or detail to focus on" placeholder="Optional note, e.g. top left room, ignore the TV" value={hint} onChange={e=>setHint(e.target.value)}/>
      {files.map((item,i)=><div key={i} className="flex flex-wrap gap-2 items-center">
        <span className="flex-1 break-all">{item.kind==='document'?'Document':'Inspiration'} · {item.file.name}</span>
        <button type="button" className={button} disabled={!!used} onClick={()=>read(item)}>Read with ADI</button>
        <button type="button" disabled={used===item} onClick={()=>drop(item)}>Remove</button>
      </div>)}
    </>}
    <div role="status">{busy?'Reading…':message}</div>
    {used&&<div className="space-y-2">
      <label>Suggested context · {used.file.name}
        <textarea className="w-full rounded border p-2" rows={3} value={note} onChange={e=>setNote(e.target.value)}/>
      </label>
      <button type="button" className={button} disabled={!note.trim()} onClick={()=>{onAdd(note.trim());drop(used);setUsed(null);setNote('');setMessage('Added to Things to consider. Save the brief to keep it.');}}>Add to brief</button>
      <button type="button" className="ml-3" onClick={()=>{setUsed(null);setNote('');}}>Discard</button>
    </div>}
  </fieldset>
}
