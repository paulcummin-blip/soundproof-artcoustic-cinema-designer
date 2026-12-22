import { selectCanonicalVersions } from '@/lib/canonicalVersionSelection';
import React from 'react';
import {base44} from '@/api/base44Client';

const items = result => Array.isArray(result) ? result : result?.items || [];

// Library browsing never calls the designer's project or version switch actions.
export default function ImageProjectPicker({origin, selected, accountId, admin, onSelect, disabled}) {
  const [list,setList]=React.useState([]);
  const [status,setStatus]=React.useState('idle');
  async function load(){
    if(status==='loading'||status==='ready') return;
    setStatus('loading');
    try {
      const projects=[];
      const seen=new Set();
      for(let offset=0;;offset+=200){
        const page=items(await (admin ? base44.entities.Project.list('-created_date',200,offset)
          : base44.entities.Project.filter({account_id:accountId},'-created_date',200,offset)));
        const fresh=page.filter(p=>!seen.has(p.id));
        projects.push(...fresh);
        fresh.forEach(p=>seen.add(p.id));
        if(page.length<200 || !fresh.length) break;
      }
      setList(projects.filter(p=>p.id && p.id!==origin.id && p.account_id && (admin||p.account_id===accountId)));
      setStatus('ready');
    } catch {setStatus('error');}
  }
  if(!origin.id || (!admin&&!accountId)) return null;
  return <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-[#DCDBD6] bg-white p-4">
    <label htmlFor="library-project" className="font-bold text-[#213428]">Image library project</label>
    {status!=='ready' ? <button type="button" disabled={disabled||status==='loading'} onClick={load} className="rounded-md border border-[#213428] px-4 py-2 text-sm font-bold">
      {status==='loading'?'Loading projects…':status==='error'?'Retry loading projects':'Switch project'}</button>
      : <select id="library-project" disabled={disabled} value={selected?.id||origin.id} onChange={e=>onSelect(list.find(p=>p.id===e.target.value)||null)}
        className="max-w-full min-w-0 flex-1 rounded-md border border-[#BEB9AE] bg-white p-2">
        {[origin,...list].map(p=><option key={p.id} value={p.id}>{[p.name,p.client_name,p.project_reference,p.id===origin.id?'Open in Designer':''].filter(Boolean).join(' · ')}</option>)}
      </select>}
    {selected && <button type="button" disabled={disabled} onClick={()=>onSelect(null)} className="text-sm underline">Show {origin.name} images</button>}
  </div>;
}

export function OtherProjectImages({project, children}){
  const [versions,setVersions]=React.useState(null);
  const [failed,setFailed]=React.useState(false);
  const [retry,setRetry]=React.useState(0);
  React.useEffect(()=>{
    let current=true;
    base44.entities.ProjectVersion.filter({project_id:project.id},{sort:'version_number',limit:20})
      .then(result=>{if(current)setVersions(items(result).filter(v=>v.project_id===project.id));})
      .catch(()=>{if(current)setFailed(true);});
    return ()=>{current=false;};
  },[project.id,retry]);
  if(failed)return <button onClick={()=>{setFailed(false);setRetry(x=>x+1);}}>Unable to load design versions. Retry</button>;
  if(!versions)return <p>Loading design versions…</p>;
  return children(selectCanonicalVersions({versions,activeVersionId:project.active_version_id}).versions);
}
