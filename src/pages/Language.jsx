import React,{useEffect,useMemo,useState} from 'react';
import {Languages,Check} from 'lucide-react';
import {base44} from '@/api/base44Client';
import {useCanonicalProject} from '@/components/state/projectHydrationStore';
import {useAuth} from '@/lib/AuthContext';

const labels={workspace:'Application',technical:'Technical Report',proposal:'Client Proposal',speaker:'Speaker Design',region:'Regional formatting',units:'Measurements'};
const documents=['technical','proposal','speaker'];
const scopes={user:'My preferences',project:'This project',account:'Account defaults',distributor:'Distributor',default:'British English'};
const field='w-full min-h-11 rounded-lg border border-[#C7C5BE] bg-white px-3 py-2 text-base text-[#213428]';
const button='rounded-lg bg-[#213428] px-5 py-3 font-bold text-white disabled:opacity-50';
const common='en-GB en-US en-AU en-CA fr-FR fr-CA fr-BE fr-CH de-DE de-AT de-CH es-ES es-MX es-AR it-IT nl-NL nl-BE da-DK sv-SE fi-FI nb-NO pt-PT pt-BR pl-PL ar-SA ar-AE he-IL ja-JP ko-KR zh-Hans-CN zh-Hant-TW zh-Hant-HK hi-IN tr-TR uk-UA'.split(' ');
const nameOf=tag=>{
  if(tag==='metric'||tag==='imperial')return tag==='metric'?'Metric':'Imperial';
  try{return new Intl.DisplayNames(['en'],{type:'language',fallback:'none'}).of(tag)||tag;}catch{return tag;}
};
function catalogue(){
  const codes=new Set(common);
  const names=new Intl.DisplayNames(['en'],{type:'language',fallback:'none'});
  for(const a of 'abcdefghijklmnopqrstuvwxyz')for(const b of 'abcdefghijklmnopqrstuvwxyz'){
    const code=a+b;
    if(names.of(code)&&new Intl.Locale(code).language===code)codes.add(code);
  }
  return [...codes];
}
export default function Language(){
  const {projectId}=useCanonicalProject();
  const {user}=useAuth();
  return <Preferences key={JSON.stringify([user?.id,user?.account_id,projectId])} projectId={projectId}/>;
}

