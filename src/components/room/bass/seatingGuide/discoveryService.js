import {subscribeFields,getField,fieldFailed} from './fieldService';
import {buildPlacementGuideCatalog} from './placementGuideCatalog';

const listeners=new Set(), recent=new Map();
const empty={phase:'idle'};
let state=empty;
export const subscribeDiscovery=fn=>{listeners.add(fn);return ()=>listeners.delete(fn);};
export const getDiscovery=()=>state;
function publish(value) {
  state=value;
  listeners.forEach(fn=>fn());
}

// One Room Designer owner. A closed panel never owns or restarts a search.
// Only reuse complete comparisons for identical room, plane and physics.
export function watchDiscovery(keys) {
  if (!keys.length) {publish(empty);return;}
  let stopped=false,worker,unsubscribe;
  const {roomDims,z,physicsOptions}=JSON.parse(keys[0]);
  const identity=JSON.stringify({roomDims,z,physicsOptions});
  const waitingSince=Date.now();
  function finish(result) {
    if(stopped)return;
    stopped=true;
    unsubscribe?.();
    worker?.terminate();
    publish(result);
  }
  function check() {
    if(stopped||worker)return;
    if(keys.some(fieldFailed)) return finish({phase:'failed'});
    const ready=keys.filter(k=>getField(k)?.complete).length;
    if(ready<keys.length) {
      if(state.phase!=='waiting'||state.ready!==ready||state.started!==waitingSince)
        publish({phase:'waiting',started:waitingSince,ready,total:keys.length});
      return;
    }
    unsubscribe?.();
    if(recent.has(identity))return finish(recent.get(identity));
    const started=Date.now();
    try {
      // Compare like for like even when the open design has installed products.
      const {entries}=buildPlacementGuideCatalog({roomDims,isProjectHydrationReady:true,
        subwooferInstancesStatus:'valid',subwooferInstances:[]},physicsOptions);
      const standards=entries.map(({key,sources,layout})=>({sources,layout,field:getField(key)}));
      publish({phase:'starting',started});
      worker=new Worker(new URL('./discovery.worker.js',import.meta.url),{type:'module'});
      worker.onerror=()=>finish({phase:'failed'});
      worker.onmessage=({data})=>{
        if(stopped)return;
        if(data.phase==='failed')return finish(data);
        if(data.phase!=='complete')return publish({...data,started});
        const result={...data,elapsed:Date.now()-started};
        recent.set(identity,result);
        if(recent.size>3) recent.delete(recent.keys().next().value);
        finish(result);
      };
      worker.postMessage({roomDims,z,physicsOptions,standards});
    } catch { finish({phase:'failed'}); }
  }
  unsubscribe=subscribeFields(check);
  check();
  return ()=>{stopped=true;unsubscribe();worker?.terminate();publish(empty);};
}
