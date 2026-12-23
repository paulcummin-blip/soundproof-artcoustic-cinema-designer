/**
 * REPORT-09B.2. PROOF ONLY. Gives one captured sheet's artwork a candidate
 * treatment. The sheet's page image, placement, clipping and foreground are the
 * same objects for every candidate: only the artwork image differs.
 */
import { analyseArtwork, lineGrowthPx, printedDarkness, treatArtwork, TREATMENTS, whiteAreas } from './artworkTreatments';

const bounds = (points) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
};
const overlap = (boxes) => boxes.reduce((a, b) => ({
  left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
}));

/** The source pixels a placement shows, and how large one prints, read from the placement itself. */
export function visibleSource({ quad, clips }, { width, height }, mmPerPagePx) {
  const [origin, right, , down] = quad;
  const u = [right[0] - origin[0], right[1] - origin[1]];
  const v = [down[0] - origin[0], down[1] - origin[1]];
  const det = u[0] * v[1] - u[1] * v[0];
  const toSource = ([x, y]) => {
    const [dx, dy] = [x - origin[0], y - origin[1]];
    return [((dx * v[1] - dy * v[0]) / det) * width, ((dy * u[0] - dx * u[1]) / det) * height];
  };
  const box = overlap([{ left: 0, top: 0, right: width, bottom: height }, ...clips.map((clip) => bounds(clip.map(toSource)))]);
  const x = Math.max(0, Math.floor(box.left));
  const y = Math.max(0, Math.floor(box.top));
  return {
    crop: { x, y, width: Math.min(width, Math.ceil(box.right)) - x, height: Math.min(height, Math.ceil(box.bottom)) - y },
    mmPerPx: (Math.hypot(...u) / width) * mmPerPagePx,
    page: overlap([bounds(quad), ...clips.map(bounds)]),
  };
}

async function readPixels(resource) {
  const image = new Image();
  image.src = resource.dataUrl;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = resource.width;
  canvas.height = resource.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, resource.width, resource.height).data;
}

async function encode(data, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

const pngKb = (dataUrl) => Math.round((dataUrl.length - dataUrl.indexOf(',')) * 0.75 / 1024);

/** One treatment desk per proof run: each original is read once and never re-treated. */
export function createTreatmentDesk() {
  const originals = new Map();
  const analyses = new Map();
  const treated = new Map();

  const original = (resource) => {
    if (!originals.has(resource.key)) originals.set(resource.key, readPixels(resource));
    return originals.get(resource.key);
  };

  async function treatResource(resource, view, id) {
    const { crop, mmPerPx } = view;
    const cropKey = [crop.x, crop.y, crop.width, crop.height].join('.');
    // Same source, crop, printed size and treatment: one image, however often it is placed.
    const key = `${resource.key}~${cropKey}~${mmPerPx.toFixed(6)}~${id}`;
    if (treated.has(key)) return treated.get(key);
    const pixels = await original(resource);
    const analysisKey = `${resource.key}~${cropKey}`;
    if (!analyses.has(analysisKey)) analyses.set(analysisKey, analyseArtwork(pixels, resource.width, crop));
    const analysis = analyses.get(analysisKey);
    const started = performance.now();
    const data = id === 'A' ? pixels : treatArtwork(pixels, resource.width, analysis, TREATMENTS[id], mmPerPx);
    const ms = Math.round(performance.now() - started);
    const output = id === 'A' ? resource : { key, width: resource.width, height: resource.height, dataUrl: await encode(data, resource.width, resource.height) };
    const entry = {
      resource: output,
      facts: {
        ms, kb: pngKb(output.dataUrl),
        linePx: analysis.linePx,
        growthPx: lineGrowthPx(TREATMENTS[id], analysis, mmPerPx),
        areas: whiteAreas(printedDarkness(data, resource.width, crop), crop.width, analysis.lineDarkness),
      },
    };
    treated.set(key, entry);
    await new Promise((resolve) => { setTimeout(resolve); });
    return entry;
  }

  /** The same sheet with one candidate's artwork, and what each placement shows. */
  return async function treatSheet(raster, paper, id) {
    if (!raster.artwork) return { raster, placements: [] };
    const layer = raster.artwork;
    const mmPerPagePx = Math.min(paper.widthMm, (raster.width / raster.height) * paper.heightMm) / layer.pageWidthPx;
    const resources = {};
    const placements = [];
    const facts = [];
    for (const placement of layer.placements) {
      const source = layer.resources[placement.key];
      const view = visibleSource(placement, source, mmPerPagePx);
      const entry = await treatResource(source, view, id);
      resources[entry.resource.key] = entry.resource;
      placements.push({ ...placement, key: entry.resource.key });
      facts.push({
        ...entry.facts, key: entry.resource.key, crop: view.crop, source: { width: source.width, height: source.height },
        wMm: (view.page.right - view.page.left) * mmPerPagePx, hMm: (view.page.bottom - view.page.top) * mmPerPagePx,
        pageMm: { x: paper.marginMm + view.page.left * mmPerPagePx, y: paper.marginMm + view.page.top * mmPerPagePx },
      });
    }
    return { raster: { ...raster, artwork: { ...layer, placements, resources } }, placements: facts };
  };
}