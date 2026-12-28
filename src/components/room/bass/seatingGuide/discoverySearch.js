import { prepareGuide, guideGrid } from './guideField';
import { listeningArea, rankAreas, compareAreas, placementPreference } from './discoveryArea';
import { stage1CabinetPlacement } from '../stage1/stage1PhysicalFeasibility';
import { planningHeightM, stage1Installation } from '../stage1/stage1Installation';
import { prepareModeBank } from '@/bass/core/rewBassEngine';
import { canUseExactRoomPreviewBatch, prepareExactRoomPreviewTransferEvaluator } from '../exactRoomPreviewBatch';
import { REW_SOURCE_CURVES } from '../rewSourceCurves';
import { prepareBassSmoothingGrid } from '../bassGraphSmoothing';
import { guideDepth, CONSISTENCY_SAMPLE_STEP } from './guideAssessment';

const tuning = {gainDb:0, delayMs:0, polarity:0, phaseControlDeg:0};
const geometry = list => list.map(({x,y,z},i)=>({id:'planning-'+i,x,y,z,tuning}));
const identity = list => list.map(({x,y,z})=>[x,y,z].map(v=>v.toFixed(6)).join(',')).sort().join('|');

function positions(roomDims) {
  const nodes=[0,.25,1/3,.5,2/3,.75,1], result=[];
  const installation=stage1Installation(roomDims);
  for(const y of nodes) for(const x of nodes) {
    const rect=stage1CabinetPlacement({x:x*roomDims.widthM,y:y*roomDims.lengthM},roomDims);
    if(!rect?.fits) continue;
    const centre=installation.centre({xNorm:x,yNorm:y});
    if (centre.z+planningHeightM/2>roomDims.heightM) continue;
    const wall=y===0?'front':y===1?'rear':x===0?'left':x===1?'right':'interior';
    result.push({...centre,rect,wall});
  }
  return result;
}

export function feasible(list) {
  if(list.length===4 && list[0].wall!=='interior' && list.every(s=>s.wall===list[0].wall)) return false;
  return list.every(({rect:a},i)=>list.slice(i+1).every(({rect:b})=>
    Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)<=.001 ||
    Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)<=.001));
}

// Shortlist only. Reuse the Guide's complex transfers and smoothing windows.
// Keep only the bins needed for 30–60 Hz. Finalists always go through guideGrid.
export function makeScreen(roomDims, physics, candidates, z, report) {
  const {widthM:width,lengthM:length}=roomDims;
  const nx=2*Math.min(14,Math.ceil(width/.8)), ny=2*Math.min(14,Math.ceil(length/.8));
  const points=Array.from({length:(nx+1)*(ny+1)},(_,i)=>({
    __listenerKey:'p'+i,x:(i%(nx+1))*width/nx,y:Math.floor(i/(nx+1))*length/ny,z
  }));
  const modes=prepareModeBank(roomDims,{...physics,freqMinHz:15,freqMaxHz:200,smoothing:'none',pointsPerOctave:96});
  const banks=[];
  let left, bins, windows;
  for (const candidate of candidates) {
    const sources=geometry([candidate]);
    if(!canUseExactRoomPreviewBatch(physics,sources)) throw Error('Unsupported room settings');
    const evaluate=prepareExactRoomPreviewTransferEvaluator({roomDims,sources,physics,preparedModes:modes,
      pointsPerOctave:96,sourceCurve:REW_SOURCE_CURVES.flat_rew_reference,contiguous:true});
    let re,im;
    for(let offset=0;offset<points.length;offset+=64) {
      const chunk=points.slice(offset,offset+64), result=evaluate(chunk);
      for(let i=0;i<chunk.length;i++) {
        const {freqsHz,complexPressure}=result.byListener.get(chunk[i].__listenerKey).get(0);
        if (!windows) {
          const {bounds}=prepareBassSmoothingGrid(freqsHz.map(frequency=>({frequency,spl:0})),'third');
          const ranges=bounds.filter((_,j)=>freqsHz[j]>=30 && freqsHz[j]<=60);
          left=ranges[0][0];
          bins=ranges[ranges.length-1][1]-left;
          windows=ranges.map(([a,b])=>[a-left,b-left]);
        }
        if (!re) {re=new Float64Array(points.length*bins);im=new Float64Array(re.length);}
        for(let j=0;j<bins;j++) {
          const p=complexPressure[j+left], k=(offset+i)*bins+j;
          re[k]=p.re; im[k]=p.im;
        }
      }
    }
    banks.push({re,im});
    report({phase:'positions',positions:banks.length,total:candidates.length});
  }
  const prefix=new Float64Array(bins+1);
  return ids=>{
    const values=new Float64Array(points.length), list=ids.map(i=>banks[i]);
    const sampleCount=Math.ceil(windows.length/CONSISTENCY_SAMPLE_STEP);
    const spectra=new Float32Array(points.length*sampleCount);
    const reference=94+10*Math.log10(ids.length);
    for(let p=0;p<points.length;p++) {
      const offset=p*bins;
      for(let j=0;j<bins;j++){
        let re=0,im=0;
        for(const bank of list){re+=bank.re[offset+j];im+=bank.im[offset+j];}
        prefix[j+1]=prefix[j]+re*re+im*im;
      }
      let min=Infinity;
      for(let f=0;f<windows.length;f++) {
        const [a,b]=windows[f], power=(prefix[b]-prefix[a])/(b-a);
        min=Math.min(min,power);
        if(f%CONSISTENCY_SAMPLE_STEP===0)spectra[p*sampleCount+f/CONSISTENCY_SAMPLE_STEP]=10*Math.log10(Math.max(power,1e-20));
      }
      values[p]=guideDepth(reference-10*Math.log10(Math.max(min,1e-20)));
    }
    return {width,length,nx,ny,values,spectra,sampleCount};
  };
}

