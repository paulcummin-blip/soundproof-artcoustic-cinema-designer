import React,{useState,useRef} from 'react';
export default function RcTrial(){
 const [lines,set]=useState([]),[busy,lock]=useState(false),ref=useRef({});
 const add=s=>set(x=>[...x,s]);
 async function go(mode){
  lock(true);
  const tasks=[];const observer=new PerformanceObserver(list=>tasks.push(...list.getEntries().map(e=>Math.round(e.duration))));
  observer.observe({type:'longtask',buffered:false});
  const paint=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
  try{
   if(mode==='pdf'){
    const {captureCompositionToPdf}=await import('../library/compositionCapture');
    const {createCaptureTelemetry}=await import('../library/capturePerformanceTelemetry');
    const telemetry=createCaptureTelemetry();
    const nodeHtml=Array.from({length:39},(_,i)=>'<article class="rc-sheet" style="box-sizing:border-box;width:185mm;height:270mm;padding:12mm;color:#23362c"><h2>Sound Proof • Internal fixture '+(i+1)+'</h2><svg viewBox="0 0 600 300" width="580" height="300"><rect x="12" y="20" width="560" height="250" stroke="#354941" fill="none"/>'+Array.from({length:10},(_,j)=>'<circle cx="'+(90+j%5*100)+'" cy="'+(105+Math.floor(j/5)*66)+'" fill="#294438" r="18"/>').join('')+'</svg>'+Array.from({length:12},(_,j)=>'<div style="display:flex;justify-content:space-between;padding:6px;border-bottom:1px solid #eee"><b>Parameter '+(j+1)+'</b><span>Design value '+(i+j)+'</span></div>').join('')+'</article>').join('');
    const r=await captureCompositionToPdf({nodeHtml,pageSelector:'.rc-sheet',bodyClass:'client-report-printing',telemetry,onProgress:e=>{if(e.stage!=='capture'||e.message.includes('page 20 '))add('PDF '+e.message)}});
    const q=telemetry.summary();add('PDF '+JSON.stringify([r.captureDiagnostics.assemblyMethod,r.pageCount,r.blob.size,q.capture_total_ms,q.assembly_ms,q.total_ms]));
   }else{
    const worker=new Worker(new URL('./rcTrial.worker.js',import.meta.url),{type:'module',name:mode});
    ref.current.worker=worker;
    function request(data){return new Promise((ok,no)=>{const id=setTimeout(()=>no(Error('Worker deadline')),60000);worker.onerror=e=>{clearTimeout(id);no(Error(e.message||'Worker error'))};worker.onmessage=e=>{clearTimeout(id);if(e.data.fail)no(Error(e.data.fail));else ok(e.data)};if(data)worker.postMessage(data)})}
    const boot=await request(null);add('Ready '+boot.name);
    for(const [product,level] of [['sub3-12',2],['sub4-12',2],['sub4-12',3],['sub4-12',1],['sub4-12',4],['sub4-12',3],['sub4-12',2]]){
     await paint();const start=performance.now(), r=await request({product,level});
     add(mode+' '+product+' L'+level+' '+(r.hit?'warm':'cold')+' '+r.result.join('/')+' transfer '+r.transfer+' solve '+r.solve+' builds '+r.placements);
     await paint();add('Visible ms '+Math.round(performance.now()-start));
    }
    worker.terminate();
   }
  }catch(e){add('Error '+String(e));ref.current.worker?.terminate()}
  finally{await paint();observer.disconnect();add('Complete '+mode+' long tasks '+tasks.length+' max '+Math.max(0,...tasks));lock(false)}
 }
 return <div style={{position:'fixed',inset:'8% 6% auto 8%',background:'white',boxShadow:'0 6px 26px #3335',padding:14,zIndex:99999,maxHeight:'80vh',overflow:'auto',fontSize:13,color:'#123'}}>
 <b>Sound Proof · internal checks · no writes</b> {['baseline','candidate','pdf'].map(k=><button style={{padding:8,background:'#e8eeeb',margin:4}} disabled={busy} key={k} onClick={()=>go(k)}>Test {k}</button>)}
 {lines.map((l,i)=><div key={i}>{l}</div>)}</div>
}
