// SEAT-16G: preliminary installer risk, NOT an RP22 score or an EQ prediction.
// Work on the unchanged raw transfer. A warning needs a sustained trough, not
// a single frequency, a peak, or simply lower output across the whole band.
const RULES = [
  {octaves:1/6, depthDb:10, severe:true},
  {octaves:1/3, depthDb:6, severe:false},
  {octaves:1/2, depthDb:8, severe:true},
];
export const GUIDE_SEVERE_SCORE = 9;
const cache = new Map();
const EPS = 1e-9;

function windowsFor(curve) {
  const key = curve.map(p=>p.frequency).join(',');
  if (cache.has(key)) return cache.get(key);
  const f = curve.map(p=>Math.log2(p.frequency)), n = f.length;
  const lower = target => {
    let lo=0, hi=n;
    while(lo<hi) {const m=(lo+hi)>>1;if(f[m]<target-EPS)lo=m+1;else hi=m;}
    return lo;
  };
  const windows = [];
  for (const rule of RULES) {
    for (let i=lower(Math.log2(20));i<n&&curve[i].frequency<=120+EPS;i++) {
      const j=lower(f[i]+rule.octaves);
      if(j>=n||curve[j].frequency>120+EPS)break;
      // 1/3-octave shoulders, separated from the test window by 1/12 octave.
      // Use available flank samples near the edge of the engine's full axis.
      const a=lower(f[i]-1/12-1/3), b=lower(f[i]-1/12);
      const c=lower(f[j]+1/12), d=lower(f[j]+1/12+1/3);
      if(b-a<4||d-c<4)continue;
      windows.push({i,j,a,b,c,d,...rule,focus:curve[i].frequency>=30-EPS&&curve[j].frequency<=60+EPS});
    }
  }
  if(cache.size>=8)cache.delete(cache.keys().next().value);
  cache.set(key,windows);
  return windows;
}

// At least the stipulated width must be continuously below both adjacent
// shoulders. Limit each shoulder sample to the existing shared drive reference:
// free-energy peaks cannot inflate the apparent depth or create a false warning.
// This is not normalisation to a seat or to a room percentile; a broad common
// notch is still visible when all listeners have the same depressed band.
export function assessCancellation(curve, reference, includeEvidence=false) {
  const out={standard:0,focus:0};
  const evidence={};
  if(!curve?.length||!Number.isFinite(reference))return out;
  const prefix=new Float64Array(curve.length+1);
  for(let k=0;k<curve.length;k++){
    const spl=curve[k].spl;
    if(!Number.isFinite(spl))throw Error('Incomplete cancellation response');
    prefix[k+1]=prefix[k]+Math.min(reference,spl);
  }
  for(const w of windowsFor(curve)){
    const {i,j,a,b,c,d,depthDb,severe,focus}=w;
    const shoulder=Math.min(reference,(prefix[b]-prefix[a])/(b-a),(prefix[d]-prefix[c])/(d-c));
    const limit=shoulder-depthDb;
    // The highest response in the entire window sets its sustained depth.
    if(curve[i].spl>limit+EPS||curve[j].spl>limit+EPS||curve[(i+j)>>1].spl>limit+EPS)continue;
    let highest=-Infinity;
    for(let k=i;k<=j;k++){highest=Math.max(highest,curve[k].spl);if(highest>limit+EPS)break;}
    const depth=shoulder-highest;
    if(depth+EPS<depthDb)continue;
    // Scores are colour severity, NOT dB. Caution 4–8; significant 9+.
    const score=severe?Math.min(30,GUIDE_SEVERE_SCORE+Math.max(0,depth-depthDb))
      :Math.min(8,4+2*Math.max(0,depth-depthDb));
    const record=band=>{
      if(score<=out[band])return;
      out[band]=score;
      if(includeEvidence)evidence[band]={lowHz:curve[i].frequency,highHz:curve[j].frequency,depthDb:depth,shoulderDb:shoulder,minimumOctaves:w.octaves};
    };
    record('standard');
    if(focus)record('focus');
  }
  return includeEvidence?{...out,evidence}:out;
}
