/**
 * REPORT-09B.2. Measures the finished comparison PDF, every candidate under the
 * same rendering. Figures inform the review; they never choose a winner.
 */
import { renderArea } from './inspectProofPdf';

const POINTS_PER_MM = 72 / 25.4;
const PAGE_HEIGHT_MM = 297;
const PAD_MM = 0.6;
const FINE = 8;
const VISIBLE_DROP = 40;

/** A placement's box in PDF points, with a margin in mm. */
export function placementBox({ pageMm, wMm, hMm }, pad = 0) {
  return [pageMm.x - pad, PAGE_HEIGHT_MM - pageMm.y - hMm - pad, pageMm.x + wMm + pad, PAGE_HEIGHT_MM - pageMm.y + pad].map((v) => v * POINTS_PER_MM);
}

/** The speaker examined first: the middle one, clear of the screen frame at either side. */
export const clearSpeaker = (placements) => Math.floor(placements.length / 2);

function lumaOf(canvas) {
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const luma = new Float32Array(data.length / 4);
  for (let i = 0; i < luma.length; i += 1) luma[i] = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
  return { luma, width: canvas.width, height: canvas.height };
}

/** Share of the cabinet's edge, walked all the way round, on which a line is visible. */
function edgeContinuity({ luma, width, height }, paperLuma) {
  const depth = Math.ceil(Math.min(width, height) * 0.06);
  const seen = (x, y, dx, dy) => {
    for (let n = 0; n < depth; n += 1) if (luma[(y + n * dy) * width + x + n * dx] < paperLuma - VISIBLE_DROP) return 1;
    return 0;
  };
  let hits = 0;
  for (let x = 0; x < width; x += 1) hits += seen(x, 0, 0, 1) + seen(x, height - 1, 0, -1);
  for (let y = 0; y < height; y += 1) hits += seen(0, y, 1, 0) + seen(width - 1, y, -1, 0);
  return hits / (2 * (width + height));
}

export async function measureTreatments(pdf, sheets) {
  const results = [];
  let reference = null;
  for (let index = 0; index < sheets.length; index += 1) {
    const { id, placements } = sheets[index];
    const shown = placements[clearSpeaker(placements)];
    if (!shown) return [];
    const page = index + 1;
    const normal = lumaOf(await renderArea(pdf, page, 1, placementBox(shown)));
    const fine = lumaOf(await renderArea(pdf, page, FINE, placementBox(shown)));
    const around = lumaOf(await renderArea(pdf, page, FINE, placementBox(shown, PAD_MM)));
    if (!reference) {
      const paperLuma = Math.max(...normal.luma);
      reference = { paperLuma, inked: normal.luma.map((value) => (value < paperLuma - 4 ? 1 : 0)), around };
    }
    const region = Array.from(normal.luma).filter((_, i) => reference.inked[i]);
    const below = (limit) => region.filter((value) => value < limit).length / region.length;
    // Anything that differs from the original beyond the cabinet's edge would be spill.
    const pad = Math.floor((PAD_MM / 25.4) * 96 * FINE) - 2;
    let spill = 0;
    around.luma.forEach((value, i) => {
      const x = i % around.width;
      const y = Math.floor(i / around.width);
      const outside = x < pad || y < pad || x >= around.width - pad || y >= around.height - pad;
      if (outside && Math.abs(value - reference.around.luma[i]) > 8) spill += 1;
    });
    results.push({
      id, ...shown,
      renderPx: `${normal.width}×${normal.height}`,
      darkest: Math.round(Math.min(...normal.luma)),
      mean: Math.round(region.reduce((a, b) => a + b, 0) / region.length),
      below128: below(128), below192: below(192),
      edge: edgeContinuity(fine, reference.paperLuma),
      spill,
    });
  }
  return results;
}