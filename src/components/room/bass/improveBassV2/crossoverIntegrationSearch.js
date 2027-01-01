// Joint crossover and electronic integration stage of the existing ADI optimiser.
// Screening never publishes grades. All retained recommendations are confirmed
// by evaluateStage2ConfirmationWithTuning, the same engineering pipeline.
import { gradeP19 } from "@/components/utils/rp22/bassGradingAuthority";
import { compareZeroFailFirst } from "./zeroFailOptimiser";
import { normaliseCrossoverConfig, resolveSharedCrossoverLimits } from "../crossoverAuthority";
import { mirrorPairs, linkTrials } from "./electronicSymmetry";
import { combineTunedResponse } from "../combinedTuningResponse";
import { computeOfficialP20Assessment } from "@/components/utils/bassAuthoritativeAssessment";
import { evaluateStage2ConfirmationWithTuning } from "../stage2/stage2CanonicalEvaluation";
import {
  rspResponseProfile, primarySeatProfiles, responseEvidence, primaryWorstP20, seatProtectionsHold, qualityRank, selectQualityShortlist, buildFinalistSet,
} from "./crossoverScreeningQuality";

const copyTuning = values => values.map(t => ({
  ...t, delayMs: Number(t.delayMs) || 0, gainDb: Number(t.gainDb) || 0,
  phaseControlDeg: Number(t.phaseControlDeg ?? t.phaseAdjust) || 0,
  polarity: t.polarity === -1 || t.polarity === 180 ? 180 : 0,
}));
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const keyOf = c => JSON.stringify([c.crossover, c.tuning.map(t => [t.gainDb,t.delayMs,t.phaseControlDeg,t.polarity])]);
const p20 = r => Number.isFinite(r?.achievedP20VariationDb) ? r.achievedP20VariationDb : Infinity;
const p19 = r => Number.isFinite(r?.achievedP19VariationDb) ? r.achievedP19VariationDb : Infinity;
// Only canonical seat evidence; do not redefine or regrade published P20.
const primaryP20 = r => {
  const seats = r?.perSeatP20 || [];
  const primary = seats.filter(s => s.isPrimary === true);
  const scoped = primary.length ? primary : seats;
  return scoped.length && scoped.every(s => Number.isFinite(s.variationDbRaw))
    ? Math.max(...scoped.map(s => s.variationDbRaw)) : Infinity;
};
const primaryGain = (before, after) => primaryP20(before) - primaryP20(after);

// Multi-objective acceptance: a crossover candidate qualifies when EITHER the
// RSP P19 improves materially (P20 held within safety limits) OR the P20
// seat-to-seat consistency improves materially (P19 held within its regression
// limit). A candidate need not improve both. The material threshold is the
// same 0.25 dB the previous P20-only rule used, applied symmetrically. Lower
// deviation is better for both P19 and P20.
const MATERIAL_THRESHOLD_DB = 0.25;
const P19_REGRESSION_LIMIT_DB = 0.1;
// A materially better primary-seat experience may use up to 1 dB of
// existing L4 RSP margin. The grade, headroom and all seat protections remain.
const P19_SAME_L4_LIMIT_DB = 1.0;
const round2 = v => Math.round(Number(v) * 100) / 100;

export function integrationAcceptanceObjective(baseline, candidate) {
  if (!baseline || !candidate) return null;
  const p19Improvement = p19(baseline) - p19(candidate);
  const p20Improvement = p20(baseline) - p20(candidate);
  const qualifiesP19 = Number.isFinite(p19Improvement) && p19Improvement >= MATERIAL_THRESHOLD_DB;
  const primaryImprovement = primaryGain(baseline, candidate);
  const qualifiesP20 = (Number.isFinite(p20Improvement) && p20Improvement >= MATERIAL_THRESHOLD_DB)
    || (Number.isFinite(primaryImprovement) && primaryImprovement >= MATERIAL_THRESHOLD_DB);
  if (qualifiesP19 && qualifiesP20) return "both";
  if (qualifiesP19) return "p19";
  if (qualifiesP20) return "p20";
  return null;
}

