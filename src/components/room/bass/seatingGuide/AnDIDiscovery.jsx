import React,{useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {Clock3,Check} from 'lucide-react';
import {Dialog,DialogContent,DialogTitle,DialogDescription,DialogTrigger} from '@/components/ui/dialog';
import {GuideBands} from '../../rv/render/BassGuideLegend';
import Segmented from '../../BassGuideSegmented';
import {getDiscovery,subscribeDiscovery} from './discoveryService';
import {paintGuide} from './guidePaint';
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
    if(!compact&&band==='focus'&&zone.area>0) {
      
      ctx.strokeStyle='#296547';ctx.lineWidth=3/scale;ctx.setLineDash([8/scale,5/scale]);
      ctx.strokeRect(zone.x,zone.y,zone.width,zone.depth);
    }
  },[plane,zone,sources,band,compact]);
  return <figure className="flex flex-col gap-2 text-sm">
    <figcaption className="font-semibold">{title} · {qty(sources)}</figcaption>
    <div className="text-[11px] text-center uppercase tracking-wider text-muted-foreground">Screen</div>
    <canvas ref={ref} className={'mx-auto max-w-full border bg-white object-contain '+(compact?'max-h-[160px]':'max-h-[37vh]')} aria-label={title+' — '+describe(result)}/>
    {band==='focus'&&<strong className="text-[#275942]">{zone.area>0?
      metres(zone.area)+' m²'+(compact?'':' · '+metres(zone.width)+' × '+metres(zone.depth)+' m'):'No continuous seating area'}</strong>}
    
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
      <DialogDescription>Both the cabinet sizes and mounting heights are for planning. Listening height is 1.2 m. Your design stays unchanged.</DialogDescription>
      <Segmented label="Discovery frequency range" options={[['focus','30–60 Hz'],['standard','20–120 Hz']]} value={band} onChange={setBand}/>
      <div className={alternative?'grid gap-5 sm:grid-cols-2':'grid justify-center'}>
        <MapView result={standard} title="Best standard" band={band}/>
        {alternative&&<MapView result={alternative} title="AnDI Discovery" band={band}/>}
      </div>
      <div className="flex flex-wrap gap-3 text-xs"><GuideBands/></div>
      <p className="text-xs">{band==='focus'?'Green outlines show the largest continuous 0–3 dB area at least 2.4 m wide and 0.6 m deep.':'The wider range is shown for comparison. The recommendation is based on 30–60 Hz.'}</p>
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

export default function AnDIDiscovery({onApply,disabled=false,applied=false}) {
  const s=useSyncExternalStore(subscribeDiscovery,getDiscovery,getDiscovery);
  if(s.phase==='idle')return null;
  const done=s.phase==='complete',better=s.alternative;
  return <section aria-label="AnDI Discovery" className={'space-y-2 rounded-lg border p-3 text-sm '+(better?'border-[#aecaba] bg-[#eff6f1] text-[#234b36]':'bg-background')}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="flex items-center gap-1 font-semibold">{done&&<Check size={16}/>}AnDI Discovery</h4>
      {s.phase!=='failed'&&<span className="flex items-center gap-2 text-xs">{done?'Search time':s.phase==='waiting'?'Preparing…':'Calculating…'}<Clock started={s.started} elapsed={s.elapsed}/></span>}
    </div>
    {done?<><div role="status" className="space-y-1">
      {better?<><p className="font-semibold">AnDI recommends exploring this arrangement with {qty(better.sources)}.</p>
        <div className="grid grid-cols-2 gap-3 pt-2">
          <MapView result={s.standard} title="Best standard" band="focus" compact/>
          <MapView result={better} title="AnDI Discovery" band="focus" compact/>
        </div>
        <p className="text-xs">{s.percent? s.percent+'% larger continuous listening area · ':''}30–60 Hz · Reference cabinets</p>
        <button type="button" disabled={disabled||applied} onClick={()=>onApply(better)} className="w-full rounded-md bg-[#213428] px-4 py-2 font-semibold text-white disabled:opacity-50">{applied?'Arrangement applied':'Apply AnDI arrangement'}</button>
        <p className="text-xs">Choose this arrangement if it works for your room. Product selection and final bass optimisation follow.</p>
      </>:<>
        <MapView result={s.standard} title="Best standard" band="focus" compact/>
        <p>AnDI found no larger continuous listening area worth changing to.</p>
      </>}
    </div>
      <Comparison result={s}/>
      <p className="text-xs text-muted-foreground">AnDI assessed {count(s.count)} alternative arrangements with reference cabinets and checked {s.checked} in detail.</p>
    </>:<p className="text-xs text-muted-foreground">{progress(s)}</p>}
  </section>;
}
