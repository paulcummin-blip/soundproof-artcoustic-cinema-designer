import { prepareStage1Context, evaluateCandidate, computeStage1SourceTransfer, stage1SourceTransferKey } from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import { runStage1SearchForQuantity } from '@/components/room/bass/stage1/stage1PlacementEngine';
import { tuningFromElectronic } from '@/components/room/bass/stage1/stage1ElectronicCarryForward';
import { verifiedFinalist } from '@/components/room/bass/stage1/stage1FinalistEvidence';
import { chosenLayoutAccept, layoutCandidates, layoutOf, matchesLayout } from '@/components/room/bass/seatingGuide/layoutSelection';
import { rankLayouts } from '@/components/room/bass/seatingGuide/rankLayouts';

export { planningHeightM } from '@/components/room/bass/stage1/stage1Installation';

// Run the existing quantity search in the Guide worker, never through the durable
// placement store. `transfers` may be shared between quantities of the SAME room,
// listeners and physics: a source's transfer does not depend on the others.
// `turn` lets the worker hold a background quantity back between evaluations.
export async function preliminaryPlacement(input, {turn, transfers = new Map()} = {}) {
  const {quantity, seatingPositions, screenWidthM} = input;
  if (![1,2,4].includes(quantity) || !seatingPositions?.length) return null;
  const search = {...input, roomDims: {...input.roomDims, screenWidthM}};
  const context = prepareStage1Context(search);
  const {installation} = context;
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
  let chosen, status, elapsedMs;
  if (input.selection) {
    const started = performance.now();
    const candidates = layoutCandidates(search.roomDims, quantity)
      .filter(c => matchesLayout(layoutOf(c.sources), input.selection));
    ({chosen, status} = await rankLayouts(candidates,
      {pool, quantity, fingerprint: context.fingerprint, seatingPositions}));
    elapsedMs = performance.now() - started;
  } else {
    const result = await runStage1SearchForQuantity({...search, pool, electronic:true});
    if (result?.status !== 'complete' || !result.recommendationId) return null;
    chosen = [result.recommendationFinalist, ...result.finalists].find(f => f?.id === result.recommendationId);
    status = result.recommendationStatus;
    elapsedMs = result.searchTimingMs;
  }
  const accept = input.selection ? chosenLayoutAccept(search.roomDims) : installation.accept;
  if (!chosen?.qualification || !accept(chosen) || !verifiedFinalist(chosen, quantity, context.fingerprint, seatingPositions)) return null;
  const tuning = tuningFromElectronic(chosen.electronic, quantity);
  if (chosen.electronic?.applied && !tuning) return null;
  const sources = chosen.sources.map((source, i) => ({id:`guide-${i+1}`, ...installation.centre(source),
    tuning:tuning?.[i] ?? {gainDb:0, delayMs:0, polarity:1, phaseControlDeg:0}}));
  return {sources, layout:layoutOf(chosen.sources), status, elapsedMs};
}