export function integrationImprovements(baseline, candidate) {
  if (!baseline || !candidate) return null;
  const p19Delta = p19(baseline) - p19(candidate);
  const p20Delta = p20(baseline) - p20(candidate);
  return {
    p19BeforeDb: round2(p19(baseline)),
    p19AfterDb: round2(p19(candidate)),
    p19DeltaDb: Number.isFinite(p19Delta) ? round2(p19Delta) : null,
    p20BeforeDb: round2(p20(baseline)),
    p20AfterDb: round2(p20(candidate)),
    p20DeltaDb: Number.isFinite(p20Delta) ? round2(p20Delta) : null,
    primaryP20BeforeDb: Number.isFinite(primaryP20(baseline)) ? round2(primaryP20(baseline)) : null,
    primaryP20AfterDb: Number.isFinite(primaryP20(candidate)) ? round2(primaryP20(candidate)) : null,
    primaryP20DeltaDb: Number.isFinite(primaryGain(baseline, candidate)) ? round2(primaryGain(baseline, candidate)) : null,
  };
}

export function integrationSafetyIssues(baseline, candidate) {
  if (!baseline || !candidate) return ["Canonical confirmation unavailable"];
  const issues = [];
  // ── Multi-objective acceptance (P19 OR P20) ─────────────────────────
  // A candidate must improve at least one of RSP P19 or P20 seat-to-seat
  // consistency by the material threshold. This replaces the previous
  // P20-only requirement, so an RSP-only improvement is no longer discarded
  // when seat consistency is unchanged.
  const objective = integrationAcceptanceObjective(baseline, candidate);
  if (!objective) issues.push("No useful P19 or P20 improvement");
  // Preserve RSP grade and existing tight guard except for a material
  // primary-seat gain while RSP remains L4, within its existing safe margin.
  const gain = primaryGain(baseline, candidate);
  const sameL4Trade = Number.isFinite(gain) && gain >= MATERIAL_THRESHOLD_DB
    && gradeP19(p19(baseline)) === 4 && gradeP19(p19(candidate)) === 4;
  const p19Limit = sameL4Trade ? P19_SAME_L4_LIMIT_DB : P19_REGRESSION_LIMIT_DB;
  if (!Number.isFinite(p19(candidate)) || !Number.isFinite(p19(baseline))
      || gradeP19(p19(candidate)) < gradeP19(p19(baseline))
      || p19(candidate) > p19(baseline) + p19Limit) issues.push("RSP P19 regression");
  if (candidate.physicalValidation?.passed !== true) issues.push("Physical correction constraints failed");
  if (!Number.isFinite(candidate.p14HeadroomDb) || candidate.p14HeadroomDb < 0) issues.push("Insufficient P14 headroom");
  if (candidate.p14HeadroomDb < (baseline.p14HeadroomDb ?? 0) - 1) issues.push("More than 1 dB headroom lost");
  if (![candidate.assessmentStartHz, candidate.assessmentEndHz, baseline.assessmentStartHz, baseline.assessmentEndHz].every(Number.isFinite) ||
      Math.abs(candidate.assessmentStartHz - baseline.assessmentStartHz) > 0.001 ||
      Math.abs(candidate.assessmentEndHz - baseline.assessmentEndHz) > 0.001) issues.push("Assessment band changed");
  const prior = new Map((baseline.perSeatP20 || []).map(s => [s.seatId,s]));
  const nextSeats = candidate.perSeatP20 || [];
  if (!prior.size || nextSeats.length !== prior.size || new Set(nextSeats.map(s => s.seatId)).size !== prior.size) issues.push("Assessed seat set changed");
  for (const seat of nextSeats) {
    const before = prior.get(seat.seatId);
    if (!before) { issues.push("Assessed seat missing from baseline"); continue; }
    if (!Number.isFinite(seat.variationDbRaw) || !Number.isFinite(before.variationDbRaw) || Boolean(seat.isPrimary) !== Boolean(before.isPrimary)) issues.push("Invalid seat evidence: " + seat.seatId);
    if (seat.variationDbRaw > before.variationDbRaw + (before.isPrimary ? 0.5 : 2)) {
      issues.push((before.isPrimary ? "Primary" : "Secondary") + " seat regression: " + seat.seatId);
    }
  }
  return issues;
}

