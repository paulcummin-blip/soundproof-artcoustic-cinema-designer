import {useEffect,useMemo} from 'react';
import {useOptionalSharedBassResults} from '@/components/room/bass/bassResultsStore';
import {useGuideSettings,publishGuideLayouts} from './guideStore';
import {buildPlacementGuideCatalog,resolvePlacementGuide} from './placementGuideCatalog';
import {wantFields} from './fieldService';
import {guideListeners,listeningHeights,heightFieldRequests} from './heightAwareGuide';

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
  return {...resolvePlacementGuide(catalog,quantity,picks,discoverySelected),preliminary:catalog?.preliminary,quantity,update};
}

// Persistent owner inside Room Designer, including when the guide is disabled
// or an elevation is showing. Standard maps only, active selection priority.
export default function PlacementGuidePreparation({state}) {
  const {current,standard,keys,layouts}=usePlacementGuideModel(state);
  const key=current?.key ?? null;
  const standardKey=standard?.key ?? null;
  const heights=listeningHeights(guideListeners(state?.seatingPositions,state?.rowEarHeights),state?.rowEarHeights,state?.roomDims?.heightM);
  const requests=JSON.stringify(heightFieldRequests(key,standardKey,keys||[],heights));
  const layoutJson=layouts?JSON.stringify(layouts):null;
  const visible=Boolean(state?.showRoomModesOverlay);
  useEffect(()=>{publishGuideLayouts(layoutJson);},[layoutJson]);
  useEffect(()=>()=>{publishGuideLayouts(null);wantFields([]);},[]);
  useEffect(()=>{
    // Immediate priority for an explicit visible selection. Wait briefly before
    // unrelated background work so room dimension edits do not start a queue.
    const {active,background}=JSON.parse(requests);
    if (visible&&key) wantFields(active,background);
    else {
      const timer=setTimeout(()=>wantFields([], [...active,...background]),250);
      return ()=>clearTimeout(timer);
    }
  },[visible,key,requests]);
  return null;
}
