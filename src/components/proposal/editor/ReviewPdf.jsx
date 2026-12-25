import {verifySheet} from './ReviewPairTest';
import React,{useRef,useState,useEffect} from 'react';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';
pdfjs.GlobalWorkerOptions.workerSrc=workerUrl;
export default function ReviewPdf({artifact,onReady,paired}){
 const host=useRef(null);
 const [problem,error]=useState('');
 useEffect(()=>{
  let closed=false,job,view;
  async function run(){
   const data=await artifact.blob.arrayBuffer();
   if(closed)return;
   job=pdfjs.getDocument({data,isEvalSupported:false});
   const pdf=await job.promise;
   if(pdf.numPages!==artifact.pageCount)throw Error('Incomplete PDF.');
   const root=host.current;
   if(!root||closed)return;
   root.replaceChildren();
   for(let i=1;i<=pdf.numPages;i++){
     const sheet=await pdf.getPage(i);
     if(closed)return;
     const viewport=sheet.getViewport({scale:1.5});
     const canvas=document.createElement('canvas');
     canvas.style.cssText='display:block;max-width:100%;width:794px;height:auto;margin:0 auto 20px;background:white';
     canvas.setAttribute('aria-label','Page '+i);
     canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);root.append(canvas);
     view=sheet.render({canvasContext:canvas.getContext('2d'),viewport});
     await view.promise;
     if(closed)return;
     if(paired)await verifySheet(paired,sheet,pdfjs,i,canvas);
     sheet.cleanup();
   }
   onReady(true);
  }
  run().catch(e=>{if(!closed)error(paired?'Verification stopped '+e.message:'The PDF could not be displayed. Return to the proposal and try again.');});
  return ()=>{closed=true;view?.cancel();job?.destroy();};
 },[artifact]);
 return <div className="h-full overflow-auto bg-[#e8e8e4] px-4 py-6" ref={host}>{problem&&<p role="alert">{problem}</p>}</div>
}
