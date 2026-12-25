import {frameRatio,extraSlot} from './flowPhotos';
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

export function ImageWidth({mode,set,disabled}){
 return <div role="group" aria-label="Image layout" className="grid grid-cols-3 gap-2">
  {Object.entries({full:'Full width',left:'Half left',right:'Half right'}).map(([value,label])=>
   <button key={value} type="button" disabled={disabled} aria-pressed={mode===value}
     className={'border rounded-lg py-2 text-sm disabled:opacity-40 '+(mode===value?'bg-[#e8eee8] ring-1 ring-[#365342] border-[#365342]':'bg-white')}
     onClick={()=>set(value)}>
    <svg className="mx-auto mb-1" width="28" height="20" viewBox="0 0 28 20" aria-hidden="true">
     <g transform={value==='right'?'translate(28,0) scale(-1,1)':undefined}>
      <rect width={value==='full'?28:13} height={value==='full'?10:15} rx="1" fill="currentColor"/>
      <path d={value==='full'?'M0 14H28M0 18H22':'M16 2H28M16 6H28M16 10H28M16 14H25M0 18H26'} stroke="currentColor"/>
     </g>
    </svg>{label}
   </button>)}
 </div>
}

export function EditPhoto({item,records,photos,save,busy,close,move}){
 const cover=item.slot==='cover';
 const free=!cover&&!!item.anchor;
 const [photo,change]=useState(()=>({
  x:50,y:50,zoom:1,...item.photo,
  ...(free?{anchor:item.anchor,mode:item.photo?.mode||item.mode||'full'}:{})
 }));
 const [cat,filter]=useState('project');
 const available=(records||[]).filter(r=>r.file_url&&!r.archived);
 const shown=cat==='project'?photos:available.filter(r=>!cat||r.category===cat);
 const ratio=free?frameRatio(photo.mode):item.ratio;
 const start=useRef(null);
 const bound=v=>Math.max(0,Math.min(100,v));
 const pan=e=>{
   const a=start.current;
   if(!a)return;
   change(prev=>({...prev,x:a.dx>0.5?bound(a.x-100*(e.clientX-a.clientX)/a.dx):a.x,
     y:a.dy>0.5?bound(a.y-100*(e.clientY-a.clientY)/a.dy):a.y}));
 };
 return <div className="space-y-4">
   <h2 className="text-2xl">{cover?'Cover photograph':'Edit image'}</h2>
   {free&&<ImageWidth mode={photo.mode} disabled={busy} set={mode=>change({...photo,mode})}/>}
   <div className="overflow-hidden bg-[#e2e4dc] rounded-md mx-auto touch-none cursor-grab active:cursor-grabbing"
    style={{aspectRatio:ratio,width:'min(100%, '+(34*ratio)+'vh)'}}
    onPointerDown={e=>{
      const box=e.currentTarget, img=box.firstElementChild;
      if(!img.naturalWidth||busy)return;
      const {width:w,height:h}=box.getBoundingClientRect();
      const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight)*photo.zoom;
      start.current={clientX:e.clientX,clientY:e.clientY,x:photo.x,y:photo.y,dx:img.naturalWidth*scale-w,dy:img.naturalHeight*scale-h};
      box.setPointerCapture(e.pointerId);
    }} onPointerMove={pan} onLostPointerCapture={()=>{start.current=null}}>
    <img alt="Proposed crop" draggable={false} className="w-full h-full pointer-events-none" src={photo.url||item.url} style={photoStyle(photo)}/>
   </div>
   <p className="text-sm text-[#52665a]">Drag the photograph to adjust the crop.</p>
   {['x','y','zoom'].map((k,i)=><label className="flex items-center gap-3 text-sm" key={k}><span className="w-24">{['Horizontal','Vertical','Zoom'][i]}</span><input type="range" className="flex-1 accent-[#213428]" min={i===2?1:0} max={i===2?2:100} value={photo[k]} step={i===2?0.05:1} onChange={e=>change({...photo,[k]:Number(e.target.value)})}/></label>)}
   <div className="flex gap-2 flex-wrap">
    <button disabled={busy} className={action04} onClick={()=>save(photo)}>Save image</button>
    {!cover&&<button disabled={busy} className={soft04} onClick={()=>move(photo)}>Move</button>}
    {!cover&&!item.empty&&<button disabled={busy} className={soft04} onClick={()=>save(extraSlot(item.slot)?null:{removed:true})}>Remove image</button>}
    {!extraSlot(item.slot)&&<button disabled={busy} className={soft04} onClick={()=>save(null)}>Restore original</button>}
    <button className={soft04} onClick={close} disabled={busy}>Cancel</button>
   </div>
   <div className="flex items-center justify-between gap-2"><h3>Replace image</h3>
    <select aria-label="Image category" className="border rounded px-2 py-1 bg-white text-sm max-w-[65%]" value={cat} onChange={e=>filter(e.target.value)}>
      <option value="project">Project images</option>
      <option value="">Artcoustic Library</option>{[...new Set(available.map(r=>r.category).filter(Boolean))].map(c=><option key={c} value={c}>{c.replaceAll('_',' ')}</option>)}
    </select>
   </div>
   {!shown.length&&<p className="text-sm">Choose another image library.</p>}
   <div className="grid grid-cols-2 gap-2">{shown.map((r,i)=><button aria-label={'Select '+cat+' photograph '+(i+1)} type="button" key={r.id}
     className={'rounded overflow-hidden '+(photo.id===r.id?'ring-2 ring-[#35513c]':'')} onClick={()=>change({...photo,source:cat==='project'?'project':'brand',id:r.id,url:r.file_url,x:50,y:50,zoom:1})}>
     <img className="object-cover w-full aspect-[3/2]" loading="lazy" alt={r.name||r.category||'Photograph'} src={r.file_url}/></button>)}</div>
 </div>
}