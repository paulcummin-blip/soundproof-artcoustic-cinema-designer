import { computeNormalizedRoomTransfer } from '@/components/room/bass/normalizedRoomTransferEngine';
import { prepareModeBank } from '@/bass/core/rewBassEngine';
import { REW_SOURCE_CURVES } from '@/components/room/bass/rewSourceCurves';
import { canUseExactRoomPreviewBatch, prepareExactRoomPreviewTransferEvaluator } from '@/components/room/bass/exactRoomPreviewBatch';
import { assessCurve, driveReference } from '@/components/room/bass/seatingGuide/guideAssessment';
import { STAGE1_REFINEMENT_POINTS_PER_OCTAVE } from '../stage1/stage1Constants';

// One immutable source setup per worker. Keep the original mode bank and full
// frequency axis even for the narrow view. No RSP, product response or EQ.
export function prepareGuide({ roomDims, physicsOptions, subsForSimulation }) {
  const pointsPerOctave = 96;
  const preparedModes = prepareModeBank(roomDims, {
    ...physicsOptions, freqMinHz: 15, freqMaxHz: 200, smoothing: 'none', pointsPerOctave,
  });
  const exactPreviewEvaluator = canUseExactRoomPreviewBatch(physicsOptions, subsForSimulation)
    ? prepareExactRoomPreviewTransferEvaluator({ roomDims, sources: subsForSimulation, physics: physicsOptions,
      preparedModes, pointsPerOctave, sourceCurve: REW_SOURCE_CURVES.flat_rew_reference, contiguous: true }) : null;
  return (positions, includeFocusSamples = false) => {
    if (!positions.length) return [];
    const result = computeNormalizedRoomTransfer({
      roomDims, physicsOptions, subsForSimulation, preparedModes, pointsPerOctave,
      seatingPositions: positions, listenerSelection: {mode:'all'}, useExactPreviewBatch: true, exactPreviewEvaluator,
    });
    if (result.status !== 'complete' || result.seatCurves.length !== positions.length) throw Error('Incomplete transfer');
    const reference = driveReference(subsForSimulation, result.normalizationReference.sourceCurveDb);
    return result.seatCurves.map(({responseData, seatIndex}, index) => {
      if (index !== seatIndex || responseData.length !== result.frequencies.length || !Number.isFinite(reference)) {
        throw Error('Incomplete guide point');
      }
      return assessCurve(responseData, reference, includeFocusSamples, pointsPerOctave / STAGE1_REFINEMENT_POINTS_PER_OCTAVE);
    });
  };
}

// Regular room-space grid, not canvas pixels. Compute alternating nodes first
// for an early preview. Refinement fills the gaps without repeating a point.
export function guidePlan({roomDims: {widthM: width, lengthM: length}, z, physicsOptions, subsForSimulation}) {
  // Only reuse a reflection if the complete flat-source field is invariant:
  // matching boundaries and a one-to-one match of XYZ and every tuning value.
  // Never infer symmetry from quantity or layout names. Seats are always exact.
  const symmetric = (axis, size, wall, opposite) => {
    if (!canUseExactRoomPreviewBatch(physicsOptions, subsForSimulation)) return false;
    const absorption = physicsOptions.surfaceAbsorption;
    if (!absorption || absorption[wall] !== absorption[opposite]) return false;
    const other = axis === 'x' ? 'y' : 'x';
    const remaining = [...subsForSimulation];
    return subsForSimulation.every(s => {
      const i = remaining.findIndex(t => s[axis] + t[axis] === size && s[other] === t[other]
        && s.z === t.z && JSON.stringify(s.tuning) === JSON.stringify(t.tuning));
      if (i < 0) return false;
      remaining.splice(i, 1);
      return true;
    });
  };
  const mirrorX = symmetric('x', width, 'left', 'right');
  const mirrorY = symmetric('y', length, 'front', 'back');
  const intervals = size => 4 * Math.min(14, Math.ceil(size / 0.8));
  const nx = intervals(width), ny = intervals(length);
  const standard = new Float64Array((nx + 1) * (ny + 1));
  const focus = new Float64Array(standard.length);
  let spectra = null, sampleCount = 0;
  const varied = new Set(subsForSimulation?.map(s => JSON.stringify(s.tuning))).size > 1;
  const firstStep = varied || nx * ny > 900 ? 4 : 2;
  const passes = [];
  for (let step = firstStep; step >= 1; step /= 2) {
    const points = [];
    for (let j = 0; j <= (mirrorY ? ny / 2 : ny); j += step) {
      for (let i = 0; i <= (mirrorX ? nx / 2 : nx); i += step) {
        if (step < firstStep && i % (2 * step) === 0 && j % (2 * step) === 0) continue;
        const columns = mirrorX ? [i, nx - i] : [i];
        const rows = mirrorY ? [j, ny - j] : [j];
        const indices = rows.flatMap(r => columns.map(c => r * (nx + 1) + c));
        points.push({x: i * width / nx, y: j * length / ny, z, indices});
      }
    }
    passes.push({step, points});
  }
  return {
    passes,
    batchSize: varied ? 24 : 64,
    apply(chunk, values) {
      values.forEach((value, i) => {
        if (value.focusSamples?.length && !spectra) {
          sampleCount = value.focusSamples.length;
          spectra = new Float32Array(standard.length * sampleCount).fill(NaN);
        }
        for (const index of chunk[i].indices) {
          standard[index] = value.standard;
          focus[index] = value.focus;
          if (spectra && value.focusSamples?.length === sampleCount) spectra.set(value.focusSamples, index * sampleCount);
        }
      });
    },
    field(step) {
      const visible = (_, i) => !(i % (nx + 1) % step || Math.floor(i / (nx + 1)) % step);
      const plane = values => ({width, length, nx: nx / step, ny: ny / step,
        values: step === 1 ? values : values.filter(visible)});
      return {standard: plane(standard), focus: {...plane(focus), ...(step === 1 && spectra ? {spectra, sampleCount} : {})}, complete: step === 1};
    },
  };
}

export function* guideGrid(setup, evaluate) {
  const plan = guidePlan(setup);
  for (const {step, points} of plan.passes) {
    for (let start = 0; start < points.length; start += plan.batchSize) {
      const chunk = points.slice(start, start + plan.batchSize);
      plan.apply(chunk, evaluate(chunk, true));
      if (start + chunk.length < points.length) yield null;
    }
    yield plan.field(step);
  }
}