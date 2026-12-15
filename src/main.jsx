import SafeBootErrorBoundary from "@/components/dev/SafeBootErrorBoundary";
import {installGlobalExperienceMonitoring} from "@/components/systemHealth/clientExperienceMonitor";
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'

const stopExperienceMonitoring = installGlobalExperienceMonitoring();
if (import.meta.hot) import.meta.hot.dispose(stopExperienceMonitoring);

ReactDOM.createRoot(document.getElementById('root')).render(
  // <React.StrictMode>
  <SafeBootErrorBoundary><App /></SafeBootErrorBoundary>
  // </React.StrictMode>,
)

if (import.meta.hot) {
  import.meta.hot.on('vite:beforeUpdate', () => {
    window.parent?.postMessage({ type: 'sandbox:beforeUpdate' }, '*');
  });
  import.meta.hot.on('vite:afterUpdate', () => {
    window.parent?.postMessage({ type: 'sandbox:afterUpdate' }, '*');
  });
}



if(typeof window!=='undefined'&&window.parent!==window&&location.host.startsWith("preview")&&!window.__db13){
const enabled=()=>location.search.includes('6b1eb109ee22fee2ab5b8d32')
let ledger=[]
const say=window.__db13=(...a)=>{if(enabled()){
 const item=[Date.now(),...a];console.info("DB13 "+JSON.stringify(item));ledger.push(item)
 if(ledger.length>300)ledger.shift()
 if(a[0]==='R'||a[0]==='S'||a[0]==='C')for(let i=0;i<ledger.length;i+=12)console.info("Ledger13 "+JSON.stringify(ledger.slice(i,i+12)))
}}
const bytes=x=>new TextEncoder().encode(typeof x==='string'?x:JSON.stringify(x)).length
const X=XMLHttpRequest.prototype,open=X.open,send=X.send
X.open=function(m,u,...args){this._db13=/^(POST|PATCH|PUT|DELETE)$/i.test(m)&&String(u).match(/\/(entities|functions)\/([\w-]+)/);return open.call(this,m,u,...args)}
X.send=function(b){
try{if(enabled()&&this._db13&&typeof b==='string'){
const [,k,n]=this._db13;let j=JSON.parse(b),d=j.data?.$set||j.data||j
if(n!=='sharedEngineeringPersistence'||!/read|filter|get/.test(j.op||j.operation||'')){
let t=Date.now(),fields=Object.keys(d).filter(x=>bytes(d[x])>5000).map(x=>x.split('.')[0]+':'+bytes(d[x])).slice(0,6)
let tag=j.entity||j.entityName||'',op=j.op||j.operation||''
say('W',t,n,bytes(b),tag,op,fields.join(','),d.target_cache?.count||Object.keys(d.target_cache?.targets||{}).length,Object.keys(d.completed_by_fingerprint||{}).length)
this.addEventListener('loadend',()=>{let reason='';try{if(this.status>=400)reason=String(JSON.parse(this.responseText).detail||'').match(/(volume|rate|limit|retry after \d+)/ig)?.join(' ')}catch{} say('R',t,n,this.status,reason)}, {once:true})
}}}catch{}return send.call(this,b)}
let prev='',at=0
setInterval(()=>{if(!enabled())return
if(!at){at=Date.now();let sizes={};try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i),v=localStorage.getItem(k),name=k.startsWith('soundproof:design-review-handoff:')?'handoff':k.startsWith('soundproof-pending')?'monitor':/^b44-bda-checkpoint/.test(k)?'checkpoint':/^base44/.test(k)?'sdk':k.replace(/[^a-z_-].*$/i,'').slice(0,20)||'other';sizes[name]=(sizes[name]||0)+k.length+v.length}say('storage',localStorage.length,Object.values(sizes).reduce((a,b)=>a+b,0),Object.entries(sizes).sort((a,b)=>b[1]-a[1]).slice(0,5))}catch{say('storage-error')}}
let status=(document.body.textContent.match(/Performance Current|Verify save|Retry publication|Calculating bass|Assessment running|Calculated — saving|Loading project|Restoring design/g)||[]).join(',')
if(prev!==status){prev=status;say('S',status)}
},500)
document.addEventListener('click',e=>{const b=e.target.closest('button,[role=option],a');if(b)say('C',b.textContent.trim().slice(0,32))},true)
try{new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(e.duration>=300)say('L',Math.round(e.duration))})).observe({type:'longtask'})}catch{}
}
