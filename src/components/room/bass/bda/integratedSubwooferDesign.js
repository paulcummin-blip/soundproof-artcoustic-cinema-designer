// Draft-to-installation boundary for Subwoofer Design. No writes or acoustic
// calculations: the caller commits exactly once through the existing authority.
import { buildQuantityApplyInstances } from '../optimiserPlan/quantityPlacementApplyAuthority';
import { prepareStandardGuideArrangement } from '../seatingGuide/discoveryApply';
import { installedBottomHeights } from '@/components/utils/subwooferMounting';
import { applyGroupModelSelection } from '@/components/utils/subwooferModelSelection';
import { hasDrawableSubwooferModel, resolveGroupModelDisplay } from '@/components/utils/subwooferDrawingAuthority';
import { subwooferModelKey } from '@/components/utils/subwooferDisplayLabel';
import { getCabinetWidthM, getCabinetDepthM, getCabinetHeightM, WALL_BUFFER_M } from '@/components/utils/subwooferInstanceMigration';
import { subHalfExtents } from '@/components/room/rv/utils/subWallOrientation';
import { stage1InstalledCentre } from './stage1InstalledGeometry';
import { STAGE1_SYMBOL_MODEL } from '../stage1/stage1PhysicalFeasibility';
import { validateAppliedInstances } from '../best-layout/validateAppliedInstances';
import { allowsAutomaticPlacement } from '../improveBassV2/lateralPlacementPolicy';
import { hasFrontLcrSubClash } from '@/components/room/lcrFrontStageSeed';
import { resolveScreenFrameGeometry } from '@/components/models/screen/screenFrameGeometry';

export const DESIGN_MODELS = ['sub2-12','sub3-12','sub4-12'];
export const WALL_GROUPS = ['front','rear'];
const groupOf = i => i.legacyGroup ?? i.group;
const active = instances => (instances || []).filter(i => i && i.enabled !== false);
const onWall = (point, room) => point.y < room.lengthM / 2 ? 'front' : 'rear';
const validModel = (model, orientation) => hasDrawableSubwooferModel(model, orientation);
const extents = (i, model=i.model) => subHalfExtents(getCabinetWidthM(model,i.orientation),getCabinetDepthM(model),[90,270].includes(i.rotationDeg)?90:0);
const fail = reason => ({valid:false,reason});

export function installedDesignIdentity(instances) {
  return JSON.stringify(active(instances).map(i=>JSON.stringify([
    i.id,groupOf(i),subwooferModelKey(i.model),i.orientation??null,i.rotationDeg??0,
    i.position?.x,i.position?.y,i.bottomHeightM,i.positionSource??null,
    i.gainDb??0,i.delayMs??0,i.polarity??1,i.phaseControlDeg??i.phaseAdjust??0,
  ])).sort());
}

// Physical no-op: don't change IDs, saved tuning, placement provenance or
// trigger recalculation solely because the same installation was reselected.
function physicalIdentity(instances) {
  const mm=v=>Number.isFinite(v)?Math.round(v*1000000):null;
  return JSON.stringify(active(instances).map(i=>JSON.stringify([
    groupOf(i),subwooferModelKey(i.model),i.orientation||'vertical',i.rotationDeg??0,
    mm(i.position?.x),mm(i.position?.y),mm(i.bottomHeightM),
  ])).sort());
}

export function layoutModelCounts(mode, option, centres, instances, room) {
  const groups = mode==='installed' ? active(instances).map(groupOf)
    : mode==='planned' ? (centres||[]).map(p=>onWall(p,room))
    : (option?.coordinates||[]).map(p=>p.placement);
  return Object.fromEntries(WALL_GROUPS.map(g=>[g,groups.filter(x=>x===g).length]));
}

export function defaultLayoutModels(instances, frontCfg, rearCfg) {
  return Object.fromEntries(WALL_GROUPS.map(g=>{
    const group=active(instances).filter(i=>groupOf(i)===g);
    const cfg=g==='front'?frontCfg:rearCfg;
    const value=group.length?resolveGroupModelDisplay(group):subwooferModelKey(cfg?.model);
    return [g,value==='__mixed__'||DESIGN_MODELS.includes(value)?value:''];
  }));
}

