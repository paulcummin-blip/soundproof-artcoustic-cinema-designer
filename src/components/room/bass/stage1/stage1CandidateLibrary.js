// The ONE Stage 1 candidate library and its installation decision, shared by the
// Room Mode Optimiser search and the Bass Seating Guide's chosen layouts.
import { generateStage1Candidates } from './stage1CandidateGenerator';
import { generateAddedCoverageCandidates } from './stage1AddedCoverage';
import { stage1CandidateFeasibility } from './stage1PhysicalFeasibility';
import { stage1Installation } from './stage1Installation';
import { standardArrangements } from '../seatingGuide/standardArrangements';

export function stage1CandidateLibrary(quantity, roomDims, {includeAddedCoverage = true} = {}) {
  const installation = stage1Installation(roomDims);
  const {candidates: existing, rejected, familyCoverage} = generateStage1Candidates(quantity);
  existing.push(...standardArrangements(quantity, existing), ...installation.seeds(quantity));
  const added = includeAddedCoverage ? generateAddedCoverageCandidates(quantity, existing, roomDims) : [];
  const buildable = candidate => installation.accept(candidate) &&
    stage1CandidateFeasibility(candidate, roomDims).feasible;
  return {existing, added, buildable, rejected, familyCoverage, installation};
}