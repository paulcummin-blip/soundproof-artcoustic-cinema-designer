import React,{useState,useEffect,useRef} from 'react';
import {base44} from '@/api/base44Client';
import {photoStyle} from './prepareReview';

export const action04='inline-flex items-center justify-center rounded-lg bg-[#20342b] hover:bg-[#334b40] px-4 py-2.5 text-white text-sm disabled:opacity-50';
export const soft04='rounded-lg border border-[#dddcd6] px-3 py-2 text-sm bg-white hover:bg-[#f2f4ee] disabled:opacity-40';
export const messageOf=e=>e?.response?.data?.error||e?.detail||e?.message||'Could not complete this change. Please try again.';

export function EditPassage({item,layer,reviewAccess,onSaved,onClose,disabled,onDirty}){
 const [text,setText]=useState(item.before);
 const [suggest,setSuggest]=useState('');
 const [working,setWorking]=useState('');
 const [error,setError]=useState('');
 const [saved,setSaved]=useState(false);
 const [manual,setManual]=useState(false);
 const [asking,setAsking]=useState(false);
 const [instruction,setInstruction]=useState('');
 const ref=useRef(null);
 const pending=text.trim()!==item.before.trim();
 const current=useRef(false);
 useEffect(()=>{onDirty(pending||!!working||!!suggest);},[pending,working,suggest]);
 async function send(mode){
   if(current.current||disabled)return;
   current.current=true;setError('');setWorking(mode);setSaved(false);
   try{
    const {data}=await base44.functions.invoke('appendProposalEdit',{...reviewAccess?.(),generation_id:layer.generation.generation_id,revision:layer.document_revision,
      passage:{section:item.section,index:item.index,before:item.before,text},suggest:mode==='save'?null:mode,...(mode==='instruct'?{instruction}:{})});
    if(mode!=='save'){
      if(!data.text||data.text===item.before)throw Error('ADI did not suggest a change. The original wording is safe.');
      setSuggest(data.text);setAsking(false);
    }else{
      if(!data.valid)throw Error('The edit was not verified.');
      setSaved(true);setSuggest('');await onSaved({...item,before:text.trim(),undo:item.before});
    }
   }catch(e){setError(messageOf(e));}finally{current.current=false;setWorking('');}
 }
 useEffect(()=>{
   if(!manual||!pending||working||error||suggest||!text.trim()||disabled)return;
   const t=setTimeout(()=>send('save'),1450);return ()=>clearTimeout(t);
 },[manual,text,pending,working,error,suggest,disabled]);
 const change=value=>{setText(value);setError('');setManual(true);setSaved(false);};
 return <div className="space-y-4">
  <p className="text-xs tracking-widest uppercase text-[#6c736d]">{item.title}</p>
  <h2 className="text-2xl font-normal">Edit paragraph</h2>
  <textarea ref={ref} aria-label="Edit paragraph" disabled={!!working||!!suggest||disabled} value={text} onChange={e=>change(e.target.value)}
   className="bg-white text-[15px] leading-relaxed p-3 rounded-lg w-full h-56 border focus:outline-[#354b3b] resize-y"/>
  {!!error&&<p role="alert" className="text-[#943f1e]">{error}</p>}
  <div role="status" className="text-xs text-[#51614f]">{working?working==='save'?'Saving and checking…':'ADI is writing an alternative…':pending?'Unsaved changes':saved?'Saved':'Edit directly or try another wording.'}</div>
  {suggest?<div className="bg-[#eef2ed] rounded-lg p-4 space-y-3"><b>Suggested wording</b><p>{suggest}</p>
   <button className={action04} onClick={()=>{change(suggest);setSuggest('');}}>Use wording</button>{' '}
   <button className={soft04} onClick={()=>setSuggest('')}>Keep mine</button></div>:
   <fieldset disabled={!!working||disabled} className="space-y-4">
   {pending?<div className="flex gap-2"><button disabled={!text.trim()} className={action04} onClick={()=>send('save')}>Save now</button>
   <button className={soft04} onClick={()=>change(item.before)}>Discard</button></div>:
   <><div className="flex gap-2 flex-wrap">{Object.entries({improve:'Improve wording',short:'Shorten',technical:'More technical'}).map(([mode,label])=><button key={mode} className={soft04} onClick={()=>send(mode)}>{label}</button>)}
    <button className={soft04} aria-expanded={asking} onClick={()=>setAsking(v=>!v)}>Rewrite with instructions</button></div>
    {asking&&<div className="flex gap-2 items-center"><input aria-label="Instructions for ADI" autoFocus maxLength={500} value={instruction} placeholder="What would you like to change?"
      onChange={e=>{setInstruction(e.target.value);setError('');}} onKeyDown={e=>{if(e.key==='Enter'&&instruction.trim())send('instruct');}}
      className="flex-1 bg-white text-sm px-3 py-2 rounded-lg border focus:outline-[#354b3b]"/>
     <button disabled={!instruction.trim()} className={action04} onClick={()=>send('instruct')}>Rewrite</button></div>}
    <div className="flex gap-2 flex-wrap">{item.undo&&<button className={soft04} onClick={()=>change(item.undo)}>Undo</button>}
    {item.original&&item.original!==item.before&&<button className={soft04} onClick={()=>change(item.original)}>Restore original</button>}</div>
    </>}
   </fieldset>}
 </div>
}

