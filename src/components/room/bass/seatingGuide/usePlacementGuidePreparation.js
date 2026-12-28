import {useEffect,useMemo} from 'react';
import {useOptionalSharedBassResults} from '@/components/room/bass/bassResultsStore';
import {useGuideSettings,publishGuideLayouts} from './guideStore';
import {buildPlacementGuideCatalog,resolvePlacementGuide} from './placementGuideCatalog';
import {watchDiscovery} from './discoveryService';
import {wantFields} from './fieldService';

// Only physical inputs are watched. Neither ADI tuning nor seats/RSP can
// invalidate this preparatory work. Disabled instances are retained because the
// canonical quantity helper may restore their geometry in an alternative.
export function usePlacementGuideModel(state) {
  const shared=useOptionalSharedBassResults();
  const [{quantity,picks,discoverySelected},update]=useGuideSettings();
  const physics=shared?.authoritative?.normalizedPhysicsOptions;
  const physicalIdentity=JSON.stringify({isProjectHydrationReady:state?.isProjectHydrationReady,
    subwooferInstancesStatus:state?.subwooferInstancesStatus,roomDims:state?.roomDims,
    subwooferInstances:state?.subwooferInstances?.map(({id,model,enabled,position,bottomHeightM,orientation,rotationDeg,legacyGroup,orientationAuthority,positionSource})=>
      ({id,model,enabled,position,bottomHeightM,orientation,rotationDeg,legacyGroup,orientationAuthority,positionSource})),
    frontSubsCfg:{placementMode:state?.frontSubsCfg?.placementMode},rearSubsCfg:{placementMode:state?.rearSubsCfg?.placementMode}});
  const physicsIdentity=JSON.stringify(physics);
  const catalog=useMemo(()=>buildPlacementGuideCatalog(JSON.parse(physicalIdentity),physicsIdentity?JSON.parse(physicsIdentity):null),[physicalIdentity,physicsIdentity]);
  const standardKeys=useMemo(()=>{
    const roomDims=JSON.parse(physicalIdentity).roomDims;
    if(!catalog||!physicsIdentity)return [];
    const ref=buildPlacementGuideCatalog({roomDims,isProjectHydrationReady:true,subwooferInstancesStatus:'valid',subwooferInstances:[]},JSON.parse(physicsIdentity));
    return ref?.entries.map(e=>e.key).sort()||[];
  },[physicalIdentity,physicsIdentity,catalog]);
  return {standardKeys,...resolvePlacementGuide(catalog,quantity,picks,discoverySelected),preliminary:catalog?.preliminary,quantity,update};
}

// Persistent owner inside Room Designer, including when the guide is disabled
// or an elevation is showing. One background worker, active selection priority.
export default function PlacementGuidePreparation({state}) {
  const {current,standard,keys,layouts,standardKeys}=usePlacementGuideModel(state);
  const key=current?.key ?? null;
  const standardKey=standard?.key ?? null;
  const all=JSON.stringify([...new Set([...keys,...standardKeys])]);
  const discoveryKeys=JSON.stringify(standardKeys);
  useEffect(()=>watchDiscovery(JSON.parse(discoveryKeys)),[discoveryKeys]);
  const layoutJson=layouts?JSON.stringify(layouts):null;
  const visible=Boolean(state?.showRoomModesOverlay);
  useEffect(()=>{publishGuideLayouts(layoutJson);},[layoutJson]);
  useEffect(()=>()=>{publishGuideLayouts(null);wantFields([]);},[]);
  useEffect(()=>{
    // Immediate priority for an explicit visible selection. Wait briefly before
    // unrelated background work so room dimension edits do not start a queue.
    if (visible&&key) wantFields([...new Set([key,standardKey].filter(Boolean))],JSON.parse(all));
    else {
      const timer=setTimeout(()=>wantFields([],JSON.parse(all)),250);
      return ()=>clearTimeout(timer);
    }
  },[visible,key,standardKey,all]);
  return null;
}
