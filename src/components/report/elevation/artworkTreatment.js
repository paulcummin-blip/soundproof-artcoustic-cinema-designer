/**
 * ELEVATION-02 — Paul-approved D (Balanced), recovered from REPORT-09B.2.
 * The native-pixel analysis and treatment below are unchanged from the proof.
 * Geometry, asset identity and source bytes are never modified.
 */
export const BALANCED_ARTWORK_TREATMENT = Object.freeze({ label: 'D · Balanced', note: 'Softer contrast with fine lines aiming for 0.10 mm, keeping at least 65% of every gap.', lineMm: 0.10, gapShare: 0.35, contrast: { from: 0.04, to: 0.55 } });

/** Fainter than this is page, not drawing. */
const PAGE = 0.06;
/** A pixel is part of a line at this share of the artwork's own full ink, so pale artwork is read as completely as dark. */
const INK_SHARE = 0.3;
/** Away from the middle of a gap, distance to the nearest line rises about 1 per pixel. */
const SLOPE = 0.75;
/** A gap narrower than this (half-width, source pixels) is left exactly as drawn. */
const NARROWEST_GAP_PX = 3;
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Exact distance from every pixel to the nearest marked pixel (Felzenszwalb). */
function distanceTo(marked, width, height) {
  const field = Float64Array.from(marked, (value) => (value ? 0 : 1e12));
  const size = Math.max(width, height);
  const f = new Float64Array(size);
  const v = new Int32Array(size);
  const z = new Float64Array(size + 1);
  const pass = (start, step, n) => {
    for (let i = 0; i < n; i += 1) f[i] = field[start + i * step];
    let k = 0;
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q += 1) {
      let s;
      do { s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); } while (s <= z[k] && --k > -1);
      k += 1; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q += 1) {
      while (z[k + 1] < q) k += 1;
      field[start + q * step] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let x = 0; x < width; x += 1) pass(x, width, height);
  for (let y = 0; y < height; y += 1) pass(y * width, 1, width);
  return Float32Array.from(field, Math.sqrt);
}

/** For every pixel, the half-width of the gap (or line) it lies in. */
function halfWidths(distance, width, height) {
  const half = new Float32Array(distance.length);
  const limit = Math.hypot(width, height) + 1;
  const bucket = (value) => Math.min(value, limit) * 8 | 0;
  const starts = new Int32Array(bucket(limit) + 2);
  for (const value of distance) starts[bucket(value) + 1] += 1;
  for (let i = 1; i < starts.length; i += 1) starts[i] += starts[i - 1];
  const order = new Int32Array(distance.length);
  distance.forEach((value, i) => { order[starts[bucket(value)]++] = i; });
  for (let n = order.length - 1; n >= 0; n -= 1) {
    const i = order[n];
    const x = i % width;
    const y = (i - x) / width;
    let best = SLOPE;
    let uphill = -1;
    for (const [dx, dy] of NEIGHBOURS) {
      if (x + dx < 0 || y + dy < 0 || x + dx >= width || y + dy >= height) continue;
      const j = i + dx + dy * width;
      const slope = (distance[j] - distance[i]) / (dx && dy ? Math.SQRT2 : 1);
      if (slope >= best) { best = slope; uphill = j; }
    }
    half[i] = uphill < 0 ? distance[i] : half[uphill];
  }
  return half;
}

/** The darkness of this artwork's own full ink, and where its lines begin. */
export function inkLevels(darkness) {
  const inks = darkness.filter((value) => value > PAGE).sort();
  const full = inks[Math.floor(inks.length * 0.9)] || 0;
  return { full, line: Math.max(PAGE, full * INK_SHARE) };
}

const median = (values) => (values.length ? values.sort((a, b) => a - b)[values.length >> 1] : 0);

/** Printed darkness of the visible part of an artwork, 0 to 1. */
export function printedDarkness(data, imageWidth, crop) {
  const darkness = new Float32Array(crop.width * crop.height);
  for (let y = 0; y < crop.height; y += 1) {
    for (let x = 0; x < crop.width; x += 1) {
      const i = ((y + crop.y) * imageWidth + x + crop.x) * 4;
      const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      darkness[y * crop.width + x] = (data[i + 3] / 255) * (1 - luma / 255);
    }
  }
  return darkness;
}

/** Everything the candidates share about one artwork: read once from the original. */
export function analyseArtwork(data, imageWidth, crop) {
  const { width, height } = crop;
  const darkness = printedDarkness(data, imageWidth, crop);
  const levels = inkLevels(darkness);
  const ink = Uint8Array.from(darkness, (value) => (value >= levels.line ? 1 : 0));
  const distance = distanceTo(ink, width, height);
  const inner = distanceTo(ink.map((value) => 1 - value), width, height);
  const core = halfWidths(inner, width, height);
  const lines = [];
  ink.forEach((value, i) => { if (value && core[i] === inner[i]) lines.push(2 * inner[i] - 1); });
  return {
    crop, darkness, distance,
    half: halfWidths(distance, width, height),
    linePx: median(lines),
    inkDarkness: levels.full,
    lineDarkness: levels.line,
  };
}

/** How far each side of a line grows, in source pixels, at this printed size. */
export function lineGrowthPx(treatment, analysis, mmPerPx) {
  return treatment.lineMm ? Math.max(0, (treatment.lineMm / mmPerPx - analysis.linePx) / 2) : 0;
}

/** One candidate from the original pixels. Returns new bytes; the original is not changed. */
export function treatArtwork(data, imageWidth, analysis, treatment, mmPerPx) {
  const result = new Uint8ClampedArray(data);
  const { crop, darkness, distance, half, inkDarkness } = analysis;
  const growth = lineGrowthPx(treatment, analysis, mmPerPx);
  if (!growth && !treatment.contrast) return result;
  for (let p = 0; p < darkness.length; p += 1) {
    const before = darkness[p];
    let after = before;
    if (treatment.contrast) {
      const { from, to } = treatment.contrast;
      const t = Math.min(1, Math.max(0, (before - from) / (to - from)));
      after = Math.max(after, t * t * (3 - 2 * t) * Math.max(before, inkDarkness));
    }
    if (growth && distance[p] > 0 && half[p] >= NARROWEST_GAP_PX) {
      const reach = Math.min(growth, treatment.gapShare * half[p]);
      after = Math.max(after, Math.min(1, Math.max(0, reach - distance[p] + 1)) * inkDarkness);
    }
    if (after <= before) continue;
    const x = p % crop.width;
    const i = (((p - x) / crop.width + crop.y) * imageWidth + x + crop.x) * 4;
    result[i] = 0; result[i + 1] = 0; result[i + 2] = 0;
    result[i + 3] = Math.round(after * 255);
  }
  return result;
}

/** Separate white areas (drivers, panels) of at least `minShare` of the artwork. */
export function whiteAreas(darkness, width, lineDarkness, minShare = 0.0005) {
  const seen = Uint8Array.from(darkness, (value) => (value >= lineDarkness ? 1 : 0));
  const areas = [];
  for (let start = 0; start < seen.length; start += 1) {
    if (seen[start]) continue;
    const queue = [start];
    seen[start] = 1;
    let size = 0;
    while (queue.length) {
      const i = queue.pop();
      size += 1;
      const x = i % width;
      for (const [ok, j] of [[x > 0, i - 1], [x < width - 1, i + 1], [i >= width, i - width], [i < seen.length - width, i + width]]) {
        if (ok && !seen[j]) { seen[j] = 1; queue.push(j); }
      }
    }
    if (size >= seen.length * minShare) areas.push(start);
  }
  return areas.length;
}