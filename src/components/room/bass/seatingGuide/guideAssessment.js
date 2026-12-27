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

// At 96 points per octave, require support in an adjacent bin. Take the
// deeper of the two supported pairs, never averaging a trough with peaks.
// Use only in-band samples, including the ends. Keep the deepest supported
// deficit, even if it occupies the entire band and has no local shoulders.
export function assessCurve(curve, reference) {
  let standard = 0, focus = 0;
  for (let i = 1; i < curve.length - 1; i++) {
    const { frequency, spl } = curve[i];
    if (frequency < 20 || frequency > 120) continue;
    const left = curve[i - 1], right = curve[i + 1];
    const deficit = (low, high) => reference - Math.max(spl, Math.min(
      left.frequency >= low ? left.spl : Infinity,
      right.frequency <= high ? right.spl : Infinity,
    ));
    standard = Math.max(standard, deficit(20, 120));
    if (frequency >= 30 && frequency <= 60) focus = Math.max(focus, deficit(30, 60));
  }
  return { standard: guideDepth(standard), focus: guideDepth(focus) };
}

// The same transparent ink is used by the plan and its key. Leave contrast
// above 10 dB so that a difficult room doesn't become a solid red rectangle.
export function guideOpacity(db) {
  if (db < 4) return 0;
  if (db < 6) return db === 4 ? 0.07 : 0.11;
  if (db < 10) return 0.16 + (db - 6) * 0.035;
  return 0.34 + 0.34 * (1 - Math.exp(-(db - 10) / 13));
}

export function guideInk(db) {
  const deep = Math.min(1, Math.max(0, db - 10) / 20);
  return [230 - 102 * deep, 48 - 36 * deep, 53 - 17 * deep, 255 * guideOpacity(db)];
}