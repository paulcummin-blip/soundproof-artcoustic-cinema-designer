// LIBRARY-02 — beamwidth derived from measured polar slices.
// This is a DERIVED presentation of existing measurements, not new data. It is never
// presented as a measurement and is exported separately under "derived".
// Pure module: no imports.

const BAND_HALF_WIDTH = Math.pow(2, 1 / 6);

const byFrequency = (curve) => [...curve].sort((a, b) => a.frequency - b.frequency);

/** 1/3-octave centre frequencies (base 2, reference 1 kHz) within [minHz, maxHz]. */
export function thirdOctaveCentres(minHz, maxHz) {
  const out = [];
  for (let n = -30; n <= 14; n += 1) {
    const f = 1000 * Math.pow(2, n / 3);
    if (f >= minHz && f <= maxHz) out.push(f);
  }
  return out;
}

// Mean dB of the measured points inside the 1/3-octave band centred on f. When the band
// holds no point, log-frequency interpolation between the neighbouring points is used.
function bandLevel(sorted, f) {
  const lo = f / BAND_HALF_WIDTH;
  const hi = f * BAND_HALF_WIDTH;
  let sum = 0;
  let count = 0;
  for (const p of sorted) {
    if (p.frequency >= lo && p.frequency <= hi) {
      sum += p.spl;
      count += 1;
    }
  }
  if (count) return sum / count;
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].frequency >= f) {
      const a = sorted[i - 1];
      const b = sorted[i];
      const t = (Math.log(f) - Math.log(a.frequency)) / (Math.log(b.frequency) - Math.log(a.frequency));
      return a.spl + (b.spl - a.spl) * t;
    }
  }
  return null;
}

// First angle (moving away from the axis) at which the level has fallen by thresholdDb,
// linearly interpolated between measured angles. Null if never reached in the measured range.
function crossing(points, thresholdDb) {
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].drop >= thresholdDb) {
      const a = points[i - 1];
      const b = points[i];
      if (a.drop >= thresholdDb) return a.angle;
      return a.angle + ((thresholdDb - a.drop) / (b.drop - a.drop)) * (b.angle - a.angle);
    }
  }
  return null;
}

/**
 * Beamwidth at the -thresholdDb points of one measured plane.
 * @param {Object<string, Array<{frequency:number, spl:number}>>} plane  angle(deg) -> curve
 * @returns {Array|null} rows { frequency_hz, positive_half_angle_deg, negative_half_angle_deg, beamwidth_deg }
 *   Angles are null where the level never falls by the threshold within the measured angles.
 */
export function deriveBeamwidth(plane, { thresholdDb = 6, minHz = 100, maxHz = 20000 } = {}) {
  if (!plane || !Array.isArray(plane[0]) || !plane[0].length) return null;
  const angles = Object.keys(plane).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  const sortedCurves = new Map(angles.map((a) => [a, byFrequency(plane[a])]));
  const onAxis = sortedCurves.get(0);
  const lowHz = Math.max(minHz, onAxis[0].frequency);
  const highHz = Math.min(maxHz, onAxis[onAxis.length - 1].frequency);

  const rows = [];
  for (const f of thirdOctaveCentres(lowHz, highHz)) {
    const ref = bandLevel(onAxis, f);
    if (ref === null) continue;
    const drops = [];
    for (const angle of angles) {
      const level = bandLevel(sortedCurves.get(angle), f);
      if (level !== null) drops.push({ angle, drop: ref - level });
    }
    const positive = drops.filter((d) => d.angle >= 0).sort((a, b) => a.angle - b.angle);
    const negative = drops.filter((d) => d.angle <= 0).map((d) => ({ angle: -d.angle, drop: d.drop })).sort((a, b) => a.angle - b.angle);
    const pos = crossing(positive, thresholdDb);
    const neg = crossing(negative, thresholdDb);
    rows.push({
      frequency_hz: Math.round(f * 100) / 100,
      positive_half_angle_deg: pos === null ? null : Math.round(pos * 100) / 100,
      negative_half_angle_deg: neg === null ? null : Math.round(neg * 100) / 100,
      beamwidth_deg: pos !== null && neg !== null ? Math.round((pos + neg) * 100) / 100 : null,
    });
  }
  return rows;
}