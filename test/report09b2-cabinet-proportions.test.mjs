// REPORT-09B.2: a product is drawn at its own size in every room, and proof-only
// artwork treatments never reach a report. These render the real drawings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

// The drawings need no backend: its client is the one module replaced.
const offline = { name: 'offline', setup(b) {
  b.onLoad({ filter: /src\/api\/base44Client\.js$/ }, () => ({ contents: 'export const base44 = {};' }));
} };
const code = (await build({
  plugins: [offline],
  stdin: {
    contents: `
      import React from 'react';
      import { renderToStaticMarkup } from 'react-dom/server';
      import FrontElevation from '@/components/room/FrontElevation';
      import SideElevation from '@/components/room/SideElevation';
      import ReportSpeakerMarker from '@/components/report/drawings/ReportSpeakerMarker';
      import { AppStateContext } from '@/components/AppStateProvider';
      import { getSpeakerModelMeta } from '@/components/models/speakers/registry';
      import { artworkProofDesign } from '@/components/dev/elevationProof/artworkProofDesigns';
      export * from '@/components/dev/elevationProof/artworkTreatments';
      export { computeSpeakerAnnotation, speakerBBox } from '@/components/room/frontElevationAnnotationLayout';
      export { visibleSource } from '@/components/dev/elevationProof/treatedArtwork';
      export { getSpeakerModelMeta, artworkProofDesign };
      const common = (d) => ({ dimensions: d.dimensions, screen: d.screen, placedSpeakers: d.speakers, frontSubs: d.frontSubs, frontSubsCfg: {}, roomElements: [] });
      const state = (d) => ({ dolbyLayout: '9.1.6', overheadGlobalModel: 'architect-mikro', speakerSystem: { placedSpeakers: d.speakers }, subwoofers: [], roomElements: [], getSpeakerVisibility: () => true });
      const draw = (d, node) => renderToStaticMarkup(<AppStateContext.Provider value={state(d)}>{node}</AppStateContext.Provider>);
      export const front = (d, extra) => draw(d, <FrontElevation {...common(d)} {...extra} />);
      export const side = (d, wall = 'left') => draw(d, <SideElevation wall={wall} {...common(d)} rearSubs={d.rearSubs} rearSubsCfg={{}} seatingPositions={[]} mlpPoint={d.seat} />);
      export const marker = (props) => renderToStaticMarkup(<svg><ReportSpeakerMarker {...props} /></svg>);
    `,
    resolveDir: process.cwd(), loader: 'jsx',
  },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'silent',
  alias: { '@': resolve('src') }, external: ['react', 'react-dom', 'react-dom/server', 'jspdf', 'html2canvas', 'pdfjs-dist'],
  loader: { '.css': 'empty', '.png': 'dataurl' },
  define: { 'import.meta.env': '{}', 'import.meta.url': '""', 'import.meta.hot': 'undefined', __SOUND_PROOF_BUILD_ID__: 'null', __SOUND_PROOF_SOURCE_REVISION__: 'null' },
})).outputFiles[0].text;
const mod = { exports: {} };
new Function('module', 'exports', 'require', code)(mod, mod.exports, createRequire(import.meta.url));
const { front, side, marker, getSpeakerModelMeta, artworkProofDesign, TREATMENTS, TREATMENT_IDS, analyseArtwork,
  treatArtwork, lineGrowthPx, printedDarkness, whiteAreas, visibleSource, computeSpeakerAnnotation, speakerBBox } = mod.exports;

// Server rendering reports effects it does not run; nothing here depends on them.
const report = console.error;
console.error = (...args) => { if (!String(args[0]).includes('useLayoutEffect does nothing')) report(...args); };

