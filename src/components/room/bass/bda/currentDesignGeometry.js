import { buildPlacementGuideCatalog, resolvePlacementGuide } from '../seatingGuide/placementGuideCatalog';
import { stage1Installation, planningHeightM } from '../stage1/stage1Installation';
import { bassInputAdapter } from '@/components/utils/subwooferInstanceMigration';
import { hasDrawableSubwooferModel } from '@/components/utils/subwooferDrawingAuthority';

export function designGeometry(state, settings, physics) {
  if (!state?.isProjectHydrationReady || state.subwooferInstancesStatus!=='valid' ||
      !Array.isArray(state.subwooferInstances)) return null;
  const active=state.subwooferInstances.filter(s=>s.enabled!==false);
  const planned=!active.length;
  let sources;
  if (planned) {
    if (!settings.enabled && !settings.picks?.[settings.quantity]) return null;
    const catalog=buildPlacementGuideCatalog(state,physics);
    sources=resolvePlacementGuide(catalog,settings.quantity,settings.picks,settings.discoverySelected).current?.sources;
  } else if (active.some(i=>i.model || i.modelKey)) {
    sources=bassInputAdapter(active,{frontOrientation:state.frontSubsCfg?.orientation,rearOrientation:state.rearSubsCfg?.orientation});
    if (sources.length!==active.length || sources.some(s=>!hasDrawableSubwooferModel(s.model,s.orientation))) return {invalid:true};
  } else {
    const {widthM,lengthM}=state.roomDims;
    const install=stage1Installation(state.roomDims);
    sources=active.map(i=>{
      const {x,y}=i.position||{};
      const p=i.positionSource==='recommendation' && (x===0||x===widthM||y===0||y===lengthM)
        ? install.centre({xNorm:x/widthM,yNorm:y/lengthM}) : {x,y};
      return {x:p.x,y:p.y,z:Number(i.bottomHeightM)+planningHeightM/2};
    });
  }
  if (!sources?.length || sources.some(s=>![s.x,s.y,s.z].every(Number.isFinite))) return {invalid:true};
  const centres=sources.map(({x,y,z})=>({x,y,z})).sort((a,b)=>a.y-b.y||a.x-b.x||a.z-b.z);
  const room=state.roomDims;
  const label=centres.every(s=>s.y<0.5)?'Front wall':centres.every(s=>room.lengthM-s.y<0.5)?'Rear wall':
    centres.every(s=>Math.min(s.y,room.lengthM-s.y)<0.5)?'Front and rear walls':'Custom positions';
  return {centres,planned,label};
}

// One-to-one comparison of actual centres, including independent mounting heights.
// The ADI wall coordinates are stored to the nearest millimetre.
export function matchingDesign(centres,options,room) {
  const installation=stage1Installation(room);
  return options.find(o=>{
    if (!o?.ready || o.coordinates?.length!==centres.length) return false;
    const rest=centres.slice();
    return o.coordinates.every(c=>{
      const p=installation.centre({xNorm:c.x/room.widthM,yNorm:c.y/room.lengthM});
      const i=rest.findIndex(s=>['x','y','z'].every(axis=>Math.abs(s[axis]-p[axis])<0.00051));
      if(i<0)return false;
      rest.splice(i,1);
      return true;
    });
  });
}
