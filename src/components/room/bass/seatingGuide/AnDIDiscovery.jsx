import React,{useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {Clock3,Check} from 'lucide-react';
import {Dialog,DialogContent,DialogTitle,DialogDescription,DialogTrigger} from '@/components/ui/dialog';
import {GuideBands} from '../../rv/render/BassGuideLegend';
import Segmented from '../../BassGuideSegmented';
import {getDiscovery,subscribeDiscovery} from './discoveryService';
import {paintGuide} from './guidePaint';
import {getField,fieldVersion,subscribeFields} from './fieldService';
import {listeningArea} from './discoveryArea';
import {getCabinetWidthM,getCabinetDepthM} from '@/components/utils/subwooferInstanceMigration';
import {subHalfExtents} from '../../rv/utils/subWallOrientation';
import {stage1CabinetPlacement} from '../stage1/stage1PhysicalFeasibility';

const metres=n=>n.toFixed(2);
const count=n=>n.toLocaleString('en-GB');
const qty=list=>list.length+' subwoofer'+(list.length===1?'':'s');
function Clock({started,elapsed}) {
  const [,tick]=useState(0);
  useEffect(()=>{
    if(!started)return;
    const timer=setInterval(()=>tick(n=>n+1),1000);
    return ()=>clearInterval(timer);
  },[started]);
  const seconds=Math.floor((elapsed??Date.now()-started)/1000);
  return <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
    <Clock3 size={13}/>{[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')}
  </span>;
}

function describe({sources,field}) {
  const {width,length}=field.focus;
  const join=items=>items.length<2?items[0]:items.slice(0,-1).join(', ')+' and '+items.at(-1);
  const lines=[];
  for(const wall of ['front','rear','left','right','interior']) {
    const group=sources.filter(s=>(s.wall || (s.y<length/2?'front':'rear'))===wall);
    if(!group.length)continue;
    if(wall==='interior') {
      lines.push('Allow space for '+qty(group)+' away from the walls, as shown on the plan.');
    } else if(wall==='left'||wall==='right') {
      lines.push('On the '+wall+' wall, place '+qty(group)+' '+join(group.map(s=>metres(s.y)+' m'))+' from the front.');
    } else {
      const places=group.map(s=>{
        const side=s.x<width/2?'left':'right';
        if(Math.abs(s.x-width/2)<.001)return 'the centre';
        if(Math.abs(s.x/width-.25)<.001||Math.abs(s.x/width-.75)<.001)return 'the quarter point from the '+side;
        if(Math.abs(Math.min(s.x,width-s.x)/width-1/3)<.001)return 'the third point from the '+side;
        return 'the '+side+' corner';
      });
      if(places.length===2 && places.every(p=>p.endsWith('corner')))lines.push('Use both '+wall+' corners.');
      else if(places.length===2 && places[0].split(' from ')[0]===places[1].split(' from ')[0])
        lines.push('Place the '+wall+' pair '+(places[0].includes('quarter')?'a quarter':'a third')+' of the room width in from each side.');
      else lines.push('At the '+wall+', use '+join(places)+'.');
    }
  }
  return lines.join(' ');
}

function MapView({result,band,title,compact=false}) {
  const ref=useRef(null);
  const {sources,zone,field}=result;
  const plane=field[band];
  useEffect(()=>{
    const canvas=ref.current,ctx=canvas.getContext('2d');
    const {width,length}=plane;
    const scale=520/Math.max(width,length);
    canvas.width=Math.max(1,Math.round(scale*width));
    canvas.height=Math.max(1,Math.round(scale*length));
    paintGuide(plane,ctx,canvas.width,canvas.height);
    ctx.scale(scale,scale);
    ctx.fillStyle='#1d3029';
    for(const source of sources) {
      const r=source.rect||stage1CabinetPlacement(source,{widthM:width,lengthM:length});
      if(r)ctx.fillRect(r.x,r.y,r.width,r.height);
    }
    if(band==='focus'&&zone?.area>0) {
      
      ctx.strokeStyle='#296547';ctx.lineWidth=3/scale;ctx.setLineDash([8/scale,5/scale]);
      ctx.strokeRect(zone.x,zone.y,zone.width,zone.depth);
    }
  },[plane,zone,sources,band,compact]);
  return <figure className="flex flex-col gap-2 text-sm">
    <figcaption className="font-semibold">{title} · {qty(sources)}</figcaption>
    <div className="text-[11px] text-center uppercase tracking-wider text-muted-foreground">Screen</div>
    <canvas ref={ref} className={'mx-auto max-w-full border bg-white object-contain '+(compact?'max-h-[160px]':'max-h-[37vh]')} aria-label={title+' — '+describe(result)}/>
    {band==='focus'&&zone&&<strong className="text-[#275942]">{zone.area>0?
      metres(zone.area)+' m²'+(compact?'':' · '+metres(zone.width)+' × '+metres(zone.depth)+' m'):'No consistent area identified'}</strong>}
    
  </figure>;
}

function Comparison({result}) {
  const [band,setBand]=useState('focus');
  const {standard,alternative}=result;
  return <Dialog>
    <DialogTrigger asChild><button type="button" className="text-xs font-semibold underline underline-offset-4">
      {alternative?'Compare placements':'View standard placement'}</button></DialogTrigger>
    <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
      <DialogTitle>AnDI Discovery</DialogTitle>
      <DialogDescription>Planning comparison at 1.2 m listening height, before time alignment or final bass optimisation. Your design stays unchanged.</DialogDescription>
      <Segmented label="Discovery frequency range" options={[['focus','30–60 Hz'],['standard','20–120 Hz']]} value={band} onChange={setBand}/>
      <div className={alternative?'grid gap-5 sm:grid-cols-2':'grid justify-center'}>
        {standard&&<MapView result={standard} title="Symmetrical options" band={band}/>}
        {alternative&&<MapView result={alternative} title="AnDI Discovery" band={band}/>}
      </div>
      <div className="flex flex-wrap gap-3 text-xs"><GuideBands/></div>
      <p className="text-xs">{band==='focus'?'Green outlines show the largest continuous area with consistent predicted bass. This is a seating guide, not a finished performance assessment.':'The wider range is shown for comparison. The recommendation is based on 30–60 Hz.'}</p>
      <p className="text-xs text-muted-foreground">Check clearance, access and sightlines before specifying.</p>
    </DialogContent>
  </Dialog>;
}

function progress(s) {
  switch(s.phase) {
    case 'waiting':return 'Preparing standard placements first. '+s.ready+' of '+s.total+' ready.';
    case 'baseline':return 'Checking reference layout '+s.index+' of '+s.total+'.';
    case 'positions':return 'Preparing subwoofer positions. '+s.positions+' of '+s.total+' ready.';
    case 'screen':return count(s.count)+' alternative arrangements assessed.';
    case 'check':return count(s.count)+' arrangements assessed. Checking the shortlist in detail ('+s.checked+' of '+s.total+').';
    case 'failed':return 'Discovery is unavailable for this room. You can still explore the standard placements.';
    default:return 'Looking for a larger listening area…';
  }
}

// The LEFT preview is the selected standard, never the search's global best.
// Its field is prepared by the existing room-level owner. No search restarts.
function useStandardResult(entry) {
  const key=entry?.key;
  const read=()=>fieldVersion(key);
  useSyncExternalStore(subscribeFields,read,read);
  const field=key&&getField(key);
  return useMemo(()=>{
  if(!entry||!field)return null;
  const {width,length}=field.focus;
  const sources=entry.sources.map(s=>{
    const i=entry.instances?.find(i=>i.enabled!==false&&Math.abs(i.position.x-s.x)<1e-6&&Math.abs(i.position.y-s.y)<1e-6);
    if(!i)return {...s,rect:stage1CabinetPlacement(s,{widthM:width,lengthM:length})};
    const {halfX,halfY}=subHalfExtents(getCabinetWidthM(i.model,i.orientation),getCabinetDepthM(i.model),i.rotationDeg===90||i.rotationDeg===270?90:0);
    return {...s,rect:{x:s.x-halfX,y:s.y-halfY,width:2*halfX,height:2*halfY}};
  });
  return {sources,field,zone:field.complete?listeningArea(field.focus,sources.map(s=>s.rect).filter(Boolean)):null};
  },[entry,field]);
}

function MapChoice({title,result,selected,onClick,disabled,band,pendingText='Preparing map…',quantity}) {
  return <button type="button" aria-label={'Select '+title} aria-pressed={selected}
    disabled={disabled} onClick={onClick}
    className={'flex min-w-0 flex-col gap-2 rounded-lg border p-2.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#296547] disabled:cursor-default '+(selected?'border-[#296547] bg-white ring-1 ring-[#296547]':'border-[#cad8ce] bg-white/60 hover:border-[#296547] hover:bg-white')}>
    {result?<MapView result={result} band={band} title={title} compact/>:
      <><span className="font-semibold">{title}{quantity?' · '+quantity+' subwoofer'+(quantity===1?'':'s'):''}</span>
      <div className="flex min-h-[160px] items-center justify-center px-2 text-center text-xs text-muted-foreground">{pendingText}</div></>}
    <span className={'mt-auto flex items-center gap-1 text-xs font-semibold '+(selected?'text-[#275942]':'text-muted-foreground')}>
      {selected?<><Check size={14}/>Selected</>:disabled?'': 'Select arrangement'}
    </span>
  </button>;
}

export default function AnDIDiscovery({standard:entry,range='focus',onSelectStandard,onApply,disabled=false,applied=false,standardSelected=false}) {
  const s=useSyncExternalStore(subscribeDiscovery,getDiscovery,getDiscovery);
  const standard=useStandardResult(entry);
  if(!entry&&s.phase==='idle')return null;
  const done=s.phase==='complete',better=done?s.alternative:null;
  const band=range==='standard'?'standard':'focus';
  const percent=!entry?.instances&&standard?.zone?.area>0&&better?.zone.area>standard.zone.area?
    Math.round(100*(better.zone.area-standard.zone.area)/standard.zone.area):null;
  return <section aria-label="AnDI Discovery" className={'space-y-3 rounded-lg border p-3 text-sm '+(better?'border-[#aecaba] bg-[#eff6f1] text-[#234b36]':'bg-background')}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="flex items-center gap-1 font-semibold">{done&&<Check size={16}/>}AnDI Discovery</h4>
      {s.phase!=='failed'&&s.phase!=='idle'&&<span className="flex items-center gap-2 text-xs">{done?'Search time':s.phase==='waiting'?'Preparing…':'Calculating…'}<Clock started={s.started} elapsed={s.elapsed}/></span>}
    </div>
    {better&&<p className="font-semibold">AnDI found a larger, consistent listening area with {qty(better.sources)}.</p>}
    <div className="grid grid-cols-2 gap-2">
      <MapChoice title="Symmetrical options" result={standard} quantity={entry?.quantity} band={band}
        selected={standardSelected} onClick={onSelectStandard} disabled={disabled||!entry}/>
      <MapChoice title="AnDI Discovery" result={better} band={band} selected={applied&&!!better}
        onClick={()=>onApply(better)} disabled={disabled||!better}
        pendingText={done?'Standard placements are a good starting point':s.phase==='failed'?'Discovery unavailable':'Calculating…'}/>
    </div>
    {better&&<p className="text-xs">{percent!=null&&percent>0?percent+'% larger consistent listening area · ':''}30–60 Hz assessment · Before time alignment{entry?.instances?' · Discovery uses reference cabinets':''}</p>}
    {better&&<p className="text-xs">Explore this placement if it suits the room. Verify bass performance after product selection and time alignment.</p>}
    {!done&&s.phase!=='idle'&&<p role="status" className="text-xs text-muted-foreground">{progress(s)}</p>}
    {done&&standard?.field?.complete&&<Comparison result={{standard,alternative:better}}/>}
    {done&&<p className="text-xs text-muted-foreground">AnDI assessed {count(s.count)} alternative arrangements with reference cabinets and checked {s.checked} in detail.</p>}
  </section>;
}
