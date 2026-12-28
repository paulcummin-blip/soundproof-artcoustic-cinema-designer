// Apply only a designer-selected, completed discovery result to canonical instances.
// Discovery uses reference cabinets; actual products must pass physical validation.
import { buildQuantityApplyInstances } from '../optimiserPlan/quantityPlacementApplyAuthority';
import { planningHeightM } from '../stage1/stage1Installation';
import { STAGE1_SYMBOL_MODEL, stage1CabinetPlacement } from '../stage1/stage1PhysicalFeasibility';
import { getCabinetWidthM,getCabinetDepthM,getCabinetHeightM,WALL_BUFFER_M } from '@/components/utils/subwooferInstanceMigration';
import { hasDrawableSubwooferModel } from '@/components/utils/subwooferDrawingAuthority';
import { subHalfExtents } from '@/components/room/rv/utils/subWallOrientation';
import { validateAppliedInstances } from '../best-layout/validateAppliedInstances';
import { defaultBottomHeightM } from '@/components/utils/subwooferMounting';

const rotation = wall => wall === 'left'||wall === 'right' ? 90 : wall === 'rear' ? 180 : 0;
const group = (s,room) => s.wall==='front'?'front':s.wall==='rear'?'rear':s.y<room.lengthM/2?'front':'rear';

// Preserve the assessed centre. When a real cabinet is larger, allow only the
// physical clearance adjustment necessary to install it at that location.
export function fitDiscoveryCentre(instance, room, referenceRect=null) {
  if(!instance.model || !hasDrawableSubwooferModel(instance.model,instance.orientation)) return instance;
  const {halfX,halfY}=subHalfExtents(getCabinetWidthM(instance.model,instance.orientation),getCabinetDepthM(instance.model),instance.rotationDeg===90||instance.rotationDeg===270?90:0);
  const {widthM:W,lengthM:L}=room;
  const {x,y}=instance.position;
  const hx=halfX+WALL_BUFFER_M, hy=halfY+WALL_BUFFER_M;
  // Keep the same wall clearance when substituting a real product for the
  // reference cabinet; interior coordinates keep their assessed centres.
  const ref=subHalfExtents(getCabinetWidthM(STAGE1_SYMBOL_MODEL,'vertical'),getCabinetDepthM(STAGE1_SYMBOL_MODEL),instance.rotationDeg===90||instance.rotationDeg===270?90:0);
  const left=referenceRect?referenceRect.x<=WALL_BUFFER_M+.002:Math.abs(x-ref.halfX-WALL_BUFFER_M)<.002;
  const right=referenceRect?referenceRect.x+referenceRect.width>=W-WALL_BUFFER_M-.002:Math.abs(W-x-ref.halfX-WALL_BUFFER_M)<.002;
  const front=referenceRect?referenceRect.y<=WALL_BUFFER_M+.002:Math.abs(y-ref.halfY-WALL_BUFFER_M)<.002;
  const rear=referenceRect?referenceRect.y+referenceRect.height>=L-WALL_BUFFER_M-.002:Math.abs(L-y-ref.halfY-WALL_BUFFER_M)<.002;
  return {...instance,position:{x:left?hx:right?W-hx:Math.max(hx,Math.min(W-hx,x)),
    y:front?hy:rear?L-hy:Math.max(hy,Math.min(L-hy,y))}};
}

export function prepareDiscoveryArrangement(result, instances, room) {
  const sources=result?.sources;
  if(!result?.field?.complete||!Array.isArray(sources)||![1,2,4].includes(sources.length)||
    result.field.focus?.width!==room?.widthM||result.field.focus?.length!==room?.lengthM||
    !sources.every(s=>s.rect&&[s.x,s.y,s.z].every(Number.isFinite)&&s.z+planningHeightM/2<=room.heightM))
    return {valid:false,reason:'This discovery is no longer current. Please wait for the updated map.'};
  return prepareGuideArrangement(sources,instances,room,'discovery');
}

