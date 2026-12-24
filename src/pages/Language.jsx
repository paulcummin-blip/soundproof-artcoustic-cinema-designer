import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Check} from 'lucide-react';
import {useNavigate,useSearchParams} from 'react-router-dom';
import {base44} from '@/api/base44Client';
import {useCanonicalProject} from '@/components/state/projectHydrationStore';
import {useAuth} from '@/lib/AuthContext';
import {languageLabel} from '@/components/i18n/languageLabels';
import LanguageHeader from '@/components/i18n/LanguageHeader';
import ProjectSwitcher from '@/components/i18n/ProjectSwitcher';
import UnsavedChangesDialog from '@/components/i18n/UnsavedChangesDialog';
import LocalPricingSection from '@/components/localPricing/LocalPricingSection';
import {confirmationMessage,createLoadGate,saveLabel} from '@/components/i18n/languagePreferenceModel';
import {loadProjectCatalogue} from '@/components/projects/projectCatalogue';
import {libraryReturnPath} from '@/components/library/libraryNavigation';
import {hydrateMeasurementPreferences} from '@/components/state/measurementPreferenceStore';

const labels={workspace:'Application',technical:'Technical Report',proposal:'Client Proposal',speaker:'Speaker Design',region:'Regional formatting',units:'Measurements'};
const documents=['technical','proposal','speaker'];
const scopes={user:'My defaults',project:'Project settings',account:'Account defaults',distributor:'Distributor',default:'English'};
const field='w-full min-h-11 rounded-lg border border-[#C7C5BE] bg-white px-3 py-2 text-base text-[#213428]';
const button='rounded-lg bg-[#213428] px-5 py-3 font-bold text-white disabled:opacity-50';
const common='en-GB en-US en-AU en-CA fr-FR fr-CA fr-BE fr-CH de-DE de-AT de-CH es-ES es-MX es-AR it-IT nl-NL nl-BE da-DK sv-SE fi-FI nb-NO pt-PT pt-BR pl-PL ar-SA ar-AE he-IL ja-JP ko-KR zh-Hans-CN zh-Hant-TW zh-Hant-HK hi-IN tr-TR uk-UA'.split(' ');
const nameOf=(tag,codes=common)=>{
  if(tag==='metric'||tag==='imperial')return tag==='metric'?'Metric':'Imperial';
  return languageLabel(tag,codes);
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
  return <Preferences key={JSON.stringify([user?.id,user?.account_id])} originProjectId={projectId} user={user}/>;
}

/**
 * Language & Region.
 *
 * Two settings scopes: the signed-in user's own defaults, and the document
 * languages of one named project. The selected project is a local settings
 * context only: choosing a project here never changes the project open in
 * System Designer, its active design version, its engineering state or its
 * collaboration ownership.
 */
