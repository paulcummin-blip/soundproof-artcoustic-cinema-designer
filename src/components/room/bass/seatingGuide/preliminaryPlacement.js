import { getCabinetHeightM } from '@/components/utils/subwooferInstanceMigration';
import { stage1CabinetPlacement, STAGE1_SYMBOL_MODEL } from '@/components/room/bass/stage1/stage1PhysicalFeasibility';
import { prepareStage1Context, evaluateCandidate, computeStage1SourceTransfer, stage1SourceTransferKey } from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import { screenRow } from '@/components/room/bass/seatingGuide/standardArrangements';
import { runStage1SearchForQuantity } from '@/components/room/bass/stage1/stage1PlacementEngine';
import { tuningFromElectronic } from '@/components/room/bass/stage1/stage1ElectronicCarryForward';
import { verifiedFinalist } from '@/components/room/bass/stage1/stage1FinalistEvidence';

// Stage 1's existing reference envelope only. No product curve or model leaves this boundary.
export const planningHeightM = getCabinetHeightM(STAGE1_SYMBOL_MODEL, 'vertical');
function wallMounting({roomDims, quantity, screenWidthM}) {
  const {widthM, lengthM, heightM} = roomDims;
  const footprint = s => stage1CabinetPlacement({x:s.xNorm*widthM, y:s.yNorm*lengthM}, roomDims);
  // Front or rear wall only, in any split. Front cabinets stay behind the screen.
  const accept = ({sources}) => sources.length === quantity &&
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
  // Four behind the screen, spread across it: the standard rows can all miss a narrow screen.
  const seeds = () => {
    const width = footprint({xNorm:0.5, yNorm:0})?.width;
    const outer = (screenWidthM - width)/2;
    return quantity === 4 && outer*2/3 >= width ? [screenRow(outer/widthM)] : [];
  };
  return {accept, centre, pairSeed, seeds};
}

// Run the existing quantity search in the Guide worker, never through the durable
// placement store. `transfers` may be shared between quantities of the SAME room,
// listeners and physics: a source's transfer does not depend on the others.
// `turn` lets the worker hold a background quantity back between evaluations.
export async function preliminaryPlacement(input, {turn, transfers = new Map()} = {}) {
  const {quantity, seatingPositions} = input;
  if (![1,2,4].includes(quantity) || !seatingPositions?.length) return null;
  const mounting = wallMounting(input);
  const context = {...prepareStage1Context(input), mounting};
  const pool = {
    evaluate: async (candidate, options) => {
      await turn?.();
      return evaluateCandidate(candidate, context, options);
    },
    computeSource: async (source, options) => {
      await turn?.();
      const key = stage1SourceTransferKey(source, options.pointsPerOctave);
      if (!transfers.has(key)) transfers.set(key, computeStage1SourceTransfer(source, context, options.pointsPerOctave));
      return transfers.get(key);
    },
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