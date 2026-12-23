/**
 * REPORT-09B.2. PROOF ONLY. Candidate treatments for artwork that is reproduced
 * very small. Nothing outside /admin/elevation-proof may import this module until
 * a candidate has been approved by eye.
 *
 * Every candidate starts from the same original pixels, is worked at the source's
 * own resolution and changes ink only. Size, crop, placement and clipping are
 * never touched, and the outline is strengthened inwards, so the cabinet never
 * becomes larger.
 *
 *   lineMm    printed line weight aimed for. The growth needed is worked out from
 *             this artwork's own line weight at its own printed size, so a larger
 *             reproduction needs less and, past its aim, none. It is an aim for a
 *             raster drawing, not an exact vector stroke.
 *   gapShare  how much of any white gap its two lines may take between them. A gap
 *             always keeps the rest, so drivers and details cannot merge.
 *   contrast  darkness range stretched to full ink. Below `from` stays white.
 */
export const TREATMENTS = Object.freeze({
  A: { label: 'A · Original', note: 'Current approved artwork, untouched.' },
  B: { label: 'B · Contrast', note: 'Soft line edges darkened. No line is widened.', contrast: { from: 0.02, to: 0.4 } },
  C1: { label: 'C1 · Light', note: 'Fine lines aim for 0.10 mm, keeping at least 70% of every gap.', lineMm: 0.10, gapShare: 0.30 },
  C2: { label: 'C2 · Medium', note: 'Fine lines aim for 0.13 mm, keeping at least 55% of every gap.', lineMm: 0.13, gapShare: 0.45 },
  C3: { label: 'C3 · Strong', note: 'Fine lines aim for 0.18 mm, keeping only 30% of every gap.', lineMm: 0.18, gapShare: 0.70 },
  D: { label: 'D · Balanced', note: 'Softer contrast with fine lines aiming for 0.10 mm, keeping at least 65% of every gap.', lineMm: 0.10, gapShare: 0.35, contrast: { from: 0.04, to: 0.55 } },
});
export const TREATMENT_IDS = Object.keys(TREATMENTS);

/** Printed darkness (0 to 1) at which a pixel counts as part of a drawn line. */
const INK = 0.25;
/** Away from the middle of a gap, distance to the nearest line rises about 1 per pixel. */
const SLOPE = 0.75;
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

/** White reached from the crop's own edge: outside the cabinet, never inked. */
function outside(ink, width, height) {
  const seen = new Uint8Array(ink.length);
  const queue = [];
  const visit = (i) => { if (!ink[i] && !seen[i]) { seen[i] = 1; queue.push(i); } };
  for (let x = 0; x < width; x += 1) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y += 1) { visit(y * width); visit(y * width + width - 1); }
  while (queue.length) {
    const i = queue.pop();
    const x = i % width;
    if (x) visit(i - 1);
    if (x < width - 1) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i < ink.length - width) visit(i + width);
  }
  return seen;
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
  const ink = Uint8Array.from(darkness, (value) => (value >= INK ? 1 : 0));
  const distance = distanceTo(ink, width, height);
  const inner = distanceTo(ink.map((value) => 1 - value), width, height);
  const core = halfWidths(inner, width, height);
  const lines = [];
  const inks = [];
  ink.forEach((value, i) => {
    if (!value) return;
    inks.push(darkness[i]);
    if (core[i] === inner[i]) lines.push(2 * inner[i] - 1);
  });
  inks.sort((a, b) => a - b);
  return {
    crop, darkness, ink, distance,
    half: halfWidths(distance, width, height),
    outside: outside(ink, width, height),
    linePx: median(lines),
    inkDarkness: inks[Math.floor(inks.length * 0.9)] || 0,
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
    if (growth && distance[p] > 0 && !analysis.outside[p]) {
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
export function whiteAreas(darkness, width, minShare = 0.0005) {
  const seen = Uint8Array.from(darkness, (value) => (value >= INK ? 1 : 0));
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