export function runCrossoverIntegrationSearch({
  rawTransfer, effectiveBaseline, crossover, speakerModels,
  p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis,
  mirrorContext, maxScreenings = 1400,
}) {
  const started = performance.now();
  if (!rawTransfer?.integrationTransfers?.available || !effectiveBaseline?.length) {
    return { candidates: [], diagnostics: { status: "unavailable", reason: "Combined source transfers are required" } };
  }
  const limits = resolveSharedCrossoverLimits(speakerModels || rawTransfer.integrationTransfers.speakerModels);
  const currentCrossover = normaliseCrossoverConfig(crossover, limits);
  const currentTuning = copyTuning(effectiveBaseline);
  const active = (mirrorContext?.instances||[]).filter(s=>s.enabled!==false);
  const orderedIds = currentTuning.map((t,i)=>t.sourceId ?? t.id ?? active[i]?.id);
  const linked = mirrorPairs(mirrorContext).map(ids=>ids.map(id=>orderedIds.indexOf(id))).filter(ids=>ids.every(i=>i>=0));
  const canonicalParams = { p14TargetBasis,p14TargetLevel,p14TargetDb,p18TargetBasis,tuningVariant:"delay-polarity-trim" };
  const baseline = evaluateStage2ConfirmationWithTuning(rawTransfer, {
    ...canonicalParams, crossover: currentCrossover, tuning: currentTuning,
  });
  if (!baseline) return { candidates: [], diagnostics: { status: "error", reason: "Baseline confirmation failed" } };
  const baselineDone = performance.now();
  const diagnostics = {
    status: "completed", screened: 0, confirmed: 1, duplicateCandidatesAvoided: 0, slopePairs: [], linkedFrequencies: [],
    independentTested: 0, jointTrials: 0, rejected: [], searchVersion: "joint-crossover-v2-primary-first",
    band: [baseline.assessmentStartHz,baseline.assessmentEndHz],
  };
  const priorityMap = new Map((rawTransfer.seatPriorityMap || []).map(([id, p]) => [String(id), p]));
  const seen = new Map();
  const all = [];
  function screen(candidate, reference=false) {
    if(!reference) candidate.tuning=linkTrials(candidate.tuning,linked);
    candidate.crossover = normaliseCrossoverConfig(candidate.crossover, limits);
    const key = keyOf(candidate);
    if (seen.has(key)) { diagnostics.duplicateCandidatesAvoided++; return seen.get(key); }
    if (diagnostics.screened >= maxScreenings) return null;
    const combined = combineTunedResponse(rawTransfer, candidate.tuning, candidate.crossover);
    if (!combined?.available) return null;
    const result = computeOfficialP20Assessment({
      rspPostEqCurve: combined.combinedBySeat.rsp,
      perSeatPostEqCurves: rawTransfer.seatIds.filter(id => id !== "rsp").map(seatId => ({seatId,responseData:combined.combinedBySeat[seatId]})),
      assessmentStartHz: baseline.assessmentStartHz, assessmentEndHz: baseline.assessmentEndHz,
    });
    if (!result?.available || !Number.isFinite(result.worstSeat?.variationDbRaw)) return null;
    // Same fixed band and canonical smoothing. This is only promotion evidence;
    // no proxy grade is exposed as a result or used for Apply.
    const mean = result.perSeatResults.reduce((v,s)=>v+s.variationDbRaw,0)/result.perSeatResults.length;
    const effort = candidate.tuning.reduce((v,t,i)=>v+Math.abs(t.gainDb-currentTuning[i].gainDb)*0.02+
      Math.abs(t.delayMs-currentTuning[i].delayMs)*0.01+Math.abs(t.phaseControlDeg-currentTuning[i].phaseControlDeg)*0.0002,0);
    // Second screening track: RSP response quality (no EQ, no grade). It keeps a
    // crossover whose benefit is a smoother response rather than seat consistency.
    // Peaks and cancellations both count. The crossover region is measured around
    // the installed crossover so every candidate is compared like for like.
    // The same evidence is taken at every Primary seat from the per-seat responses
    // already combined above, and the worse of RSP and Primary decides.
    const rspProfile = rspResponseProfile(combined.combinedBySeat.rsp, baseline.assessmentStartHz, baseline.assessmentEndHz, currentCrossover.frequencyHz);
    const seatProfiles = primarySeatProfiles(combined.combinedBySeat, rawTransfer.seatIds, priorityMap, baseline.assessmentStartHz, baseline.assessmentEndHz, currentCrossover.frequencyHz);
    const evidence = responseEvidence(rspProfile, seatProfiles);
    const perSeat = result.perSeatResults.map(s => ({seatId:s.seatId,variationDbRaw:s.variationDbRaw}));
    const qRank = qualityRank({quality:evidence.quality,dip:evidence.dip,region:evidence.region,primaryWorst:primaryWorstP20(result.perSeatResults,priorityMap),primaryMean:evidence.primaryMean,effort});
    const primaryValues = perSeat.filter(s => priorityMap.get(String(s.seatId)) !== "secondary").map(s=>s.variationDbRaw);
    const scoped = primaryValues.length ? primaryValues : perSeat.map(s=>s.variationDbRaw);
    const primaryWorst = Math.max(...scoped);
    const primaryMean = scoped.reduce((a,b)=>a+b,0)/scoped.length;
    const allSeatScore = result.worstSeat.variationDbRaw + 0.05*mean + effort;
    const score = primaryWorst + 0.05*primaryMean + 0.02*result.worstSeat.variationDbRaw + 0.01*mean + 0.1*effort;
    const record = {...candidate, key, ...evidence, score, allSeatScore, primaryWorst, primaryMean, perSeat, qualityRank:qRank};
    seen.set(key,record); all.push(record); diagnostics.screened++;
    if (candidate.crossover.linkFrequencies === false) diagnostics.independentTested++;
    return record;
  }
  const baselineScreen = screen({crossover:currentCrossover,tuning:currentTuning},true);
  diagnostics.mirroredPairs = linked.length;
  // Keep the true installed reference for comparison, even if historically unlinked.
  if(linked.length && baselineScreen) {
    all.splice(all.indexOf(baselineScreen),1);
    seen.delete(baselineScreen.key);
  }
  // Every legal crossover / slope pair receives several different integration
  // starts BEFORE promotion. A poor installed delay cannot eliminate a setting.
  const frequencies = [...new Set([limits.minHz,currentCrossover.frequencyHz,...Array.from({length:13},(_,i)=>80+10*i)].filter(f=>f>=limits.minHz&&f<=limits.maxHz))].sort((a,b)=>a-b);
  diagnostics.linkedFrequencies=frequencies;
  const seeds = [];
  for (const hp of [12,24]) for (const lp of [12,24]) {
    diagnostics.slopePairs.push([hp,lp]);
    for (const hz of frequencies) {
      const cross = {...currentCrossover,frequencyHz:hz,subwooferFrequencyHz:hz,linkFrequencies:true,speakerHpSlopeDbPerOct:hp,subwooferLpSlopeDbPerOct:lp};
      const starts = [
        currentTuning,
        currentTuning.map(t=>({...t,delayMs:clamp(t.delayMs+2,0,20),phaseControlDeg:clamp(t.phaseControlDeg+45,0,175)})),
        currentTuning.map(t=>({...t,delayMs:clamp(t.delayMs-2,0,20),polarity:t.polarity===180?0:180})),
        currentTuning.map((t,i)=>({...t,gainDb:clamp(t.gainDb-(i%2?1:0),-6,0),delayMs:clamp(t.delayMs+(i%2?1:0),0,20),phaseControlDeg:clamp(t.phaseControlDeg+(i%2?60:0),0,175)})),
      ];
      if(linked.length) starts.push(linkTrials(currentTuning,linked,1));
      const group=starts.map(tuning=>screen({crossover:cross,tuning})).filter(Boolean).sort((a,b)=>a.score-b.score);
      diagnostics.jointTrials+=3;
      if(group[0])seeds.push(group[0]);
      // Also keep this setting's best response-quality start when it is a different candidate.
      const qualitySeed=selectQualityShortlist(group,baselineScreen,priorityMap,1)[0];
      if(qualitySeed&&qualitySeed!==group[0])seeds.push(qualitySeed);
    }
  }
  // Two mirrored pairs are a common four-sub installation. Explore the
  // installed crossover jointly rather than relying on small perturbations
  // of an RSP-first starting point. All trial values use the existing bounds;
  // never increase the 20 ms limit or gain, phase, or polarity ranges.
  const installed = [];
  if (linked.length === 2 && currentTuning.length === 4 && new Set(linked.flat()).size === 4) {
    const installedBudget = Math.floor(maxScreenings * 0.28);
    const first = new Set(linked[0]);
    const phasePatterns = [[0,0,0],[0,0,180],[90,0,180],[175,40,180],[45,0,180]];
    const beforeInstalled = diagnostics.screened;
    outer: for (const a of [0,5,10,15,20]) for (const b of [0,5,10,15,20])
      for (const g of [0,-3,3]) for (const [pa,pb,pol] of phasePatterns) {
        if (diagnostics.screened - beforeInstalled >= installedBudget) break outer;
        const tuning = currentTuning.map((t,i)=>({...t,
          delayMs:first.has(i)?a:b,
          gainDb:first.has(i)?Math.min(0,g):Math.min(0,-g),
          phaseControlDeg:first.has(i)?pa:pb,
          polarity:first.has(i)?0:pol,
        }));
        const record=screen({crossover:{...currentCrossover},tuning});
        if(record) installed.push(record);
      }
    diagnostics.installedTrials = diagnostics.screened - beforeInstalled;
    // Refine the strongest primary and protected installed seeds as well as
    // the best all-seat candidate; do not crowd out the other crossover tracks.
    const protectedSeeds=installed.filter(c=>seatProtectionsHold(baselineScreen?.perSeat,c.perSeat,priorityMap));
    const picks=[...installed].sort((a,b)=>a.score-b.score).slice(0,2)
      .concat([...protectedSeeds].sort((a,b)=>a.score-b.score).slice(0,2),
        [...installed].sort((a,b)=>a.allSeatScore-b.allSeatScore).slice(0,1));
    seeds.push(...new Map(picks.map(c=>[c.key,c])).values());
  }
  diagnostics.crossoverScreeningMs = performance.now() - baselineDone;
  diagnostics.crossoverCandidates = diagnostics.screened;
  const jointStarted = performance.now();
  // Keep diversity: best two for EACH slope pair plus the installed config.
  let beam=[baselineScreen,...diagnostics.slopePairs.flatMap(([hp,lp])=>seeds.filter(c=>c.crossover.speakerHpSlopeDbPerOct===hp&&c.crossover.subwooferLpSlopeDbPerOct===lp).sort((a,b)=>a.score-b.score).slice(0,2))].filter(Boolean);
  // Deterministic joint neighbourhoods change gain, delay and all-pass phase
  // together, including common delay relative to the screen channels.
  // One extra parent: the best response-quality candidate found so far, so its
  // neighbourhood is explored even when its seat consistency ranks it out.
  const withQualityParent=(list,pool)=>{
    const q=selectQualityShortlist(pool,baselineScreen,priorityMap,1)[0];
    return q&&!list.some(c=>c.key===q.key)?[...list,q]:list;
  };
  const protectedParent=pool=>pool.filter(c=>seatProtectionsHold(baselineScreen?.perSeat,c.perSeat,priorityMap)).sort((a,b)=>a.score-b.score)[0];
  const withProtectedParent=(list,pool)=>{
    const c=protectedParent(pool);
    return c&&!list.some(p=>p.key===c.key)?[...list,c]:list;
  };
  beam=withProtectedParent(withQualityParent(beam,all),all);
  let randomState=1729;
  const rand=()=>{randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState/4294967296;};
  for(let pass=0;pass<3;pass++){
    const next=[...beam];
    const step=pass===0?1:0.5;
    for(const parent of beam){
      for(let trial=0;trial<24;trial++){
        const group=trial<4?"all":trial%currentTuning.length;
        const sign=trial%2?1:-1;
        const tuning=parent.tuning.map((t,i)=>{
          if(group!=="all"&&i!==group&&!linked.some(ids=>ids.includes(i)&&ids.includes(group)))return {...t};
          return {...t,
            delayMs:clamp(Math.round((t.delayMs+sign*step*(rand()<0.3?2:1))*4)/4,0,20),
            gainDb:clamp(t.gainDb+(rand()<0.5?0:sign*0.5),-6,0),
            phaseControlDeg:clamp(t.phaseControlDeg+sign*(pass===0?15:5),0,175),
            polarity:trial===23?(t.polarity===180?0:180):t.polarity,
          };
        });
        const c=screen({crossover:{...parent.crossover},tuning});
        diagnostics.jointTrials++;
        if(c)next.push(c);
      }
    }
    beam=withProtectedParent(withQualityParent(diagnostics.slopePairs.flatMap(([hp,lp])=>next.filter(c=>c.crossover.speakerHpSlopeDbPerOct===hp&&c.crossover.subwooferLpSlopeDbPerOct===lp).sort((a,b)=>a.score-b.score).slice(0,2)),next),next);
  }
  diagnostics.jointSearchMs = performance.now() - jointStarted;
  diagnostics.jointCandidates = diagnostics.screened - diagnostics.crossoverCandidates;
  const refinementStarted = performance.now();
  // Independent frequencies are modest offsets and remain visible/editable.
  // Include fresh joint tuning starts so independent-frequency refinement is
  // not evaluated solely at a frozen electronic optimum.
  for(const parent of beam)for(const delta of [-20,-10,10,20]){
    for(const delay of [0,0.5]){
      const cross={...parent.crossover,linkFrequencies:false,subwooferFrequencyHz:clamp(parent.crossover.frequencyHz+delta,limits.minHz,limits.maxHz)};
      const tuning=parent.tuning.map(t=>({...t,delayMs:clamp(t.delayMs+delay,0,20),phaseControlDeg:clamp(t.phaseControlDeg+(delay?5:0),0,175)}));
      screen({crossover:cross,tuning});
    }
  }
  // Use the remaining budget to refine the best installed-crossover paired
  // solutions. Explore differential gain and phase jointly rather than only
  // small random moves. The grid is bounded and uses actual candidate values.
  if (linked.length === 2 && currentTuning.length === 4 && new Set(linked.flat()).size === 4) {
    const installedRecords=all.filter(c=>JSON.stringify(c.crossover)===JSON.stringify(currentCrossover));
    const primarySeeds=[...installedRecords].sort((a,b)=>a.score-b.score);
    const safeSeeds=primarySeeds.filter(c=>seatProtectionsHold(baselineScreen?.perSeat,c.perSeat,priorityMap));
    const first = new Set(linked[0]);
    const parents=[...new Map([primarySeeds[0],safeSeeds[0],...[...installedRecords].sort((a,b)=>a.allSeatScore-b.allSeatScore).slice(0,1)].filter(Boolean).map(c=>[c.key,c])).values()].slice(0,2);
    const startCount=diagnostics.screened;
    outerFine: for(const parent of parents) {
      for(const da of [0,-1,1]) for(const db of [0,-1,1])
        for(const dg of [0,1.5,-1.5]) for(const pa of [0,-20,20]) for(const pb of [0,20,40]) {
          if(diagnostics.screened>=maxScreenings)break outerFine;
          const tuning=parent.tuning.map((t,i)=>({...t,
            delayMs:clamp(Math.round((t.delayMs+(first.has(i)?da:db))*4)/4,0,20),
            gainDb:clamp(t.gainDb+(first.has(i)?dg:0),-6,0),
            phaseControlDeg:clamp(Math.round((t.phaseControlDeg+(first.has(i)?pa:pb))/5)*5,0,175),
          }));
          screen({crossover:{...parent.crossover},tuning});
        }
    }
    diagnostics.installedRefinementTrials=diagnostics.screened-startCount;
  }
  diagnostics.refinementMs = performance.now() - refinementStarted;
  diagnostics.refinementCandidates = diagnostics.screened - diagnostics.crossoverCandidates - diagnostics.jointCandidates;
  // Seat-consistency finalists as before, plus the best response-quality
  // candidates (at most three) so a crossover that mainly smooths the response
  // is confirmed rather than discarded by the P20-based ranking.
  const shortlist=buildFinalistSet({all,slopePairs:diagnostics.slopePairs,baselineRecord:baselineScreen,priorityMap});
  const {qualityOnly,qualityShortlisted}=shortlist;
  // Keep a bounded, diverse set. Raw screening may differ from post-EQ
  // confirmation, so keep the strongest protected AND unrestricted records.
  const protectedPicks=all.filter(c=>seatProtectionsHold(baselineScreen?.perSeat,c.perSeat,priorityMap))
    .sort((a,b)=>a.score-b.score).slice(0,5);
  const allSeatPicks=[...all].sort((a,b)=>a.allSeatScore-b.allSeatScore).slice(0,2);
  const finalists=[...new Map([...shortlist.finalists,...protectedPicks,...allSeatPicks].map(c=>[c.key,c])).values()];
  diagnostics.shortlisting={baselineQualityDb:baselineScreen?.quality??null,baselineRspQualityDb:baselineScreen?.rspQuality??null,baselinePrimaryQualityDb:baselineScreen?.primaryQuality??null,baselinePeakDb:baselineScreen?.peak??null,baselineCancellationDb:baselineScreen?.dip??null,baselineCrossoverRegionDb:baselineScreen?.region??null,qualityShortlisted,qualityOnlyFinalists:qualityOnly.length};
  diagnostics.baselineMs=baselineDone-started;
  diagnostics.screeningMs=performance.now()-baselineDone;
  const candidates=[];
  const confirmationStarted=performance.now();
  for(const candidate of finalists){
    const result=evaluateStage2ConfirmationWithTuning(rawTransfer,{...canonicalParams,crossover:candidate.crossover,tuning:candidate.tuning});
    diagnostics.confirmed++;
    const issues=integrationSafetyIssues(baseline,result);
    if(issues.length){diagnostics.rejected.push({crossover:candidate.crossover,p19:p19(result),p20:p20(result),primaryP20:primaryP20(result),headroom:result?.p14HeadroomDb,issues});continue;}
    const objective=integrationAcceptanceObjective(baseline,result);
    candidates.push({...result,crossover:candidate.crossover,responseBasis:"combined-lcr-sub",integrationVerified:true,
      integrationBaseline:{p19:p19(baseline),p20:p20(baseline),crossover:currentCrossover},
      integrationObjective:objective,
      integrationImprovements:integrationImprovements(baseline,result),
      integrationExplanation:baseline.perSeatP20?.some(s=>s.worstFrequencyHz<60&&s.variationDbRaw>=p20(baseline)-0.1)
        ? "The main limitation is below the crossover. Subwoofer interaction or placement remains the stronger lever."
        : "Crossover and subwoofer timing were tested together across all seats.",
    });
  }
  // Use the established canonical primary-first comparator. Retain a distinct
  // P19-led alternative as evidence when it is safe, but not at the expense
  // of the two strongest primary-seat outcomes.
  candidates.sort(compareZeroFailFirst);
  const bestRsp=[...candidates].sort((a,b)=>p19(a)-p19(b)||compareZeroFailFirst(a,b))[0];
  const baselineGrades=new Map((baseline.perSeatP20||[]).map(s=>[s.seatId,s.level]));
  const bestNoGradeLoss=candidates.find(c=>(c.perSeatP20||[]).every(s=>s.level>=baselineGrades.get(s.seatId)));
  const retained=[...new Set([candidates[0],bestNoGradeLoss,bestRsp,...candidates].filter(Boolean))].slice(0,3);
  diagnostics.confirmationMs=performance.now()-confirmationStarted;
  diagnostics.runtimeMs=performance.now()-started;
  diagnostics.status=candidates.length?"completed":"no_safe_improvement";
  return {baseline,candidates:retained,diagnostics};
}