export function EditPhoto({item,records,projectPhotos=[],save,busy,close}){
 const [photo,change]=useState(item.photo||{x:50,y:50,zoom:1});
 const drag=useRef(null);
 function start(e){
   if(busy||e.button!==0||!e.isPrimary)return;
   const frame=e.currentTarget,img=frame.querySelector('img');
   if(!img?.naturalWidth||!img.naturalHeight)return;
   const {width:w,height:h}=frame.getBoundingClientRect();
   const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight)*photo.zoom;
   frame.setPointerCapture(e.pointerId);
   drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:photo.x,top:photo.y,
    dx:img.naturalWidth*scale-w,dy:img.naturalHeight*scale-h};
 }
 function pan(e){
   const d=drag.current;
   if(!d||d.id!==e.pointerId||busy)return;
   const shift=(a,delta,span)=>span<0.5?a:Math.max(0,Math.min(100,Math.round(a-100*delta/span)));
   change(p=>({...p,x:shift(d.left,e.clientX-d.x,d.dx),y:shift(d.top,e.clientY-d.y,d.dy)}));
 }
 const [cat,filter]=useState(records.some(a=>a.category==='cinema'&&a.file_url&&!a.archived)?'cinema':'');
 const available=records.filter(r=>r.file_url&&!r.archived);
 const shown=available.filter(r=>!cat||r.category===cat);
 return <div className="space-y-4">
   <h2 className="text-2xl">{item.slot==='cover'?'Cover photograph':'Photograph'}</h2>
   <p className="text-sm">Choose a photograph below, then drag to frame it. Use the crop slider to zoom in.</p>
   <div onPointerDown={start} onPointerMove={pan} onLostPointerCapture={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}} onPointerUp={()=>{drag.current=null}} className="touch-none select-none [-webkit-touch-callout:none] cursor-grab active:cursor-grabbing overflow-hidden bg-[#e2e4dc] rounded-md mx-auto" style={{aspectRatio:item.ratio,width:'min(100%, '+(34*item.ratio)+'vh)'}}>
    <img draggable={false} alt="Proposed crop" className="w-full h-full" src={photo.url||item.url} style={photoStyle(photo)}/>
   </div>
   {['x','y','zoom'].map((k,i)=><label className="flex items-center gap-3 text-sm" key={k}><span className="w-24">{['Horizontal','Vertical','Crop'][i]}</span><input type="range" className="flex-1 min-w-0 h-11 accent-[#213428]" min={i===2?1:0} max={i===2?2:100} value={photo[k]} step={i===2?0.05:1} onChange={e=>change({...photo,[k]:Number(e.target.value)})}/></label>)}
   <div className="flex gap-2 flex-wrap"><button disabled={busy} className={action04} onClick={()=>save(photo)}>Save image</button>
    <button disabled={busy} type="button" className={soft04} onClick={()=>change(p=>({...p,x:50,y:50,zoom:1}))}>Reset crop</button>
    <button disabled={busy} className={soft04} onClick={()=>save(null)}>{item.slot.startsWith("slot-extra-")?"Remove image":"Restore original"}</button><button className={soft04} onClick={close} disabled={busy}>Cancel</button></div>
   {projectPhotos.length>0&&<section>
    <h3 className="mb-2">Project photographs</h3>
    <div className="grid grid-cols-2 gap-2">{projectPhotos.map((a,i)=><button key={a.id} type="button" disabled={busy}
      aria-label={'Choose project photograph '+(i+1)} aria-pressed={photo.source==='project'&&photo.id===a.id}
      className={'rounded overflow-hidden min-h-11 '+(photo.id===a.id?'ring-2 ring-[#35513c]':'')}
      onClick={()=>change({source:'project',id:a.id,url:a.file_url,x:50,y:50,zoom:1})}>
      <img draggable={false} alt={a.caption||a.slot||'Project photograph'} loading="lazy" className="object-cover w-full aspect-[3/2]" src={a.file_url}/>
    </button>)}</div>
   </section>}
   <div className="flex items-center justify-between gap-2"><h3>Artcoustic Library</h3>
   <select aria-label="Image category" className="border rounded px-2 py-1 bg-white text-sm" value={cat} onChange={e=>filter(e.target.value)}>
   <option value="">All images</option>{[...new Set(available.map(r=>r.category).filter(Boolean))].map(c=><option key={c} value={c}>{c.replaceAll('_',' ')}</option>)}</select></div>
   {!shown.length&&<p className="text-sm">Choose another category to see more photographs.</p>}
   <div className="grid grid-cols-2 gap-2">{shown.map((r,i)=><button aria-label={'Select '+cat+' photograph '+(i+1)} type="button" key={r.id}
     className={'rounded overflow-hidden '+(photo.id===r.id?'ring-2 ring-[#35513c]':'')} onClick={()=>change({id:r.id,url:r.file_url,x:50,y:50,zoom:1})}>
     <img className="object-cover w-full aspect-[3/2]" loading="lazy" alt={r.name||r.category} src={r.file_url}/></button>)}</div>
 </div>
}