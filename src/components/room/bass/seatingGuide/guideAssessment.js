import { applyBassSmoothing } from '@/components/room/bass/bassGraphSmoothing';
import { assessCancellation } from './guideCancellation';

// Advisory only. A unity transfer is the same reference everywhere: flat
// source normalisation, adjusted for the actual total input energy. Common
// gain cancels out. Only the reference uses energy; the measured response
// is always the engine's coherent pressure sum. No seat or room percentiles.
export function driveReference(sources, flatDb) {
  const energy = sources.reduce((sum, s) => sum + 10 ** (s.tuning.gainDb / 10), 0);
  return flatDb + 10 * Math.log10(energy);
}

export function guideDepth(shortfall) {
  return Math.floor(Math.max(0, shortfall));
}

// Use the shared cancellation rule for risk. Keep the original smoothed
// spectrum for the Guide's ancillary consistency comparison.
export const CONSISTENCY_SAMPLE_STEP = 4;
// The frequency-axis builder appends the exact upper endpoint, even when it
// falls between logarithmic samples. Retain it when selecting the Layout axis.
export function cancellationAssessmentCurve(curve, stride) {
  return stride === 1 ? curve : curve.filter((_, i) => i % stride === 0 || i === curve.length - 1);
}
export function assessCurve(curve, reference, includeFocusSamples = false, cancellationStride = 1) {
  const comparable = cancellationAssessmentCurve(curve, cancellationStride);
  const scores = assessCancellation(comparable, reference);
  if (!includeFocusSamples) return scores;
  const focusSamples = [];
  let focusIndex = 0;
  for (const { frequency, spl } of applyBassSmoothing(curve, 'third')) {
    if (frequency >= 30 && frequency <= 60 && focusIndex++ % CONSISTENCY_SAMPLE_STEP === 0)
      focusSamples.push(spl);
  }
  return { ...scores, focusSamples };
}

// The colours as they appear on the white plan, shared by the map and its key.
// Below severity 4 is neutral. These are risk colours, no longer dB labels.
const NEUTRAL = [[255, 255, 255], [255, 255, 255], [250, 250, 250], [246, 246, 246]];
// Preserve accepted ink opacity and dark-red severity boundary.
const RED_INK_OPACITY = 0.82;
const RED = [[4, [250, 240, 239]], [5, [236, 211, 207]], [6, [225, 185, 180]], [8, [188, 105, 106]], [9, [165, 38, 61]], [30, [74, 14, 26]]]
  .map(([db, rgb]) => [db, rgb.map(channel => Math.round(255 - (255 - channel) * RED_INK_OPACITY))]);

export function guideColour(db) {
  if (db < 4) return NEUTRAL[Math.floor(Math.max(0, db))];
  const next = RED.findIndex(([at]) => at > db);
  if (next < 0) return RED[RED.length - 1][1];
  const [from, a] = RED[next - 1], [to, b] = RED[next];
  return a.map((channel, i) => Math.round(channel + (b[i] - channel) * (db - from) / (to - from)));
}

// The same colour as the most transparent ink that produces it over white, so
// the plan underneath stays visible.
export function guideInk(db) {
  const colour = guideColour(db), alpha = 255 - Math.min(...colour);
  if (!alpha) return [255, 255, 255, 0];
  return [...colour.map(channel => Math.round((channel - (255 - alpha)) * 255 / alpha)), alpha];
}