function Preferences({originProjectId,user}){
  const navigate=useNavigate();
  const [searchParams]=useSearchParams();
  const canonical=useCanonicalProject();
  const accountId=user?.access_context?.account?.id||user?.account_id||null;
  const admin=user?.role==='admin';

  const [data,setData]=useState(null),[scope,setScope]=useState('user'),[draft,setDraft]=useState({});
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
  const [extra,setExtra]=useState([]),[tag,setTag]=useState(''),[retry,setRetry]=useState(0);
  const [status,setStatus]=useState('loading');
  const [selected,setSelected]=useState(originProjectId||null);
  const [projects,setProjects]=useState([]),[projectsStatus,setProjectsStatus]=useState('idle'),[projectsRetry,setProjectsRetry]=useState(0);
  const [pending,setPending]=useState(null);

  const gate=useRef(createLoadGate());
  const scopeRef=useRef(scope);scopeRef.current=scope;
  const selectedRef=useRef(selected);selectedRef.current=selected;
  const dirtyRef=useRef(false);

  const codes=useMemo(()=>{
    const set=new Set([...catalogue(),...(data?.catalogue||[]),...extra]);
    for(const layer of Object.values(data?.layers||{}))for(const [key,v] of Object.entries(layer))if(key!=='units')set.add(v);
    const list=Array.from(set);
    return list.map(c=>[c,nameOf(c,list)]).sort((a,b)=>a[1].localeCompare(b[1],'en'));
  },[data,extra]);

  // The project open in System Designer is the initial selection when there is
  // one. It is only ever a starting point: nothing here writes the active
  // project or version pointer.
  useEffect(()=>{
    if(originProjectId&&!selectedRef.current)setSelected(originProjectId);
  },[originProjectId]);

  useEffect(()=>{
    const request=gate.current.begin(selected);
    setStatus('loading');setError('');
    base44.functions.invoke('adiInternational',{action:'read',projectId:selected||undefined}).then(({data:d})=>{
      if(!gate.current.accept(request))return;
      if(!d?.layers?.user)throw Error();
      setData(d);setDraft(d.layers[scopeRef.current]||{});setStatus('ready');
    }).catch(()=>{
      if(!gate.current.accept(request))return;
      setData(null);setStatus('error');setError('Unable to load language preferences.');
    });
  },[selected,retry]);

  useEffect(()=>{
    if(scope!=='project')return;
    if(projectsStatus==='loading'||projectsStatus==='ready')return;
    let current=true;
    setProjectsStatus('loading');
    loadProjectCatalogue({accountId,admin}).then(list=>{
      if(current){setProjects(list);setProjectsStatus('ready');}
    }).catch(()=>{if(current)setProjectsStatus('error');});
    return ()=>{current=false;};
  },[scope,projectsStatus,projectsRetry,accountId,admin]);

  const ready=status==='ready'&&!!data;
  const dirty=ready&&JSON.stringify(draft)!==JSON.stringify(data.layers[scope]||{});
  dirtyRef.current=dirty;

  useEffect(()=>{
    const guard=event=>{if(dirtyRef.current){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',guard);
    return ()=>window.removeEventListener('beforeunload',guard);
  },[]);

  // A shell keeps the scope tabs usable while a project's settings are loading
  // or unavailable, so a failed load never traps the dealer in one scope.
  const view=data||{layers:{user:{}},editable:['user'],catalogue:[],canRegister:false,accountType:null,project:null};
  const title=k=>k==='account'&&view.accountType==='distributor'?'Distributor defaults':scopes[k];
  const tabs=['user','project',...(view.editable||[]).filter(k=>k==='account'||k==='distributor')];
  const canSaveProject=ready&&(view.editable||[]).includes('project');
  const fields=scope==='project'?documents:Object.keys(labels);
  const order=['project','user','account','distributor'];

  function inherited(k){
    for(const group of order.slice(order.indexOf(scope)+1))if(data.layers[group]?.[k])return nameOf(data.layers[group][k]);
    return k==='units'?nameOf(data.measurement?.default||'metric'):'English';
  }
  function change(next){setDraft(next);setNotice('');setError('');}
  function applyScope(k){setScope(k);setDraft(data?.layers[k]||{});setNotice('');setError('');}
  function applyProject(id){
    const next=id||null;
    if(next===(selected||null))return;
    setSelected(next);setData(null);setDraft({});setNotice('');setError('');setStatus('loading');
  }
  function guard(next){
    if(!dirty)return false;
    setPending(next);
    return true;
  }
  function chooseScope(k){
    if(k===scope)return;
    if(!guard({type:'scope',value:k}))applyScope(k);
  }
  function chooseProject(id){
    if((id||null)===(selected||null))return;
    if(!guard({type:'project',value:id}))applyProject(id);
  }
  function goBack(){
    if(busy)return;
    const version=searchParams.get('originVersion');
    if(version&&canonical.identity?.activeVersionId&&version!==canonical.identity.activeVersionId){
      if(window.confirm('The active design has changed. Open Projects to select the original version?'))navigate('/Projects');
      return;
    }
    const path=libraryReturnPath(canonical.projectId,searchParams);
    if(!guard({type:'leave',value:path}))navigate(path);
  }

  async function add(shared=false){
    try{
      const raw=tag.trim();
      if(!/^[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|[0-9]{3}))?$/i.test(raw))throw Error();
      const loc=new Intl.Locale(raw);
      if(['und','mul','mis','zxx'].includes(loc.language)||nameOf(loc.language)===loc.language)throw Error();
      if(shared){
        setBusy(true);
        try{
          const {data:d}=await base44.functions.invoke('adiInternational',{action:'register',settings:{tag:loc.baseName},projectId:selected||undefined});
          if(!d?.catalogue?.includes(loc.baseName))throw Error();
          setData(d);setNotice(nameOf(loc.baseName)+' is now available in preferences for all accounts.');setError('');setTag('');
        }catch{setError('Unable to save this shared language option.');}finally{setBusy(false);}
        return;
      }
      setExtra(prev=>[...prev,loc.baseName]);setTag('');setError('');
      setNotice(nameOf(loc.baseName)+' is now an option. Select it below and save.');
    }catch{setError('Enter a recognised language code such as fr-CH or zh-Hant-TW.');}
  }

  // A save is bound to the exact identity it was made for: the personal scope
  // to this user, the project scope to the project whose settings are open.
  async function save(){
    if(!ready)return false;
    if(scope==='project'&&(!selected||!canSaveProject))return false;
    const binding={scope,projectId:selected||null};
    setBusy(true);setError('');setNotice('');
    try{
      const {data:d}=await base44.functions.invoke('adiInternational',{action:'save',scope,settings:draft,projectId:selected||undefined});
      if(!d?.layers?.[scope])throw Error();
      if((selectedRef.current||null)!==binding.projectId)return false;
      setData(d);setDraft(d.layers[scope]);
      if(d.measurement)hydrateMeasurementPreferences({units:d.effective?.units,measurement:d.measurement});
      setNotice(confirmationMessage(scope,d.project?.name));
      return true;
    }catch{setError('Unable to save. Your selections are still here.');return false;}
    finally{setBusy(false);}
  }

  async function resolvePending(choice){
    const action=pending;
    if(!action)return;
    if(choice==='cancel'){setPending(null);return;}
    if(choice==='save'){
      const saved=await save();
      if(!saved){setPending(null);return;}
    }
    setPending(null);
    if(action.type==='scope')applyScope(action.value);
    else if(action.type==='project')applyProject(action.value);
    else if(action.type==='leave')navigate(action.value);
  }

  const renderNotices=()=><>
    {notice&&<p role="status" className="mt-4 rounded-lg bg-[#EFF5EF] p-3">{notice}</p>}
    {error&&<p role="alert" className="mt-3 text-red-800">{error}</p>}
  </>;

  const renderFields=()=><div className="mt-6">
    <details className="mb-2">
      <summary className="cursor-pointer font-bold">Add a language or regional variant</summary>
      <div className="mt-3 flex flex-wrap gap-2"><input className={field+' flex-1'} aria-label="Language code" value={tag} placeholder="BCP 47 code, e.g. fr-CH" onChange={e=>setTag(e.target.value)}/>
        <button className={button} onClick={()=>add()}>Add option</button>
        {view.canRegister&&<button className="rounded-lg border border-[#213428] px-3 py-2 font-bold" onClick={()=>add(true)}>Add for all accounts</button>}</div>
    </details>
    {fields.map(k=><label key={k} className="grid items-center gap-2 border-t border-[#E4E1DA] py-3 sm:grid-cols-[1fr_1.4fr]">
      <span className="flex flex-wrap items-center gap-2 font-bold">{labels[k]}
        {scope==='project'&&(draft[k]
          ? <span className="rounded bg-[#213428] px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-white">Project override</span>
          : <span className="text-xs font-normal text-[#8A8477]">Inherited</span>)}
      </span>
      <select className={field} value={draft[k]||''} onChange={e=>change({...draft,[k]:e.target.value})}>
        <option value="">Use default · {inherited(k)}</option>
        {(k==='units'?(data.measurement?.systems||['metric']).map(id=>[id,nameOf(id)]):codes).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
    </label>)}
  </div>;

  const renderActions=()=><div className="mt-5 flex flex-wrap items-center justify-between gap-3">
    <button type="button" className="text-sm underline" onClick={()=>change({})}>{scope==='project'?'Restore defaults':'Restore inherited defaults'}</button>
    <button type="button" className={button+' inline-flex items-center gap-2'}
      disabled={!dirty||busy||!ready||(scope==='project'&&!canSaveProject)} onClick={()=>save()}>
      <Check size={16}/>{busy?'Saving…':saveLabel(scope,{accountType:view.accountType,title:title(scope)})}</button>
  </div>;

  const renderLoad=(message,loading='Loading preferences…')=><div className="mt-4">
    {status==='loading'
      ? <p className="text-[#625143]">{loading}</p>
      : <><p role="alert" className="text-red-800">{message}</p>
        <button type="button" className={button+' mt-3'} onClick={()=>setRetry(retry+1)}>Retry</button></>}
  </div>;

  const copyDocumentLanguage=()=>{
    const value=draft.technical||order.slice(order.indexOf(scope)+1).map(key=>data.layers[key]?.technical).find(Boolean)||'en-GB';
    change({...draft,...Object.fromEntries(documents.map(k=>[k,value||'']))});
  };

  return <main className="min-h-screen bg-[#F5F4F0] px-4 py-7 text-[#213428]">
    <div className="mx-auto max-w-4xl space-y-5">
      <LanguageHeader project={data?.project||null} showProject={scope==='project'&&!!selected}
        backLabel={canonical.projectId?'Back to Project':'Back to Projects'} onBack={goBack} disabled={busy}/>
      <p className="rounded-lg border border-[#D7D1C6] bg-[#F0EBE2] p-4 text-[#625143]">The application stays in English. To translate a Technical Report or Client Proposal, open the approved document and choose Translate.</p>

      <div role="tablist" aria-label="Settings scope" className="flex flex-wrap gap-2">
        {tabs.map(k=><button key={k} type="button" role="tab" aria-selected={k===scope} aria-pressed={k===scope} disabled={busy}
          className={'rounded-lg border-2 px-5 py-3 text-base font-bold transition-colors '+(k===scope?'border-[#213428] bg-[#213428] text-white':'border-[#C7C5BE] bg-white text-[#213428] hover:border-[#213428]')}
          onClick={()=>chooseScope(k)}>{title(k)}</button>)}
      </div>

      {scope==='user'&&<section className="rounded-xl border bg-white p-5 sm:p-7">
        <h2 className="text-2xl font-bold">My defaults</h2>
        <p className="mt-1 text-sm text-[#625143]">These settings apply across your projects unless you choose different settings for an individual project.</p>
        <p className="mt-1 text-sm text-[#8A8477]">They are your own defaults and follow you to any device. They do not change your organisation's settings.</p>
        {data?<>{renderNotices()}{renderFields()}{renderActions()}</>:renderLoad('Unable to load language preferences.')}
      </section>}

      {scope!=='user'&&scope!=='project'&&<section className="rounded-xl border bg-white p-5 sm:p-7">
        <h2 className="text-2xl font-bold">{title(scope)}</h2>
        <p className="mt-1 text-sm text-[#625143]">These defaults apply wherever no personal or project preference is set.</p>
        {data?<>{renderNotices()}{renderFields()}{renderActions()}</>:renderLoad('Unable to load language preferences.')}
      </section>}

      {scope==='project'&&<section className="rounded-xl border bg-white p-5 sm:p-7">
        {!selected&&<><h2 className="text-2xl font-bold">Choose a project</h2>
          <p className="mb-4 mt-1 text-sm text-[#625143]">Select a project to manage its document languages.</p></>}
        <ProjectSwitcher projects={projects} status={projectsStatus} selectedId={selected}
          activeProjectId={canonical.projectId} disabled={busy} defaultOpen={!selected}
          onSelect={chooseProject} onRetry={()=>setProjectsRetry(projectsRetry+1)}/>
        {selected&&!data&&renderLoad("Unable to load this project's language preferences.",'Loading project settings…')}
        {selected&&ready&&<>
          {!canSaveProject&&<p className="mt-5 rounded-lg border border-[#D7D1C6] bg-[#F0EBE2] p-3 text-sm">You do not have access to change this project's language settings.</p>}
          {renderNotices()}{renderFields()}
          <button type="button" className="py-2 text-sm font-bold underline" onClick={copyDocumentLanguage}>Copy Technical Report language to all documents</button>
          {renderActions()}
        </>}
      </section>}
      {scope!=='project'&&<LocalPricingSection/>}
    </div>
    <UnsavedChangesDialog open={!!pending} busy={busy} onCancel={()=>resolvePending('cancel')}
      onSave={()=>resolvePending('save')} onDiscard={()=>resolvePending('discard')}/>
  </main>;
}