import { canPlanBass } from './guideInputs';
import { layoutCandidates, layoutOf, matchesLayout } from './layoutSelection';
import { validateAppliedInstances } from '../best-layout/validateAppliedInstances';
import { stage1Installation, planningHeightM } from '../stage1/stage1Installation';
import { installedBottomHeights } from '@/components/utils/subwooferMounting';
import { bassInputAdapter } from '@/components/utils/subwooferInstanceMigration';
import { hasDrawableSubwooferModel } from '@/components/utils/subwooferDrawingAuthority';
import { applyPlacementPreset, guideInstalledArrangement, installedWallPlacementOptions } from '@/components/utils/subwooferInstanceCompatibility';

// Placement planning, NOT a calibrated-system prediction or an RP22 result.
// A fixed listening plane makes the map independent of seat XY, ear height,
// priority, RSP, alignment and electronic optimisation. Exact seat checks still
// use the individual listener XYZ. All source geometry remains authoritative.
export const GUIDE_PLANE_HEIGHT_M = 1.2;
const QUANTITIES = [2, 1, 4];
const NEUTRAL = Object.freeze({gainDb:0, delayMs:0, polarity:0, phaseControlDeg:0});
const order = (a,b) => a.y-b.y || a.x-b.x || a.z-b.z;
const geometrySources = sources => [...sources].sort(order).map(({x,y,z},i) => ({id:`guide-${i+1}`,x,y,z,tuning:NEUTRAL}));
const physicalKey = (roomDims, physicsOptions, sources) => sources?.length ? JSON.stringify({
  roomDims, z: GUIDE_PLANE_HEIGHT_M, physicsOptions, subsForSimulation: geometrySources(sources),
}) : null;
const toChoice = mode => mode === 'midpoint' ? 'centre' : mode;
const choices = layout => `${layout.location}|${layout.front ?? ''}|${layout.rear ?? ''}`;
const defaultPick = quantity => quantity === 4 ? {location:'both',front:'quarter',rear:'quarter'}
  : {location:'front',front:quantity === 1 ? 'centre' : 'quarter'};


function knownSources(instances) {
  const sources = bassInputAdapter(instances);
  if (!sources.length || sources.some(s=>!hasDrawableSubwooferModel(s.model,s.orientation) ||
      ![s.x,s.y,s.z].every(Number.isFinite))) return null;
  return sources;
}

// Pure, read-only hypothetical product configurations via the same existing
// canonical placement helpers as the installed controls. No result is committed.
function installedAlternatives(state, roomDims) {
  const all = [];
  // A Discovery may be on a side wall or in the interior. Build the hypothetical
  // standard candidates from the same retained cabinets, facing their front/rear
  // wall. This never edits the actual design.
  let instances = state.subwooferInstances;
  for (const wall of ['front','rear']) {
    const active=instances.filter(i=>i.enabled!==false&&i.legacyGroup===wall);
    if(active.length && !installedWallPlacementOptions(instances,wall,roomDims).options.length) {
      instances=applyPlacementPreset(instances.map(i=>i.legacyGroup===wall ? {...i,rotationDeg:wall==='rear'?180:0} : i),wall,{placementMode:'quarter'},roomDims);
    }
  }
  const catalog = (quantity, location) => {
    const base = guideInstalledArrangement(instances,quantity,location,roomDims,state.frontSubsCfg,state.rearSubsCfg);
    if (!base) return;
    const modes = wall => {
      if (!base.some(i=>i.enabled!==false && i.legacyGroup===wall)) return [null];
      return installedWallPlacementOptions(base,wall,roomDims).options.map(([mode])=>mode);
    };
    const baseSources = knownSources(base);
    const baseFront = installedWallPlacementOptions(base,'front',roomDims).selected;
    const baseRear = installedWallPlacementOptions(base,'rear',roomDims).selected;
    // Prioritise the exact result of a quantity/location button press, including
    // retained custom positions, rather than guessing a new preset.
    if (baseSources && (location==='rear'||baseFront) && (location==='front'||baseRear)) all.push({quantity,location,front:baseFront,rear:baseRear,sources:baseSources,instances:base,preferred:true});
    for (const front of modes('front')) for (const rear of modes('rear')) {
      let next = base;
      if (front) next = applyPlacementPreset(next,'front',{placementMode:front},roomDims);
      if (rear) next = applyPlacementPreset(next,'rear',{placementMode:rear},roomDims);
      const sources = knownSources(next);
      if (sources && validateAppliedInstances(next,roomDims).valid) all.push({quantity,location,front,rear,sources,instances:next});
    }
  };
  for (const q of QUANTITIES) for (const location of q===4?['both']:q===2?['front','rear','both']:['front','rear']) catalog(q,location);
  return all;
}

