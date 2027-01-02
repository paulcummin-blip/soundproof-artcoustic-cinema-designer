// BASS-EQ-04: compare the shared listening-area prediction, never seat-specific EQ.
// Fractions remain in the physics, but a decision needs an actual whole dB
// (before display rounding) or an official RP22 pill improvement.
import { applyBassSmoothing } from "@/components/room/bass/bassGraphSmoothing";
const strengths = [0.125, 0.25, 0.5, 1];
const whole = (v) => Math.trunc(v + Math.sign(v) * 1e-8);
const grades = (a) => [a.achievedP14Level, a.achievedP18Level, a.achievedP19Level, a.achievedP20Level];
const validAuthority = (a) => a?.p19Evaluated && a.p20Available && a.requestedP14Pass === true
  && a.requestedP18Pass === true && grades(a).every(Number.isFinite);
function profile(authority, target, low, high, interpolate) {
  const seats = (authority.alignedPostEqSeatResponses || []).map((s) => {
    const smooth = applyBassSmoothing(s.responseData, "third");
    const errors = smooth.filter((p) => p.frequency >= low && p.frequency <= high)
      .map((p) => Math.abs(p.spl - interpolate(target, p.frequency)));
    return { id: s.seatId, primary: s.isPrimary === true, smooth,
      rms: errors.length ? Math.sqrt(errors.reduce((n, e) => n + e * e, 0) / errors.length) : Infinity,
      worst: errors.length ? Math.max(...errors) : Infinity,
      level: authority.perSeatP20Results?.find((p) => p.seatId === s.seatId)?.level };
  });
  const group = (primary) => {
    const ss = seats.filter((s) => s.primary === primary);
    return ss.length ? { rms: ss.reduce((n, s) => n + s.rms, 0) / ss.length, worst: Math.max(...ss.map((s) => s.worst)) }
      : { rms: 0, worst: 0 };
  };
  return { seats, primary: group(true), secondary: group(false), grades: grades(authority) };
}
const metrics = (p) => [p.primary.worst, p.primary.rms, p.secondary.worst, p.secondary.rms];
const diff = (a,b) => metrics(a).map((v,i)=>whole(v-metrics(b)[i]));
function safety(base, trial) {
  const g = base.profile.grades, h = trial.profile.grades;
  if (h[0] < g[0] || h[1] < g[1] || h[3] < g[3]
    || trial.authority.achievedP14Db < base.authority.achievedP14Db - 1
    || trial.authority.achievedP18FrequencyHz > base.authority.achievedP18FrequencyHz + 0.5
    || diff(base.profile, trial.profile).some(n => n < 0)) return false;
  return base.profile.seats.length === trial.profile.seats.length && base.profile.seats.every(s => {
    const t = trial.profile.seats.find(r => r.id === s.id);
    return t && Number.isFinite(t.rms) && Number.isFinite(t.worst) && Number.isFinite(t.level)
      && t.level >= s.level && (!s.primary || (whole(t.rms-s.rms) < 1 && whole(t.worst-s.worst) < 1));
  });
}
export function earnsSharedSeatChange(base, trial, primary) {
  if (!safety(base, trial)) return false;
  const gains=diff(base.profile,trial.profile);
  const g=base.profile.grades, h=trial.profile.grades;
  const relevant=Math.max(...(primary?gains.slice(0,2):gains.slice(2)));
  const anyPillGain=h.some((v,i)=>v>g[i]) || trial.profile.seats.some(s => {
    const b=base.profile.seats.find(p=>p.id===s.id);
    return b && s.primary===primary && s.level>b.level;
  });
  // Preserve P19 when differences within the listening area are equivalent.
  // A grade compromise needs a genuine whole-dB compensating benefit.
  if(h[2]<g[2] && relevant<Math.max(1,g[2]-h[2])) return false;
  return relevant>=1 || (anyPillGain && h[2]>=g[2]);
}
function residualCorrection(seed, primary, strength, target, low, high, interpolate, clampPoint) {
  const group=seed.profile.seats.filter(s=>s.primary===primary);
  if(!group.length)return null;
  const base=seed.evaluation.correctionCurve;
  const residual=base.map(p=>{
    if(p.frequency<=low || p.frequency>=high)return 0;
    const taper=Math.max(0,Math.min(1,Math.log2(p.frequency/low)*6,Math.log2(high/p.frequency)*6));
    return (interpolate(target,p.frequency)-group.reduce((n,s)=>n+interpolate(s.smooth,p.frequency),0)/group.length)*taper;
  });
  // The residual is already based on the one-third-octave responses.
  // Do not smooth it a second time; taper the edges and clamp the shared
  // correction through the existing physical authorities.
  const correctionCurve=base.map((p,i)=>({...p,spl:clampPoint(p,p.spl+strength*residual[i],seed.evaluation.globalTrimDb)}));
  const rawSeed=seed.evaluation.rawCorrectionCurve?.length?seed.evaluation.rawCorrectionCurve:base;
  const rawCorrectionCurve=rawSeed.map(p=>({...p,spl:clampPoint(p,p.spl+interpolate(correctionCurve,p.frequency)-interpolate(base,p.frequency),seed.evaluation.globalTrimDb)}));
  return {correctionCurve,rawCorrectionCurve};
}
const evidence = (x) => ({layer:x.layer, primaryStrength:x.b,secondaryStrength:x.s,
  primaryRmsDb:x.profile.primary.rms,primaryWorstDb:x.profile.primary.worst,
  secondaryRmsDb:x.profile.secondary.rms,secondaryWorstDb:x.profile.secondary.worst,
  grades:x.profile.grades,outputDb:x.evaluation.finalOperatingOutputDb,
  p14Db:x.authority.achievedP14Db,p18Hz:x.authority.achievedP18FrequencyHz,
  p19Db:x.authority.achievedP19VariationDb,p20Db:x.authority.achievedP20VariationDb});
