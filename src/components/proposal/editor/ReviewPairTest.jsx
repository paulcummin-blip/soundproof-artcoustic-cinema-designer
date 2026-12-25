import React,{useState,useLayoutEffect,useRef} from 'react';
import {proposalPageInventory,sameProposalBoundaries} from '../export/composition/proposalCompositionInventory';
export const testing=import.meta.env.DEV && location.hostname.startsWith('preview-sandbox--') && new URLSearchParams(location.search).get('proofTest')==='paired';
export function startProof(frame,inventory){
  const root=frame.contentDocument.querySelector('.proposal-print-portal');
  const scale=root.style.transform;
  let live;
  try{root.style.transform='none';live=proposalPageInventory(root);}finally{root.style.transform=scale;}
  if(!sameProposalBoundaries(inventory,live)||live.some(i=>!i.layout))throw Error('The visible pages differ from the reviewed snapshot.');
  return {live,rasters:[],results:[],frame};
}
export async function verifySheet(test,sheet,pdfjs,i,canvas){
  const raster=test.rasters[i-1], manifest=test.live[i-1];
  if(!raster||!manifest)throw Error('Missing page '+i);
  const ops=await sheet.getOperatorList();
  const ids=ops.fnArray.flatMap((op,j)=>op===pdfjs.OPS.paintImageXObject?[ops.argsArray[j][0]]:[]);
  const matrices=ops.fnArray.flatMap((op,j)=>op===pdfjs.OPS.transform?[ops.argsArray[j]]:[]);
  const key=ids[0];
  if(ids.length!==1||matrices.length!==1)throw Error('Image or placement count '+ids.length+'/'+matrices.length);
  const obj=key.startsWith('g_')?sheet.commonObjs.get(key):sheet.objs.get(key);
  const {width:w,height:h}=raster;
  if(obj.width!==w||obj.height!==h)throw Error('Image dimensions');
  const {width:pw,height:ph}=sheet.getViewport({scale:1});
  const factor=Math.min(pw/w,ph/h);
  const expected=[factor*w,0,0,factor*h,(pw-w*factor)/2,ph-h*factor];
  const position=matrices[0].every((x,j)=>Math.abs(x-expected[j])<.03)&&Math.abs(pw-595.28)<.03&&Math.abs(ph-841.89)<.03;
  const source=new Image();source.src=raster.dataUrl;await source.decode();
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.drawImage(source,0,0);
  const a=ctx.getImageData(0,0,w,h).data;
  let pixels=obj.data;
  if(obj.bitmap){ctx.fillRect(0,0,w,h);ctx.drawImage(obj.bitmap,0,0);pixels=ctx.getImageData(0,0,w,h).data;}
  const stride=pixels.length/(w*h);
  if(stride!==3&&stride!==4)throw Error('Image colour format');
  let diff=0,ink=0;
  for(let j=0,k=0;j<a.length;j+=4,k+=stride){
    if(a[j]<222||a[j+1]<222||a[j+2]<222)ink++;
    if(a[j]!==pixels[k]||a[j+1]!==pixels[k+1]||a[j+2]!==pixels[k+2])diff++;
  }
  c.width=c.height=0;
  test.rasters[i-1]=null;
  const ok=position&&diff===0&&ink>1000;
  test.results[i-1]={ok,canvas,text:i+' '+(ok?'PASS':('FAIL '+diff+'px '+(position?'':'offset ')))+' · '+manifest.layout.rects.length+' boxes · '+manifest.images.length+' images'};
}
export function Pairs({test,sha}){
 const [n,select]=useState(0),right=useRef(null);
 const rows=test.results;
 useLayoutEffect(()=>{
    const f=test.frame,doc=f.contentDocument;
    const page=doc.querySelectorAll('.proposal-print-portal > :is(.proposal-print-cover,.pp-page)')[n];
    const old=f.style.cssText;
    const position=()=>{
       const h=Math.min(innerHeight-193,(innerWidth/2-24)*297/210);
       const k=h/1123, w=k*794;
       f.style.cssText='position:fixed;z-index:99991;visibility:visible;pointer-events:none;left:'+(innerWidth/4-w/2-30*k)+'px;top:153px;width:854px;height:1123px;transform-origin:top left;transform:scale('+k+')';
       const target=right.current;
       target.style.cssText='position:fixed;top:153px;left:'+(innerWidth*.75-w/2)+'px;width:'+w+'px;height:'+h+'px';
       const pdf=rows[n].canvas;
       target.width=pdf.width;target.height=pdf.height;target.getContext('2d').drawImage(pdf,0,0);
       doc.defaultView.scrollBy(0,page.getBoundingClientRect().top);
    };
    position();const id=requestAnimationFrame(()=>requestAnimationFrame(position));window.addEventListener('resize',position);
    return ()=>{f.style.cssText=old;cancelAnimationFrame(id);window.removeEventListener('resize',position)};
 },[n]);
 const ok=rows.length===test.live.length&&rows.every(x=>x.ok);
 return <div style={{position:'fixed',inset:'95px 0 0',zIndex:99990,background:'#eee',textAlign:'center',fontSize:14}}>
   <b>{ok?'MATCH':'CHECK'} {rows.filter(x=>x.ok).length}/{test.live.length} · {sha.slice(0,12)} · Editor (left) / PDF (right) · Page {rows[n].text}</b>
   <div>{rows.map((r,i)=><button key={i} onClick={()=>select(i)} style={{background:n===i?'#cde2db':'white',padding:'3px 12px',margin:2}}>Pair {i+1}</button>)}</div>
   <canvas ref={right}/>
 </div>
}