const DRAW_W = 532;
const WIDTHS = [3.9, 5, 7, 10.1, 12];
const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
const tags = (markup, pattern) => [...markup.matchAll(pattern)].map(([tag]) => attributes(tag));
const backings = (markup) => tags(markup, /<rect[^>]*data-product-backing="true"[^>]*>/g).map((a) => [Number(a.width), Number(a.height)]);
const artwork = (markup) => tags(markup, /<svg[^>]*data-elevation-art=[^>]*>/g).map((a) => [Number(a.width), Number(a.height)]);
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.06, `${message}: ${actual} is not ${expected}`);

/** Units per metre across and up, from the drawing's own rounded height. */
const scaleOf = ({ dimensions: { width, height } }) => [DRAW_W / width, Math.round(DRAW_W * height / width) / height];

test('one Q4-3 keeps its 4:3 face and true size in all five rooms', (t) => {
  for (const width of WIDTHS) {
    const design = artworkProofDesign('q4-3', width);
    const [across, up] = scaleOf(design);
    const { widthM, heightM } = getSpeakerModelMeta('q4-3');
    const drawn = backings(front(design));
    assert.equal(drawn.length, 3);
    for (const [w, h] of drawn) {
      near(w, widthM * across, `${width} m width`);
      near(h, heightM * up, `${width} m height`);
      assert.ok(Math.abs(w / h - 4 / 3) < 0.01, `${width} m aspect ${w / h}`);
    }
    t.diagnostic(`${width} m: ${drawn[0].map((v) => v.toFixed(2)).join(' x ')} units, aspect ${(drawn[0][0] / drawn[0][1]).toFixed(3)}`);
  }
});

test('every other product keeps its own size in the largest room, artwork included', (t) => {
  for (const product of ['evolve-1-1', 'evolve-2-1', 'evolve-3-1', 'evolve-4-2', 'evolve-6-3', 'evolve-8-4', 'q6-3', 'q4-5', 'q8-5']) {
    const design = artworkProofDesign(product, 12);
    const [across, up] = scaleOf(design);
    const meta = getSpeakerModelMeta(product);
    const markup = front(design);
    const [[w, h]] = backings(markup);
    near(w, meta.widthM * across, `${product} width`);
    near(h, meta.heightM * up, `${product} height`);
    for (const [aw, ah] of artwork(markup)) { near(aw, w, `${product} artwork width`); near(ah, h, `${product} artwork height`); }
    t.diagnostic(`${product} at 12 m: ${w.toFixed(2)} x ${h.toFixed(2)} units`);
  }
});