// A dimensional change at an actual adjacent wall may adjust the clearance.
// An interior coordinate must never be silently clamped to fit a larger model.
function preservesLocation(before, after, room, referenceModel) {
  const p=before.position, q=after.position;
  const e=extents(before,referenceModel||before.model);
  const near=(a,b)=>Math.abs(a-b)<=0.002;
  const allowed=(old,next,limit,half)=>near(old,next)||near(old,0)||near(old,limit)||
    near(old,half+WALL_BUFFER_M)||near(old,limit-half-WALL_BUFFER_M);
  return allowed(p.x,q.x,room.widthM,e.halfX)&&allowed(p.y,q.y,room.lengthM,e.halfY);
}

function lockedScreenClash(instances,room,designState) {
  if(!designState?.screenPlaneLocked || !Number.isFinite(designState.lockedScreenFrontPlaneM) || !designState.screen) return false;
  const frame=resolveScreenFrameGeometry(designState.screen);
  const y=designState.lockedScreenFrontPlaneM;
  const minX=(room.widthM-frame.overallWidthM)/2, maxX=room.widthM-minX;
  // Physical screen body thickness matches the existing room screen renderer.
  return active(instances).filter(i=>groupOf(i)==='front').some(i=>{
    const e=extents(i);
    return i.position.x+e.halfX>minX && i.position.x-e.halfX<maxX &&
      i.position.y+e.halfY>y && i.position.y-e.halfY<y+0.02 &&
      i.bottomHeightM<frame.frameTopM && i.bottomHeightM+getCabinetHeightM(i.model,i.orientation)>frame.frameBottomM;
  });
}

// A front-stage cabinet overlap is installation advice, not an acoustic
// layout veto. Check the actual proposed/installed cabinet geometry, not the
// model-independent discovery symbols; never move a cabinet automatically.
export function frontCabinetClash(instances,frontCfg,designState) {
  return hasFrontLcrSubClash({speakers:designState?.speakerSystem?.placedSpeakers,
    frontSubs:active(instances).filter(i=>validModel(i.model,i.orientation)).map(i=>({...i,group:groupOf(i)})),
    frontSubsCfg:frontCfg});
}

