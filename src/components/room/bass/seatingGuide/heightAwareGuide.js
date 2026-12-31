// UAT-09B: select physical listening planes, not a new acoustic assessment.
// Seat Z is absolute. Platform construction/height is deliberately not an input.
import { listenerPosition } from './guideInputs';

export function guideListeners(seats, rowEarHeights = []) {
  return (seats || []).map(seat => {
    const index = Number(seat.rowNumber ?? seat.row ?? 1) - 1;
    const z = seat.z ?? seat.earHeightM ?? seat.position?.z ?? rowEarHeights[index];
    return listenerPosition({...seat, z});
  });
}

export function listeningHeights(positions, rowEarHeights, ceiling) {
  const heights = [...new Set(positions.length ? positions.map(p=>p.z) : [rowEarHeights?.[0] ?? 1.2])];
  return heights.every(z=>Number.isFinite(z)&&z>0&&z<=ceiling) ? heights.sort((a,b)=>a-b) : [];
}

export function heightFieldKey(key,z) {
  if(!key)return null;
  const setup=JSON.parse(key);
  return setup.z===z ? key : JSON.stringify({...setup,z});
}

// Active planes first; prepare all standard choices at only the first occupied
// height, with additional planes for the two likely quantity alternatives.
export function heightFieldRequests(key,standardKey,keys,heights) {
  if(!heights.length)return {active:[],background:[]};
  const active=[...new Set([key,standardKey].filter(Boolean).flatMap(k=>heights.map(z=>heightFieldKey(k,z))))];
  const background=[...new Set([
    ...keys.slice(0,3).flatMap(k=>heights.map(z=>heightFieldKey(k,z))),
    ...keys.map(k=>heightFieldKey(k,heights[0])),
  ])].filter(k=>!active.includes(k));
  return {active,background};
}

// Row areas are a plan-view approximation, not a physical riser model.
// Straight rows use their longitudinal boundaries; irregular seating uses
// nearest occupied XY, so every occupied location selects its own plane.
export function heightRegions(positions,heights,rowNumbers=[]) {
  const byY=new Map(),byRow=new Map();
  for(const [i,p] of positions.entries()) {
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y))return null;
    const set=byY.get(p.y)||new Set();set.add(p.z);byY.set(p.y,set);
    if(rowNumbers[i]!=null){
      const ys=byRow.get(rowNumbers[i])||new Set();ys.add(p.y);byRow.set(rowNumbers[i],ys);
    }
  }
  const straight=[...byY.values()].every(s=>s.size===1)&&[...byRow.values()].every(ys=>ys.size===1);
  const anchors=straight ? [...byY].map(([y,zs])=>({y,z:[...zs][0]})).sort((a,b)=>a.y-b.y) : positions;
  return {straight,anchors:anchors.length?anchors:[{y:0,z:heights[0]}]};
}

export function heightSelection(regions,x,y) {
  let first=null, second=null, d1=Infinity,d2=Infinity;
  const distance=p=>regions.straight?Math.abs(y-p.y):(x-p.x)**2+(y-p.y)**2;
  for(const p of regions.anchors) {
    const d=distance(p);
    if(d<d1){first=p;d1=d;}
  }
  for(const p of regions.anchors) {
    if(p.z===first.z)continue;
    const d=distance(p);
    if(d<d2){second=p;d2=d;}
  }
  // Display ink only: a small fade near the bisector, never near an occupied
  // row/seat. No blending of risk scores or response evidence.
  if(!regions.straight){d1=Math.sqrt(d1);d2=Math.sqrt(d2);}
  const blend=second&&d1>0.15?0.5*Math.max(0,1-(d2-d1)/0.16):0;
  return {z:first.z,other:second?.z,blend};
}
