import { getCabinetHeightM } from '@/components/utils/subwooferInstanceMigration';
import { stage1CabinetPlacement, STAGE1_SYMBOL_MODEL } from '@/components/room/bass/stage1/stage1PhysicalFeasibility';
import { prepareStage1Context, evaluateCandidate, computeStage1SourceTransfer } from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import { runStage1SearchForQuantity } from '@/components/room/bass/stage1/stage1PlacementEngine';
import { tuningFromElectronic } from '@/components/room/bass/stage1/stage1ElectronicCarryForward';
import { verifiedFinalist } from '@/components/room/bass/stage1/stage1FinalistEvidence';

// Stage 1's existing reference envelope only. No product curve or model leaves this boundary.
export const planningHeightM = getCabinetHeightM(STAGE1_SYMBOL_MODEL, 'vertical');
function wallMounting({roomDims, quantity, screenWidthM}) {
  const {widthM, lengthM, heightM} = roomDims;
  const footprint = s => stage1CabinetPlacement({x:s.xNorm*widthM, y:s.yNorm*lengthM}, roomDims);
  const accept = ({sources}) => sources.length === quantity &&
    sources.filter(s => s.yNorm === 0).length === Math.min(quantity, 2) &&
    sources.every(s => {
      if (s.yNorm === 1) return true;
      if (s.yNorm !== 0 || heightM < 0.8 + planningHeightM) return false;
      const p = footprint(s);
      return p?.fits && Math.abs(2*p.x + p.width - widthM) + p.width <= screenWidthM + 1e-9;
    });
  const centre = s => {
    const p = footprint(s);
    return {x:p.x+p.width/2, y:p.y+p.height/2, z:(s.yNorm === 0 ? 0.8 : 0.1) + planningHeightM/2};
  };
  // Halfway between touching the centreline and the screen edge.
  const pairSeed = Math.min(0.45, 0.5 - screenWidthM/(4*widthM));
  return {accept, centre, pairSeed};
}

// Run the existing quantity search in the Guide worker, never through the durable
// placement store. Its per-run transfer store is private to this mounting geometry.
export async function preliminaryPlacement(input) {
  const {quantity, seatingPositions} = input;
  if (![1,2,4].includes(quantity) || !seatingPositions?.length) return null;
  const mounting = wallMounting(input);
  const context = {...prepareStage1Context(input), mounting};
  const pool = {
    evaluate: async (candidate, options) => evaluateCandidate(candidate, context, options),
    computeSource: async (source, options) => computeStage1SourceTransfer(source, context, options.pointsPerOctave),
  };
  const result = await runStage1SearchForQuantity({...input, mounting, pool, electronic:true});
  if (result?.status !== 'complete' || !result.recommendationId) return null;
  const chosen = [result.recommendationFinalist, ...result.finalists].find(f => f?.id === result.recommendationId);
  if (!chosen?.qualification || !mounting.accept(chosen) || !verifiedFinalist(chosen, quantity, context.fingerprint, seatingPositions)) return null;
  const tuning = tuningFromElectronic(chosen.electronic, quantity);
  if (chosen.electronic?.applied && !tuning) return null;
  const sources = chosen.sources.map(({x,y,z}, i) => ({id:`guide-${i+1}`, x,y,z,
    tuning:tuning?.[i] ?? {gainDb:0, delayMs:0, polarity:1, phaseControlDeg:0}}));
  return {sources, status:result.recommendationStatus, elapsedMs:result.searchTimingMs};
}