// The standard entry comes from the shared physical catalogue, not a best-score
// result. It may be chosen before its field completes. Match its exact centres.
export function prepareStandardGuideArrangement(entry,instances,room) {
  const sources=entry?.sources?.map(s=>{
    const wall=s.y<room.lengthM/2?'front':'rear';
    const rect=stage1CabinetPlacement({x:s.x,y:wall==='front'?0:room.lengthM},room);
    return {...s,wall,rect};
  });
  if(!sources?.length||![1,2,4].includes(sources.length)||sources.some(s=>!s.rect||
    ![s.x,s.y,s.z].every(Number.isFinite)||s.z+planningHeightM/2>room.heightM))
    return {valid:false,reason:'This standard placement is no longer available.'};
  if(instances.some(i=>i.enabled!==false&&i.model))
    return {valid:false,reason:'Use the selected product placement.'};
  return prepareGuideArrangement(sources,instances,room,'standard-guide');
}

function prepareGuideArrangement(sources,instances,room,positionSource) {
  const active=instances.filter(i=>i.enabled!==false);
  const installed=active.some(i=>i.model);
  if(installed&&active.some(i=>!hasDrawableSubwooferModel(i.model,i.orientation))) return {valid:false,reason:'Complete the current product selection first.'};
  const coordinates=sources.map(s=>({x:s.x,y:s.y,placement:group(s,room)}));
  const built=buildQuantityApplyInstances({coordinates,quantity:sources.length,instances,
    defaults:{roomDims:room},frontCoords:coordinates.filter(c=>c.placement==='front'),rearCoords:coordinates.filter(c=>c.placement==='rear')});
  if(!built.valid)return {valid:false,reason:'The arrangement could not be applied.'};
  const original=new Map(active.map(i=>[i.id,i]));
  const matched=new Set(built.instances.filter(i=>i.enabled!==false&&original.has(i.id)).map(i=>i.id));
  const unused=active.filter(i=>!matched.has(i.id));
  const used=new Set();
  const next=built.instances.filter(i=>i.enabled!==false).map((slot,index)=>{
    const s=sources[index],g=group(s,room);
    const exact=original.get(slot.id);
    // Keep matched identities and heights. Relocating an existing product is
    // preferable to silently changing the specification.
    const moved=exact||unused.filter(i=>!used.has(i.id)).sort((a,b)=>
      Number(b.legacyGroup===g)-Number(a.legacyGroup===g)||
      Math.hypot(a.position.x-s.x,a.position.y-s.y)-Math.hypot(b.position.x-s.x,b.position.y-s.y))[0];
    if(moved)used.add(moved.id);
    const exemplar=installed?(moved||active.find(i=>i.legacyGroup===g)||active[0]):null;
    const record={...slot,...(moved||{}),enabled:true,model:exemplar?.model||null,
      orientation:exemplar?.orientation||'vertical',legacyGroup:g,position:{x:s.x,y:s.y},
      rotationDeg:rotation(s.wall),bottomHeightM:positionSource==='standard-guide'?s.z-planningHeightM/2:exact?exact.bottomHeightM:defaultBottomHeightM(s.wall==='front'),
      positionSource,symmetryLinkId:null};
    if('group' in record)record.group=g;
    return fitDiscoveryCentre(record,room,s.rect);
  });
  const remaining=instances.filter(i=>!next.some(n=>n.id===i.id)).map(i=>({...i,enabled:false}));
  const all=[...next,...remaining];
  // Reference envelopes are intentionally used only for product-free planning.
  const check=all.map(i=>({...i,model:i.model||STAGE1_SYMBOL_MODEL}));
  if(check.some(i=>i.enabled!==false&&Number(i.bottomHeightM)+getCabinetHeightM(i.model,i.orientation)>room.heightM))
    return {valid:false,reason:'The selected cabinets do not fit at these heights.'};
  const validation=validateAppliedInstances(check,room);
  return validation.valid?{valid:true,instances:all}: {valid:false,reason:validation.reason};
}