export function prepareIntegratedSubwooferDesign({mode,option,centres,instances=[],models={},room,frontCfg,rearCfg,designState}) {
  if(!room || ![room.widthM,room.lengthM,room.heightM].every(v=>Number.isFinite(v)&&v>0)) return fail('Room dimensions are not ready.');
  const installed=active(instances), counts=layoutModelCounts(mode,option,centres,instances,room);
  if(!counts.front&&!counts.rear) return fail('No subwoofer positions are available.');
  let next;
  if(mode==='installed') {
    next=instances;
  } else if(mode==='planned') {
    if(installed.length) return fail('The layout has changed. Review the updated comparison.');
    const result=prepareStandardGuideArrangement({sources:centres},instances,room);
    if(!result.valid) return fail(result.reason);
    next=result.instances;
  } else {
    const coords=(option?.coordinates||[]).map(c=>({x:Number(c.x),y:Number(c.y),placement:c.placement}));
    if(coords.length!==option?.quantity || counts.front+counts.rear!==coords.length ||
       ![1,2,4].includes(option?.quantity) || !allowsAutomaticPlacement(coords,room,option.quantity))
      return fail('ADI needs to refresh this recommendation. Your layout has not changed.');
    const built=buildQuantityApplyInstances({coordinates:coords,quantity:option.quantity,instances,
      defaults:{model:null,bottomHeightM:installedBottomHeights(instances),roomDims:room,
        frontOrientation:frontCfg?.orientation||'vertical',rearOrientation:rearCfg?.orientation||'vertical'},
      frontCoords:coords.filter(c=>c.placement==='front'),rearCoords:coords.filter(c=>c.placement==='rear')});
    if(!built.valid) return fail('The layout could not be applied exactly. No changes were made.');
    next=built.instances;
  }

  // A mixed group is never implicitly replaced. Keep it only when every
  // target cabinet corresponds to the original enabled group.
  for(const g of WALL_GROUPS) {
    if(!counts[g]) continue;
    const value=models[g], targets=active(next).filter(i=>groupOf(i)===g);
    const original=installed.filter(i=>groupOf(i)===g);
    if(value==='__mixed__') {
      if(targets.length!==original.length || targets.some(i=>!original.some(o=>o.id===i.id&&validModel(o.model,o.orientation))))
        return fail('Choose a model for the new '+g+' arrangement. Existing mixed products have not been changed.');
    } else if(!DESIGN_MODELS.includes(value)) return fail('Select a model for the '+g+' subwoofers.');
  }
  try {
    if(mode==='alternative') {
      next=next.map(i=>{
        if(i.enabled===false) return i;
        const value=models[groupOf(i)];
        const chosen={...i,model:value==='__mixed__'?i.model:value,orientation:i.orientation||'vertical',
          orientationAuthority:'instance',positionSource:'recommendation'};
        const centre=stage1InstalledCentre(chosen.position,chosen,room);
        // In the automatic catalogue an exact corner is a wall reference;
        // any other lateral shift would change the evaluated position.
        if(Math.abs(centre.x-i.position.x)>0.001 && i.position.x>0.001 && i.position.x<room.widthM-0.001)
          throw new Error('The selected cabinet is too wide for this position. Choose another model or layout.');
        return {...chosen,position:{x:centre.x,y:centre.y}};
      });
    } else {
      // Reuse existing model-selection semantics, including the special
      // reference-cabinet conversion for guide positions.
      for(const g of WALL_GROUPS) {
        if(!counts[g]||models[g]==='__mixed__') continue;
        const before=next;
        const cfg=g==='front'?frontCfg:rearCfg;
        if(active(before).filter(i=>groupOf(i)===g).every(i=>subwooferModelKey(i.model)===models[g])) continue;
        const changed=applyGroupModelSelection(before,g,models[g],room,cfg?.orientation||'vertical');
        next=changed.map(i=>{
          if(i.enabled===false) return before.find(o=>o.id===i.id)||i;
          if(groupOf(i)!==g) return i;
          const original=before.find(o=>o.id===i.id);
          const placeholder=original&&!original.model;
          if(original&&!preservesLocation(original,i,room,placeholder?STAGE1_SYMBOL_MODEL:original.model))
            throw new Error('The selected cabinet does not fit the existing position. Choose another model or adjust the layout.');
          return {...i,orientation:i.orientation||cfg?.orientation||'vertical',orientationAuthority:'instance'};
        });
      }
    }
  } catch(e) {return fail(e.message);}
  if(active(next).every(i=>validModel(i.model,i.orientation))&&physicalIdentity(next)===physicalIdentity(instances))
    return {valid:true,unchanged:true,instances,frontCabinetClash:frontCabinetClash(instances,frontCfg,designState)};
  const proposed=active(next);
  if(proposed.length!==counts.front+counts.rear || proposed.some(i=>!validModel(i.model,i.orientation)))
    return fail('Select a valid Artcoustic model for every subwoofer.');
  if(proposed.some(i=>!Number.isFinite(i.bottomHeightM)||i.bottomHeightM<0||
    i.bottomHeightM+getCabinetHeightM(i.model,i.orientation)>room.heightM+0.000001))
    return fail('A selected cabinet does not fit at its mounting height.');
  if(mode!=='installed'&&!allowsAutomaticPlacement(proposed.map(i=>i.position),room,proposed.length))
    return fail('The selected cabinets do not fit symmetrically at these positions.');
  const validation=validateAppliedInstances(next,room);
  if(!validation.valid) return fail(validation.reason);
  if(lockedScreenClash(next,room,designState)) return fail('A selected cabinet clashes with the locked screen. Choose another model or layout.');
  return {valid:true,unchanged:false,instances:next,frontCabinetClash:frontCabinetClash(next,frontCfg,designState)};
}