function Preferences({projectId}){
  const [data,setData]=useState(null),[scope,setScope]=useState('user'),[draft,setDraft]=useState({});
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
  const [extra,setExtra]=useState([]),[tag,setTag]=useState(''),[retry,setRetry]=useState(0);
  const codes=useMemo(()=>{
    const set=new Set([...catalogue(),...(data?.catalogue||[]),...extra]);
    for(const layer of Object.values(data?.layers||{}))for(const [key,v] of Object.entries(layer))if(key!=='units')set.add(v);
    return Array.from(set,c=>[c,nameOf(c)]).sort((a,b)=>a[1].localeCompare(b[1],'en'));
  },[data,extra]);
  useEffect(()=>{
    let active=true;
    base44.functions.invoke('adiInternational',{action:'read',projectId}).then(({data:d})=>{
      if(!d?.layers?.user)throw Error();
      if(active){setData(d);setDraft(d.layers.user);}
    }).catch(()=>{if(active)setError('Unable to load language preferences.');});
    return ()=>{active=false;};
  },[projectId,retry]);
  const dirty=JSON.stringify(draft)!==JSON.stringify(data?.layers[scope]||{});
  const title=k=>k==='account'&&data?.accountType==='distributor'?'Distributor defaults':scopes[k];
  function change(next){setDraft(next);setNotice('');setError('');}
  async function add(shared=false){
    try{
      const raw=tag.trim();
      if(!/^[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|[0-9]{3}))?$/i.test(raw))throw Error();
      const loc=new Intl.Locale(raw);
      if(['und','mul','mis','zxx'].includes(loc.language)||nameOf(loc.language)===loc.language)throw Error();
      if(shared){
        setBusy(true);
        try{
          const {data:d}=await base44.functions.invoke('adiInternational',{action:'register',settings:{tag:loc.baseName},projectId});
          if(!d?.catalogue?.includes(loc.baseName))throw Error();
          setData(d);setNotice(nameOf(loc.baseName)+' is now available in preferences for all accounts.');setError('');setTag('');
        }catch{setError('Unable to save this shared language option.');}finally{setBusy(false);}
        return;
      }
      setExtra(prev=>[...prev,loc.baseName]);setTag('');setError('');
      setNotice(nameOf(loc.baseName)+' is now an option. Select it below and save.');
    }catch{setError('Enter a recognised language code such as fr-CH or zh-Hant-TW.');}
  }
  async function save(){
    setBusy(true);setError('');setNotice('');
    try{
      const {data:d}=await base44.functions.invoke('adiInternational',{action:'save',scope,settings:draft,projectId});
      if(!d?.layers?.[scope])throw Error();
      setData(d);setDraft(d.layers[scope]);setNotice('Preferences saved. Existing documents are unchanged.');
    }catch{setError('Unable to save. Your selections are still here.');}finally{setBusy(false);}
  }
  const fields=scope==='project'?documents:Object.keys(labels);
  const order=['project','user','account','distributor'];
  function inherited(k){
    for(const group of order.slice(order.indexOf(scope)+1))if(data.layers[group]?.[k])return nameOf(data.layers[group][k]);
    return k==='units'?'Metric':'English (United Kingdom)';
  }
  return <main className="min-h-screen bg-[#F5F4F0] px-4 py-7 text-[#213428]">
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="rounded-xl bg-[#213428] p-6 text-white sm:p-8">
        <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em]"><Languages size={18}/> Sound Proof</div>
        <h1 className="mt-3 text-3xl font-bold">Language &amp; region</h1>
        <p className="mt-2">ADI always creates and retains the British English original.</p>
      </header>
      <p className="rounded-lg border border-[#D7D1C6] bg-[#F0EBE2] p-4 text-[#625143]">You can save preferences now. The interface and documents remain in British English until localisation is available.</p>
      {!data && (error?<button className={button} onClick={()=>{setError('');setRetry(retry+1);}}>Retry loading preferences</button>:<p>Loading preferences…</p>)}
      {data && <fieldset disabled={busy} className="min-w-0 rounded-xl border bg-white p-5 sm:p-7">
        <div className="flex flex-wrap gap-2">{data.editable.map(k=><button key={k} aria-pressed={k===scope}
          className={'rounded-lg border px-4 py-2 font-bold '+(scope===k?'bg-[#213428] text-white':'bg-white')}
          onClick={()=>{if(scope!==k&&(!dirty||window.confirm('Discard unsaved preferences?'))){setScope(k);change(data.layers[k]);}}}>{title(k)}</button>)}</div>
        <h2 className="mt-6 text-xl font-bold">{scope==='project'?data.projectName:title(scope)}</h2>
        <p className="mb-4 text-sm text-[#625143]">{scope==='project'?'Document preferences for all versions of this project.':scope==='user'?'Your preferences follow you across devices. A project can specify a different document language.':'These defaults apply wherever no personal or project preference is set.'}</p>
        {notice&&<p role="status" className="mb-3 rounded-lg bg-[#EFF5EF] p-3">{notice}</p>}
        <details className="mb-4"><summary className="cursor-pointer font-bold">Add a language or regional variant</summary>
          <div className="mt-3 flex flex-wrap gap-2"><input className={field+' flex-1'} aria-label="Language code" value={tag} placeholder="BCP 47 code, e.g. fr-CH" onChange={e=>setTag(e.target.value)}/>
            <button className={button} onClick={()=>add()}>Add option</button>
            {data.canRegister&&<button className="rounded-lg border border-[#213428] px-3 py-2 font-bold" onClick={()=>add(true)}>Add for all accounts</button>}</div></details>
        {fields.map(k=><label key={k} className="grid items-center gap-2 border-t py-3 sm:grid-cols-[1fr_1.4fr]">
          <span className="font-bold">{labels[k]}</span>
          <select className={field} value={draft[k]||''} onChange={e=>change({...draft,[k]:e.target.value})}>
            <option value="">Use default · {inherited(k)}</option>
            {(k==='units'?[['metric','Metric'],['imperial','Imperial']]:codes).map(([id,label])=><option key={id} value={id}>{label} ({id})</option>)}
          </select>
        </label>)}
        <button className="py-2 text-sm font-bold underline" onClick={()=>{
          const source=scope==='project'?'technical':'workspace';
          const value=draft[source]||order.slice(order.indexOf(scope)+1).map(key=>data.layers[key]?.[source]).find(Boolean)||'en-GB';
          change({...draft,...Object.fromEntries(documents.map(k=>[k,value||'']))});
        }}>{scope==='project'?'Copy Technical Report selection to all documents':'Copy application selection to all documents'}</button>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <button className="text-sm underline" onClick={()=>change({})}>Restore inherited defaults</button>
          <button className={button+' inline-flex items-center gap-2'} disabled={!dirty||busy} onClick={save}><Check size={16}/>{busy?'Saving…':'Save preferences'}</button>
        </div>
      </fieldset>}
      {error&&<p role="alert" className="text-red-800">{error}</p>}

      {data&&<section className="rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Saved document preferences{data.projectName?' · '+data.projectName:''}</h2>
        {documents.map(k=><div key={k} className="mt-3 flex flex-wrap justify-between gap-2"><span>{labels[k]}</span><span>{nameOf(data.effective[k])} · {data.sources[k]==='default'?'Original':title(data.sources[k])}</span></div>)}</section>}
    </div>
  </main>;
}
