import { useEffect, useMemo, useState } from 'react';
import { usePlacementDragActive } from '@/components/state/userInteractionStore';
import { STAGE1_REFINEMENT_POINTS_PER_OCTAVE } from '../stage1/stage1Constants';
import { createStage1EvaluationPool } from '../stage1/stage1EvaluationPool';
import { verifiedFinalist } from '../stage1/stage1FinalistEvidence';
import { PRELIMINARY_CANCELLATION_VERSION } from './stage1PrimaryNullMarkers';

const fields = ['one_sub_result', 'two_sub_result', 'four_sub_result'];
const contenders = bucket => [...(bucket.finalists || []), bucket.recommendationFinalist, bucket.preliminaryRecommendationFinalist].filter(Boolean);
const current = f => f.preliminaryAcoustics?.version === PRELIMINARY_CANCELLATION_VERSION;

// Legacy caches still own their design and qualification. Enrich only the
// retained finalists, in memory, using their saved geometry and certified tuning.
export function usePreliminaryPlacementView(state, context) {
  const [restored, setRestored] = useState(null);
  const dragging = usePlacementDragActive();
  const jobs = useMemo(() => fields.flatMap(field => {
    const bucket = state?.[field];
    if (!bucket || bucket.preliminaryAdviceVersion === PRELIMINARY_CANCELLATION_VERSION) return [];
    return [...new Map(contenders(bucket).map(f => [f.id, f])).values()]
      .filter(f => !current(f) && verifiedFinalist(f, bucket.quantity, state.fingerprint, context.seatingPositions))
      .map(candidate => ({ field, candidate }));
  }), [state, context.seatingPositions]);
  useEffect(() => {
    if (!jobs.length || dragging || restored?.state === state) return;
    const controller = new AbortController();
    const pool = createStage1EvaluationPool({ size: 2, context, signal: controller.signal });
    const options = { pointsPerOctave: STAGE1_REFINEMENT_POINTS_PER_OCTAVE, savedPreliminaryEvidence: true };
    Promise.allSettled(jobs.map(({ candidate }) => pool.evaluate(candidate, options))).then(results => {
      if (controller.signal.aborted) return;
      const view = { ...state };
      for (const field of fields) {
        const bucket = state[field];
        if (!bucket) continue;
        const byId = new Map(jobs.flatMap((job, i) => job.field === field && results[i].status === 'fulfilled'
          ? [[job.candidate.id, results[i].value]] : []));
        const attach = f => f && byId.get(f.id) ? { ...f, preliminaryAcoustics: byId.get(f.id) } : f;
        view[field] = { ...bucket, finalists: (bucket.finalists || []).map(attach),
          recommendationFinalist: attach(bucket.recommendationFinalist), preliminaryRecommendationFinalist: attach(bucket.preliminaryRecommendationFinalist) };
      }
      setRestored({ state, view });
    }).finally(() => pool.terminateAll());
    return () => { controller.abort(); pool.terminateAll(); };
    // The Stage 1 state identity already binds room, physics, seats and RSP.
  }, [jobs, state, dragging, restored]);
  return restored?.state === state ? restored.view : state;
}