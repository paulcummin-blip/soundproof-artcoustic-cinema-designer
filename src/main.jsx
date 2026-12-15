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



// HEALTH-18 temporary embedded measurement only
if (window.self !== window.top && /^preview--/.test(location.hostname)) {
  let page = '', began = 0, events = [], reporting;
  const report = () => {
    let live=0, high=0;
    events.flatMap(e=>[[e[0],1],[e[1],-1]]).sort((a,b)=>a[0]-b[0]).forEach(([,d])=>{ live+=d; high=Math.max(high,live); });
    const totals={};
    events.forEach(x=>{totals[x[2]]=(totals[x[2]]||0)+1});
    console.info('H18SUMMARY '+JSON.stringify([page,Math.round(performance.now()-began),events.length,high,events.reduce((s,e)=>s+e[3],0),events.filter(e=>e[4]>=400).length,totals]));
  };
  new PerformanceObserver(list=>{
    for(const entry of list.getEntries()) {
      const url = new URL(entry.name);
      const method = url.pathname.match(/\/(functions|entities)\/([a-zA-Z0-9_-]+)/);
      if (!method || !['xmlhttprequest','fetch'].includes(entry.initiatorType)) continue;
      const current = location.pathname;
      if (current!==page) { if(page) report(); page=current; events=[]; began=entry.startTime; }
      events.push([entry.startTime,entry.responseEnd,method[2],entry.transferSize,entry.responseStatus]);
      clearTimeout(reporting);
      reporting=setTimeout(report,1800);
    }
  }).observe({type:'resource',buffered:true});
}
