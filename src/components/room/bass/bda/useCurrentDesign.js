import {useEffect,useMemo,useState} from 'react';
import { useGuideSettings } from '../seatingGuide/guideStore';
import {designGeometry,matchingDesign} from './currentDesignGeometry';

export default function useCurrentDesign(state,context,options,projectId,versionId) {
  const [settings]=useGuideSettings();
  const [answer,setAnswer]=useState(null);
  const geometry=useMemo(()=>context && designGeometry(state,settings,context.physicsOptions),
    [context,settings,state?.subwooferInstances,state?.subwooferInstancesStatus,state?.roomDims,
     state?.isProjectHydrationReady,state?.frontSubsCfg?.orientation,state?.rearSubsCfg?.orientation]);
  const centres=geometry?.centres;
  const same=centres && matchingDesign(centres,options,context.roomDims);
  const key=centres && !same ? JSON.stringify({projectId,versionId,context,centres}) : null;
  useEffect(()=>{
    if (!key) return;
    let active=true, worker;
    const finish=option=>{
      if (active) setAnswer({key,option});
      worker?.terminate();
    };
    try {
      worker=new Worker(new URL('./currentDesign.worker.js',import.meta.url),{type:'module'});
      worker.onmessage=e=>finish(e.data);
      worker.onerror=()=>finish(null);
      worker.onmessageerror=()=>finish(null);
      worker.postMessage(JSON.parse(key));
    } catch {finish(null);}
    return ()=>{active=false; worker?.terminate();};
  },[key]);
  const result=same || (key && answer?.key===key ? answer.option : null);
  const current=useMemo(()=>result ? {...result,isCurrent:true,planned:geometry.planned,
    familyLabel:same?result.familyLabel:geometry.label} : null,[result,geometry?.planned,geometry?.label,same]);
  return {current,geometry,pending:!!key && answer?.key!==key,
    failed:geometry?.invalid || (!!key && answer?.key===key && !result)};
}