export function discover({standards,roomDims,physicsOptions,z},report=()=>{}) {
  const setup=list=>({roomDims,z,physicsOptions,subsForSimulation:geometry(list)});
  function full(list,field) {
    if(!field?.complete || !field.focus?.spectra) {
      const input=setup(list);
      for(const pass of guideGrid(input,prepareGuide(input))) if(pass?.complete) field=pass;
    }
    if(!field?.complete) throw Error('Incomplete map');
    const zone=listeningArea(field.focus,list.map(s=>s.rect||stage1CabinetPlacement(s,roomDims)).filter(Boolean));
    return {zone,sources:list,field,preference:placementPreference(list,roomDims)};
  }
  const standardKeys=new Set(standards.map(s=>identity(s.sources)));
  const standard=standards.map((s,i)=>{
    if(!s.field?.complete) report({phase:'baseline',index:i+1,total:standards.length});
    return {...full(s.sources,s.field),layout:s.layout,preference:0};
  }).sort(rankAreas)[0];
  if(!standard) throw Error('No comparison available');
  const candidates=positions(roomDims);
  const screen=makeScreen(roomDims,physicsOptions,candidates,z,report);
  const seen=new Set(), pool=[];
  let count=0;
  function assess(ids) {
    ids=[...ids].sort((a,b)=>a-b);
    const key=ids.join(',');
    if(seen.has(key)||new Set(ids).size!==ids.length)return;
    seen.add(key);
    const sources=ids.map(i=>candidates[i]);
    if(!feasible(sources))return;
    const zone=listeningArea(screen(ids),sources.map(s=>s.rect));
    const normal=standardKeys.has(identity(sources));
    pool.push({ids,sources,zone,normal,preference:normal?0:placementPreference(sources,roomDims)});
    if(!normal && ++count%50===0)report({phase:'screen',count});
  }
  for(let i=0;i<candidates.length;i++){
    assess([i]);
    for(let j=i+1;j<candidates.length;j++)assess([i,j]);
  }
  const pairs=pool.filter(e=>e.ids.length===2).sort(rankAreas).slice(0,32);
  for(const a of pairs)for(const b of pairs)assess([...a.ids,...b.ids]);
  let seed=213;
  const index=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/2**32*candidates.length);};
  for(let k=0;k<400;k++)assess([index(),index(),index(),index()]);
  const starts=pool.filter(e=>e.ids.length===4).sort(rankAreas).slice(0,4);
  for(const v of starts)for(let k=0;k<4;k++)for(let i=0;i<candidates.length;i++){
    const ids=v.ids.slice();ids[k]=i;assess(ids);
  }
  const finalists=new Set();
  for(const q of [1,2,4]){
    const group=pool.filter(e=>!e.normal&&e.ids.length===q);
    for(const candidate of group.sort(rankAreas).slice(0,4))finalists.add(candidate);
    // A useful conventional alternative must not be crowded out by unusual
    // candidates which will later face a higher qualification threshold.
    for(const p of [1,2,3]){
      const candidate=group.filter(e=>e.preference===p).sort(rankAreas)[0];
      if(candidate?.zone.area>0)finalists.add(candidate);
    }
  }
  let best=null,checked=0;
  for(const f of finalists) {
    report({phase:'check',count,checked,total:finalists.size});
    const result=full(f.sources);
    if(compareAreas(standard,result).alternative && (!best || rankAreas(result,best)<0)) best=result;
    checked++;
  }
  return {...compareAreas(standard,best),count,checked};
}
