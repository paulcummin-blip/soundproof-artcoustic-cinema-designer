import { applyBassSmoothing } from '@/components/room/bass/bassGraphSmoothing';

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

// Smooth the full response to 1/3 octave first, then take the deepest deficit
// in each band. Narrow theoretical nulls average out; broad losses remain.
// Retain every fourth smoothed sample for spatial comparison (approximately 1/24
// octave). Both the coarse screen and detailed map use the same frequency bins.
export const CONSISTENCY_SAMPLE_STEP = 4;
export function assessCurve(curve, reference, includeFocusSamples = false) {
  let standard = 0, focus = 0, focusIndex = 0;
  const focusSamples = [];
  for (const { frequency, spl } of applyBassSmoothing(curve, 'third')) {
    if (frequency < 20 || frequency > 120) continue;
    standard = Math.max(standard, reference - spl);
    if (frequency >= 30 && frequency <= 60) {
      focus = Math.max(focus, reference - spl);
      if (includeFocusSamples && focusIndex++ % CONSISTENCY_SAMPLE_STEP === 0)
        focusSamples.push(spl);
    }
  }
  return { standard: guideDepth(standard), focus: guideDepth(focus), ...(includeFocusSamples ? { focusSamples } : {}) };
}

// The colours as they appear on the white plan, shared by the map and its key.
// Below 4 dB is neutral: no red tint may reach an area assessed at 0–3 dB.
const NEUTRAL = [[255, 255, 255], [255, 255, 255], [250, 250, 250], [246, 246, 246]];
// Trial gentler moderate-cancellation shading. Dark red begins at 9 dB.
// The predicted deficit, smoothing and exact seat checks are unchanged.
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