test('rotated centres draw the same face turned a quarter turn, at its own size', () => {
  const design = artworkProofDesign('rotated-c1', 12);
  const [across, up] = scaleOf(design);
  const markup = front(design);
  assert.equal([...markup.matchAll(/rotate\(90 /g)].length, 2);
  const turned = backings(markup).filter(([w, h]) => w / h > 2);
  assert.equal(turned.length, 2);
  // Before the turn, the face's long edge is the drawing's vertical one.
  for (const [w, h] of turned) { near(w, 0.4 * up, 'long edge'); near(h, 0.12 * across, 'short edge'); }
});

test('front subwoofers are drawn at their own size', () => {
  const design = artworkProofDesign('q4-3', 12);
  const [across, up] = scaleOf(design);
  const { widthM, heightM } = getSpeakerModelMeta('sub3-12');
  const drawn = tags(front(design), /<rect[^>]*fill="#fff"[^>]*stroke-width="1.2"[^>]*>/g);
  assert.equal(drawn.length, 1);
  near(Number(drawn[0].width), widthM * across, 'sub width');
  near(Number(drawn[0].height), heightM * up, 'sub height');
});

test('side elevations keep true height and projected depth, with nothing enlarged', () => {
  const design = artworkProofDesign('evolve-1-1', 12);
  // A long room, where every cabinet depth is well under the old minimum.
  design.dimensions = { width: 12, length: 24, height: 3.2 };
  const up = Math.round(DRAW_W * 3.2 / 24) / 3.2;
  const { heightM, depthM } = getSpeakerModelMeta('evolve-1-1');
  const cabinets = tags(side(design), /<rect[^>]*stroke="#4A4540"[^>]*>/g).map((a) => [Number(a.width), Number(a.height)]);
  const speakers = cabinets.filter(([, h]) => Math.abs(h - heightM * up) < 0.06);
  assert.ok(speakers.length >= 3, `expected speakers at true height, got ${JSON.stringify(cabinets)}`);
  assert.ok(speakers.some(([w]) => Math.abs(w - depthM * DRAW_W / 24) < 0.06), 'a cabinet seen edge-on is its own depth');
  assert.ok(speakers.some(([w]) => w < 3), 'a shallow cabinet is not padded to a minimum');
});

test('ceiling products and report markers have no minimum body', () => {
  const design = artworkProofDesign('q4-3', 12);
  design.dimensions = { width: 12, length: 24, height: 3.2 };
  design.speakers = [...design.speakers, { id: 'tfl', role: 'TFL', model: 'architect-mikro', position: { x: 4, y: 8, z: 3.2 } }];
  const { widthM, depthM } = getSpeakerModelMeta('architect-mikro');
  const across = Math.max(widthM, depthM) * DRAW_W / 24;
  const bodies = tags(side(design), /<rect[^>]*stroke="#000000"[^>]*>/g);
  assert.ok(bodies.length, 'the ceiling product is drawn');
  near(Number(bodies[0].width), across, 'ceiling width');

  const box = tags(marker({ speaker: { role: 'SL', model: 'evolve-1-1' }, x: 50, y: 50, scale: 10, view: 'front' }), /<rect[^>]*>/g)[0];
  near(Number(box.width), 1.5, 'marker width');
  near(Number(box.height), 1.5, 'marker height');
});

test('a small cabinet keeps a 24-unit transparent target that no document carries', () => {
  const design = artworkProofDesign('q4-3', 12);
  const live = front(design, { onLcrSpeakerMoved: () => {} });
  const targets = tags(live, /<rect[^>]*fill="transparent"[^>]*>/g).filter((a) => a.width === '24');
  assert.equal(targets.length, 3);
  targets.forEach((a) => { assert.equal(a.height, '24'); assert.equal(a.stroke, 'none'); });
  assert.deepEqual(backings(live), backings(front(design)), 'the target does not change the cabinet');
  assert.equal(tags(front(design), /<rect[^>]*fill="transparent"[^>]*>/g).filter((a) => a.width === '24').length, 0);
});

test('labels clear the true cabinet by a clearance of their own', () => {
  const at = (sw, sh) => computeSpeakerAnnotation({
    speaker: { cx: 300, cy: 150, sw, sh, role: 'FC', label: 'FC' },
    screen: { left: 200, top: 100, right: 400, bottom: 200 },
    roomBounds: { left: 72, top: 92, right: 604, bottom: 234 }, otherSpeakers: [], heightLabel: '', sizeLabel: '',
  }).label.y;
  const small = 150 - 9.3 / 2 - at(12.4, 9.3);
  const large = 150 - 28.6 / 2 - at(38.2, 28.6);
  assert.ok(small >= 3 && Math.abs(small - large) < 0.01, `clearance ${small} and ${large}`);
  const box = speakerBBox(300, 150, 12.4, 9.3);
  near(box.bottom - box.top, 9.3, 'obstruction height');
});

test('no elevation cabinet reads its size through a minimum', () => {
  for (const file of ['room/FrontElevation', 'room/SideElevation', 'room/sideview/SideViewSubwoofers', 'room/dualCentre/SideViewCentreCabinets', 'report/drawings/ReportSpeakerMarker']) {
    const source = readFileSync(`src/components/${file}.jsx`, 'utf8');
    const clamps = source.split('\n').filter((line) => /(sw|sh|svgW|svgH|svgHalfW|svgBodyH|boxW|boxH|\bw|\bh|\bd)\s*=\s*Math\.max\(/i.test(line));
    assert.deepEqual(clamps, [], file);
  }
});

/* ── Proof-only artwork treatments ─────────────────────────────────────────── */
const SIZE = 120;
/** A cabinet outline, two drivers' worth of enclosed white and one very fine gap. */
function drawing() {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  const line = (x, y, w, h) => { for (let j = y; j < y + h; j += 1) for (let i = x; i < x + w; i += 1) data[(j * SIZE + i) * 4 + 3] = 230; };
  line(10, 10, 100, 2); line(10, 108, 100, 2); line(10, 10, 2, 100); line(108, 10, 2, 100);
  line(59, 10, 2, 100); line(80, 10, 1, 100); line(84, 10, 1, 100);
  return data;
}
const crop = { x: 10, y: 10, width: 100, height: 100 };

test('the original is returned byte for byte and is never changed by a candidate', () => {
  const source = drawing();
  const before = Uint8ClampedArray.from(source);
  const analysis = analyseArtwork(source, SIZE, crop);
  assert.deepEqual(treatArtwork(source, SIZE, analysis, TREATMENTS.A, 0.004), before);
  for (const id of TREATMENT_IDS) treatArtwork(source, SIZE, analysis, TREATMENTS[id], 0.004);
  assert.deepEqual(source, before);
});

test('candidates add ink only inside the crop, never remove it and never close a detail', () => {
  const source = drawing();
  const analysis = analyseArtwork(source, SIZE, crop);
  const areas = whiteAreas(printedDarkness(source, SIZE, crop), crop.width, analysis.lineDarkness);
  let last = 0;
  for (const id of ['A', 'C1', 'C2', 'C3']) {
    const result = treatArtwork(source, SIZE, analysis, TREATMENTS[id], 0.004);
    let ink = 0;
    for (let i = 3; i < result.length; i += 4) {
      const x = ((i - 3) / 4) % SIZE;
      const y = Math.floor((i - 3) / 4 / SIZE);
      assert.ok(result[i] >= source[i]);
      if (x < 10 || y < 10 || x >= 110 || y >= 110) assert.equal(result[i], source[i]);
      ink += result[i];
    }
    assert.ok(ink > last, `${id} is stronger than the one before`);
    last = ink;
    assert.equal(whiteAreas(printedDarkness(result, SIZE, crop), crop.width, analysis.lineDarkness), areas, `${id} keeps every white area`);
  }
});

test('strengthening follows the printed size and stops at larger reproductions', () => {
  const analysis = analyseArtwork(drawing(), SIZE, crop);
  assert.ok(lineGrowthPx(TREATMENTS.C1, analysis, 0.004) > lineGrowthPx(TREATMENTS.C1, analysis, 0.01));
  assert.equal(lineGrowthPx(TREATMENTS.C1, analysis, 0.2), 0);
});

test('the visible source and its printed scale are read from the placement', () => {
  // A 200 x 100 image turned a quarter turn, clipped to its middle half.
  const view = visibleSource({
    quad: [[100, 0], [100, 200], [0, 200], [0, 0]],
    clips: [[[0, 50], [100, 50], [100, 150], [0, 150]]],
  }, { width: 200, height: 100 }, 0.25);
  assert.deepEqual(view.crop, { x: 50, y: 0, width: 100, height: 100 });
  assert.equal(view.mmPerPx, 0.25);
});

test('no report, drawing or export can reach a proof treatment', () => {
  const files = (dir) => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
  const users = files('src').filter((path) => /\.(js|jsx)$/.test(path) && !path.includes('dev/elevationProof'))
    .filter((path) => /elevationProof\/|onPagesPrepared:/.test(readFileSync(path, 'utf8')));
  assert.deepEqual(users, ['src/pages/AdminElevationProof.jsx']);
  assert.match(readFileSync('src/App.jsx', 'utf8'), /path="\/admin\/elevation-proof" element=\{<AccessGate masterAdmin>/);
});