export function chooseSharedSeatEq({baseline, nativeAuthority, target, interpolate, evaluateMatched, clampPoint}) {
  const start=performance.now();
  const reject=(reason)=>({selected:null, receipt:{layer:"A",applied:false,reason,addedTimeMs:performance.now()-start}});
  if(!validAuthority(nativeAuthority))return reject("Existing published assessment not qualified");
  const a=evaluateMatched({correctionCurve:baseline.correctionCurve,rawCorrectionCurve:baseline.rawCorrectionCurve});
  if(!a || !validAuthority(a.authority))return reject("Matched-output baseline not physically qualified");
  const low=a.authority.assessmentStartHz,high=a.authority.assessmentEndHz;
  if(!Number.isFinite(low)||!Number.isFinite(high)||high<=low)return reject("Assessment band unavailable");
  const toCandidate=(x,layer,b,s)=>({...x,layer,b,s,profile:profile(x.authority,target,low,high,interpolate)});
  const A=toCandidate(a,"A",0,0);
  if(!A.profile.seats.some(s=>s.primary)||!A.profile.seats.every(s=>Number.isFinite(s.rms)&&Number.isFinite(s.level)))return reject("No valid primary listening area");
  const native={authority:nativeAuthority,profile:profile(nativeAuthority,target,low,high,interpolate)};
  let B=A,C=A,attempts=0,qualified=0;
  const seeds=[A];
  function trial(seed,primary,strength){
    const shape=residualCorrection(seed,primary,strength,target,low,high,interpolate,clampPoint);
    if(!shape)return null;
    attempts++;
    const x=evaluateMatched(shape);
    if(!x||!validAuthority(x.authority))return null;
    const t=toCandidate(x,primary?"B":"C",primary?strength:seed.b,primary?0:strength);
    // All accepted shapes must preserve the actual baseline's P14/P18/seat
    // pills, even if the old RSP-alignment pass used a different trim.
    if(!safety(A,t) || !safety(native,t) || t.profile.grades[2]<1)return null;
    qualified++;
    return t;
  }
  for(const strength of strengths){
    const t=trial(A,true,strength);
    if(!t)continue;
    seeds.push(t);
    if(earnsSharedSeatChange(B,t,true))B=t;
  }
  C=B;
  // Test both a direct secondary correction and a refinement of each safe
  // primary seed. A secondary solution must protect the primary result B,
  // and must earn its place directly vs B, not cross a rounding boundary.
  for(const seed of seeds){
    for(const strength of strengths){
      const t=trial(seed,false,strength);
      if(!t || !earnsSharedSeatChange(B,t,false) || !earnsSharedSeatChange(C,t,false))continue;
      C=t;
    }
  }
  const chosen=C;
  return {selected:chosen.layer==="A"?null:chosen.evaluation, receipt:{
    layer:chosen.layer,applied:chosen.layer!=="A",matchedOperatingOutput:chosen.layer!=="A",
    reason:chosen.layer==="A"?"No whole-dB or RP22 pill improvement":chosen.layer==="B"?"Primary seat improvement":"Secondary seat improvement",
    baseline:evidence(A),primary:evidence(B),selected:evidence(chosen),
    wholeDbGains:diff(A.profile,chosen.profile),
    previousPublishedGrades:grades(nativeAuthority),attempts,qualified,addedTimeMs:performance.now()-start,
  }};
}