export function buildPlacementGuideCatalog(state, physicsOptions) {
  const {widthM,lengthM,heightM} = state?.roomDims || {};
  if (!state?.isProjectHydrationReady || state.subwooferInstancesStatus !== 'valid' ||
      !Array.isArray(state.subwooferInstances) || !physicsOptions ||
      ![widthM,lengthM,heightM].every(n=>Number.isFinite(n)&&n>0) || heightM < GUIDE_PLANE_HEIGHT_M) return null;
  const roomDims = {widthM,lengthM,heightM};
  const entry = (quantity,layout,sources) => ({quantity,layout,sources:geometrySources(sources),key:physicalKey(roomDims,physicsOptions,sources)});
  if (canPlanBass(state)) {
    const room = {...roomDims,bottomHeights:installedBottomHeights(state.subwooferInstances)};
    const installation = stage1Installation(room);
    const entries = [];
    for (const quantity of QUANTITIES) {
      // The approved candidate library supplies all buildable physical variations.
      // Each visible choice has a deterministic physical preset, never a seating-
      // dependent winner. A single cabinet uses the left-hand option when offered.
      const byLayout = new Map();
      for (const candidate of layoutCandidates(room,quantity)) {
        const layout = layoutOf(candidate.sources);
        const sources = candidate.sources.map(installation.centre).sort(order);
        if (!sources.every(s=>[s.x,s.y,s.z].every(Number.isFinite))) continue;
        const key = choices(layout);
        const previous = byLayout.get(key);
        const xs = sources.map(s=>s.x);
        const prior = previous?.sources.map(s=>s.x);
        const firstDiff = prior ? xs.findIndex((x,i)=>x!==prior[i]) : -1;
        if (!previous || (firstDiff>=0 && xs[firstDiff]<prior[firstDiff])) byLayout.set(key,entry(quantity,layout,sources));
      }
      entries.push(...byLayout.values());
    }
    const active=state.subwooferInstances.filter(i=>i.enabled!==false);
    const applied=active.length&&active.every(i=>i.positionSource==='discovery')
      ? entry(active.length,defaultPick(active.length),active.map(i=>({x:i.position.x,y:i.position.y,z:Number(i.bottomHeightM)+planningHeightM/2}))) : null;
    return {preliminary:true,entries,applied};
  }
  const current = knownSources(state.subwooferInstances);
  if (!current) return null; // Unknown product: no reference geometry substitution.
  const alternatives = installedAlternatives(state,roomDims).map(({quantity,location,front,rear,sources,preferred,instances})=>({...entry(quantity,{location,front:toChoice(front),rear:toChoice(rear)},sources),preferred,instances}));
  const active=state.subwooferInstances.filter(i=>i.enabled!==false);
  const hasDiscovery=active.length>0&&active.every(i=>i.positionSource==='discovery');
  return {preliminary:false,hasDiscovery,current:entry(current.length,{location: state.subwooferInstances.some(i=>i.enabled!==false&&i.legacyGroup==='front') ? (state.subwooferInstances.some(i=>i.enabled!==false&&i.legacyGroup==='rear')?'both':'front') : 'rear'},current),entries:alternatives};
}

export function resolvePlacementGuide(catalog, quantity, picks, discoverySelected) {
  if (!catalog) return {current:null,keys:[],layouts:null};
  const selectedQuantity = catalog.preliminary || catalog.hasDiscovery ? quantity : catalog.current.quantity;
  const options = catalog.entries.filter(e=>e.quantity===selectedQuantity);
  const pick = picks?.[selectedQuantity];
  const actualStandard = !catalog.preliminary && !catalog.hasDiscovery && options.find(e=>e.key===catalog.current.key);
  const standard = actualStandard || options.find(e=>pick&&matchesLayout(e.layout,pick)) ||
    options.find(e=>matchesLayout(e.layout,defaultPick(selectedQuantity))) || options[0];
  const current = catalog.preliminary ? (catalog.applied&&discoverySelected!==false?catalog.applied:standard) : catalog.current;
  const layouts = {quantity:selectedQuantity,options:options.map(e=>e.layout),current:standard?.layout || defaultPick(selectedQuantity)};
  // Active field first, then likely immediate quantity changes and adjacent
  // wall choices, then the rest. No variant is discarded or ranked acoustically.
  const currentLocation = current?.layout?.location;
  const quick = QUANTITIES.filter(q=>q!==selectedQuantity).flatMap(q=>{
    const choices=catalog.entries.filter(e=>e.quantity===q);
    const saved=picks?.[q];
    if (catalog.preliminary) return [choices.find(e=>saved&&matchesLayout(e.layout,saved)) ||
      choices.find(e=>matchesLayout(e.layout,defaultPick(q))) || choices[0]];
    // Quantity buttons preserve location when possible; four always uses both.
    return [choices.find(e=>e.preferred&&e.layout.location===(q===4?'both':q===1&&currentLocation==='both'?'front':currentLocation)) ||
      choices.find(e=>e.preferred) || choices[0]];
  }).filter(Boolean);
  const same=catalog.entries.filter(e=>e.quantity===selectedQuantity);
  const ordered=[...quick,...same.filter(e=>e.preferred),...same,...catalog.entries];
  return {current,standard,entries:catalog.entries,keys:[...new Set([current?.key,standard?.key,...ordered.map(e=>e.key)].filter(Boolean))],layouts};
}
