// SEAT-16G: preliminary installer risk, NOT an RP22 score or an EQ prediction.
// Work on the unchanged raw transfer. A warning needs a sustained trough, not
// a single frequency, a peak, or simply lower output across the whole band.
// Include longer windows so the reference shoulders sit outside wide dips
// rather than inside them. A rule still needs its full support in the chosen band.
const WIDTHS = [1/6,1/4,1/3,5/12,1/2,2/3,3/4,1,4/3,5/3,2,2.5];
const BANDS = {standard:[Math.log2(20),Math.log2(120)],focus:[Math.log2(30),Math.log2(60)]};
const support = (lo,hi,band) => Math.max(0,Math.min(hi,band[1])-Math.max(lo,band[0]));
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
  for (const width of WIDTHS) {
    for (let i=0;i<n;i++) {
      const j=lower(f[i]+width);
      if(j>=n)break;
      const standard=support(f[i],f[j],BANDS.standard);
      if(standard+EPS<1/6)continue;
      const focus=support(f[i],f[j],BANDS.focus);
      // 1/3-octave shoulders, separated from the test window by 1/12 octave.
      // Use available flank samples near the edge of the engine's full axis.
      const a=lower(f[i]-1/12-1/3), b=lower(f[i]-1/12);
      const c=lower(f[j]+1/12), d=lower(f[j]+1/12+1/3);
      if(b-a<4||d-c<4)continue;
      windows.push({i,j,a,b,c,d,standard,focus});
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
    const {i,j,a,b,c,d,standard,focus}=w;
    const left=(prefix[b]-prefix[a])/(b-a), right=(prefix[d]-prefix[c])/(d-c);
    // Unequal flanks are normal in a modal response. Require genuine recovery
    // on BOTH sides (3 dB), but assess severity relative to the stronger
    // capped flank so a sloping or asymmetric trough cannot disappear.
    const shoulder=Math.min(reference,Math.max(left,right));
    const limit=shoulder-6;
    // The highest response in the entire window sets its sustained depth.
    if(curve[i].spl>limit+EPS||curve[j].spl>limit+EPS||curve[(i+j)>>1].spl>limit+EPS)continue;
    let highest=-Infinity;
    for(let k=i;k<=j;k++){highest=Math.max(highest,curve[k].spl);if(highest>limit+EPS)break;}
    const depth=shoulder-highest;
    if(highest>limit+EPS||depth+EPS<6)continue;
    // Consecutive modal dips can depress a shoulder's full average. Check
    // that a sustained local recovery exists on each side, rather than
    // treating the neighbouring dip as evidence there is no trough.
    const recovered=(start,end,average)=>{
      if(average>=highest+3-EPS)return true;
      const count=Math.min(end-start,8); // >= 1/12 octave at 96 points/octave
      for(let k=start;k+count<=end;k++)if((prefix[k+count]-prefix[k])/count>=highest+3-EPS)return true;
      return false;
    };
    if(!recovered(a,b,left)||!recovered(c,d,right))continue;
    const record=(band,octaves)=>{
      const severeRule=octaves+EPS>=1/2&&depth+EPS>=8?8:octaves+EPS>=1/6&&depth+EPS>=10?10:null;
      const caution=octaves+EPS>=1/3&&depth+EPS>=6;
      if(severeRule===null&&!caution)return;
      // Scores are colour severity, NOT dB. Caution 4–8; significant 9+.
      const score=severeRule!==null?Math.min(30,GUIDE_SEVERE_SCORE+Math.max(0,depth-severeRule))
        :Math.min(8,4+2*Math.max(0,depth-6));
      const stableScore=Math.round(score*1e6)/1e6;
      if(stableScore<=out[band])return;
      out[band]=stableScore;
      if(includeEvidence)evidence[band]={lowHz:curve[i].frequency,highHz:curve[j].frequency,depthDb:depth,shoulderDb:shoulder,octavesInBand:octaves};
    };
    record('standard',standard);
    record('focus',focus);
  }
  return includeEvidence?{...out,evidence}:out;
}
