// Propose linked control values before screening. Never modify a calculated curve.
// Physical groups are defined independently of tuning and seat importance.
export function mirrorPairs({instances=[],roomDims,seatingPositions=[],integrationContext}={}) {
  const w=Number(roomDims?.widthM ?? roomDims?.width);
  if (!(w>0) || !seatingPositions.length) return [];
  const abs=integrationContext?.physics?.surfaceAbsorption;
  if (abs && abs.left!==abs.right) return [];
  const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7;
  const pair=(a,b)=>close(a.x,w-b.x)&&close(a.y,b.y)&&close(a.z,b.z);
  const maps=(list,compatible)=>list.every(a=>list.some(b=>pair(a,b)&&compatible(a,b)));
  if (!maps(seatingPositions,()=>true) ||
      !maps(integrationContext?.speakerSources || [],(a,b)=>a.modelKey===b.modelKey&&a.channelWeight===b.channelWeight)) return [];
  const subs=instances.filter(s=>s.enabled!==false);
  const pairs=[],used=new Set();
  for (const a of subs) {
    if(used.has(a.id))continue;
    const match=subs.filter(b=>!used.has(b.id)&&a.model===b.model&&a.orientation===b.orientation&&
      close(a.position?.x,w-b.position?.x)&&close(a.position?.y,b.position?.y)&&
      close(a.bottomHeightM,b.bottomHeightM)&&close(((a.rotationDeg+b.rotationDeg)%360+360)%360,0));
    if(match.length!==1)return [];
    const b=match[0];
    used.add(a.id); used.add(b.id);
    if (a!==b) pairs.push(a.position.x<b.position.x?[a.id,b.id]:[b.id,a.id]);
  }
  return pairs;
}
const values=t=>[Number(t.gainDb??0),Number(t.delayMs??0),Number(t.phaseControlDeg??t.phaseAdjust??0),[-1,180].includes(t.polarity)?180:0];
export function linkedSettings(instances,pairs) {
  const byId=new Map(instances.map(s=>[s.id,s]));
  return pairs.every(([a,b])=>byId.has(a)&&byId.has(b)&&values(byId.get(a)).every((v,i)=>v===values(byId.get(b))[i]));
}
export function linkTrials(tuning,indexPairs,side=0) {
  if(!indexPairs.length)return tuning;
  const out=tuning.slice();
  for(const ids of indexPairs){
    const src=tuning[ids[side]];
    const {gainDb,delayMs,phaseControlDeg,polarity}=src;
    const i=ids[1-side];
    out[i]={...tuning[i],gainDb,delayMs,phaseControlDeg,polarity};
  }
  return out;
}
