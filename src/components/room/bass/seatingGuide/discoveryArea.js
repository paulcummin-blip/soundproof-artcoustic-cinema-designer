// SEAT-16F: advisory placement-only, never an RP22 result. A continuous
// practical rectangle must have both adequate output and consistent response.
// The 0–7 inclusive integer Guide bands mean a smoothed deficit below 8 dB.
// The 6 dB spatial limit is a trial planning criterion, NOT an RP22 threshold.
export const PLANNING_LOSS_BAND = 7;
export const PLANNING_SPREAD_DB = 6;
const empty = () => ({area:0,width:0,depth:0,x:0,y:0,spread:null,clear:0});
const cache = new WeakMap();

export function listeningArea(plane, blocked = []) {
  const {width,length,nx,ny,values,spectra,sampleCount:n} = plane;
  // Never infer consistency from a loss-only map or incomplete samples.
  if (!n || spectra?.length !== values.length*n) return empty();
  const key=JSON.stringify(blocked);
  const saved=cache.get(plane);
  if (saved?.key===key) return saved.zone;
  const dx=width/nx,dy=length/ny,S=nx+1;
  const good=new Uint8Array(nx*ny);
  const valid=new Uint8Array(values.length);
  for(let p=0;p<values.length;p++) {
    let ok=Number.isFinite(values[p])&&values[p]<=PLANNING_LOSS_BAND;
    for(let f=0;ok&&f<n;f++)ok=Number.isFinite(spectra[p*n+f]);
    valid[p]=ok?1:0;
  }
  let clear=0,best=empty();
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const left=i*dx,right=left+dx,top=j*dy,bottom=top+dy;
    const a=j*S+i,b=a+S;
    if(left>=.6-1e-8&&right<=width-.6+1e-8&&top>=1.2-1e-8&&bottom<=length-.6+1e-8&&
      valid[a]&&valid[a+1]&&valid[b]&&valid[b+1]&&
      !blocked.some(r=>left<r.x+r.width+.15&&right>r.x-.15&&top<r.y+r.height+.15&&bottom>r.y-.15)){
      good[j*nx+i]=1;clear++;
    }
  }
  // Row-pair sweep. Maintain min/max at each column for the complete vertical
  // span; widen only within consecutive buildable cells. Extending a rectangle
  // cannot improve its worst frequency-by-frequency spatial spread.
  const colMin=new Float32Array(S*n),colMax=new Float32Array(S*n);
  const mi=new Float32Array(n),ma=new Float32Array(n);
  const allowed=new Uint8Array(nx);
  const minWidth=Math.ceil((2.4-1e-8)/dx),minDepth=Math.ceil((.6-1e-8)/dy);
  for(let top=0;top<ny;top++){
    if(top*dy<1.2-1e-8)continue;
    allowed.fill(1);
    colMin.set(spectra.subarray(top*S*n,(top+1)*S*n));colMax.set(colMin);
    for(let bottom=top;bottom<ny&&(bottom+1)*dy<=length-.6+1e-8;bottom++){
      const h=bottom-top+1;
      let run=0,longest=0;
      for(let i=0;i<nx;i++){
        allowed[i]&=good[bottom*nx+i];
        run=allowed[i]?run+1:0;longest=Math.max(longest,run);
      }
      if(longest<minWidth)break;
      const off=(bottom+1)*S*n;
      for(let k=0;k<S*n;k++){
        const v=spectra[off+k];
        if(v<colMin[k])colMin[k]=v;
        if(v>colMax[k])colMax[k]=v;
      }
      if(h<minDepth||longest*dx*h*dy<best.area-1e-8)continue;
      let end=0;
      for(let left=0;left<nx;left++){
        if(!allowed[left])continue;
        if(end<=left){end=left;while(end<nx&&allowed[end])end++;}
        if(end-left<minWidth||(end-left)*dx*h*dy<best.area-1e-8)continue;
        mi.set(colMin.subarray(left*n,(left+1)*n));
        ma.set(colMax.subarray(left*n,(left+1)*n));
        for(let right=left+1;right<=end;right++){
          let spread=0;
          for(let f=0;f<n;f++){
            const k=right*n+f;
            mi[f]=Math.min(mi[f],colMin[k]);ma[f]=Math.max(ma[f],colMax[k]);
            spread=Math.max(spread,ma[f]-mi[f]);
          }
          if(spread>PLANNING_SPREAD_DB+1e-5)break;
          const w=(right-left)*dx,d=h*dy,area=w*d;
          if(right-left>=minWidth&&(area>best.area+1e-8||
            (Math.abs(area-best.area)<1e-8&&(spread<(best.spread??Infinity)-1e-5||
            (Math.abs(spread-(best.spread??Infinity))<1e-5&&w>best.width)))))
            best={area,width:w,depth:d,x:left*dx,y:top*dy,spread,clear:0};
        }
      }
    }
  }
  const zone={...best,clear:clear*dx*dy};
  cache.set(plane,{key,zone});
  return zone;
}

// Preference applies only when comparing similar areas and when qualifying
// non-standard discoveries. Approved symmetrical options remain the benchmark.
export function placementPreference(sources, room) {
  if(!sources?.length)return 3;
  const mirrored=(axis,size)=>{
    const other=axis==='x'?'y':'x';
    return sources.every(s=>sources.some(t=>Math.abs(s[axis]+t[axis]-size)<.002&&Math.abs(s[other]-t[other])<.002));
  };
  if(sources.some(s=>s.wall==='interior')) return 3;
  if(mirrored('x',room.widthM)||mirrored('y',room.lengthM))return 1;
  return 2;
}
export const rankAreas=(a,b)=>b.zone.area-a.zone.area ||
  (a.preference??0)-(b.preference??0) ||
  (a.zone.spread??Infinity)-(b.zone.spread??Infinity) ||
  a.sources.length-b.sources.length || b.zone.clear-a.zone.clear;

export function compareAreas(standard, alternative) {
  const gain=(alternative?.zone.area||0)-standard.zone.area;
  // Practical boundaries first. Increasingly unconventional layouts must give
  // materially more usable space before being offered to a designer.
  const p=alternative?.preference??1;
  const minimum=p===3?Math.max(1.5,standard.zone.area*.25):
    p===2?Math.max(1,standard.zone.area*.20):Math.max(.75,standard.zone.area*.10);
  const better=!!alternative&&gain>=minimum-1e-8;
  return {standard,alternative:better?alternative:null,
    percent:better&&standard.zone.area>0?Math.round(100*gain/standard.zone.area):null};
}
