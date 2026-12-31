// SEAT-11A: rank one selection with the existing Stage 1 evaluation, tuning,
// ordering and qualification, exactly as the search ranks its refined pool.
import { createSourceTransferStore } from '@/components/room/bass/stage1/stage1SourceTransferStore';
import { STAGE1_REFINEMENT_POINTS_PER_OCTAVE as PPO } from '@/components/room/bass/stage1/stage1Constants';
import { compareRefinedEvidence } from '@/components/room/bass/stage1/stage1ElectronicOptimisation';
import { selectQualifiedCandidate } from '@/components/room/bass/stage1/stage1AcousticQualification';
import { selectPreliminaryPlacement } from '../bda/stage1CancellationJudgement';
import { finalistKey, verifiedFinalist } from '@/components/room/bass/stage1/stage1FinalistEvidence';

export async function rankLayouts(candidates, {pool, quantity, fingerprint, seatingPositions}) {
  const store = createSourceTransferStore(pool);
  await store.ensure(candidates, PPO);
  const evaluated = [];
  for (const candidate of candidates) {
    const result = await pool.evaluate(candidate, {pointsPerOctave: PPO, returnResponseEvidence: true,
      sourceTransfers: store.forCandidate(candidate, PPO), electronic: true});
    if (result && verifiedFinalist(result, quantity, fingerprint, seatingPositions)) evaluated.push(result);
  }
  evaluated.sort(compareRefinedEvidence);
  const {target, bestAvailable, status} = selectQualifiedCandidate(evaluated,
    f => finalistKey(f, quantity, fingerprint));
  return {chosen: selectPreliminaryPlacement(target || bestAvailable || evaluated[0] || null, evaluated), status};
}