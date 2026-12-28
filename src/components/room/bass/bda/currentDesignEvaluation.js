import { prepareStage1Context, evaluateCandidate } from '../stage1/stage1CandidateEvaluation';
import { STAGE1_REFINEMENT_POINTS_PER_OCTAVE } from '../stage1/stage1Constants';
import { buildStage1Option } from './stage1RecommendationSelection';

// A single independent finalist. The supplied positions are already acoustic
// centres. Never fit them a second time or carry installed tuning into discovery.
export function evaluateCurrentDesign({context, centres}) {
  const {widthM, lengthM, heightM} = context.roomDims;
  if (!centres?.length || !centres.every(({x,y,z}) =>
    [x,y,z].every(Number.isFinite) && x>=0 && x<=widthM && y>=0 && y<=lengthM && z>=0 && z<=heightM)) return null;
  const ctx = prepareStage1Context(context);
  const sources = centres.map(({x,y,z}) => ({ xNorm:x/widthM, yNorm:y/lengthM, centreM:{x,y,z} }));
  const candidate = { id:'design-'+JSON.stringify(centres), familyId:'current-design', sources };
  const result = evaluateCandidate(candidate, {...ctx, installation:{centre:s=>s.centreM}}, {
    pointsPerOctave:STAGE1_REFINEMENT_POINTS_PER_OCTAVE, returnResponseEvidence:true, electronic:true,
  });
  const option = buildStage1Option(result, sources.length, 'current', ctx.fingerprint, context, {});
  if (!option?.ready || !option.qualificationCurves || !option.recommendation?.evidence) return null;
  return {...option, coordinates: centres.map(({x,y,z})=>({x,y,z,placement:y<lengthM/2?'front':'rear'}))};
}
