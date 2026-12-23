// REPORT-09B: original artwork stays an independent, full-resolution PDF image.
// These run the real plan, filter, assembly and PDF library. Browser rendering is
// verified separately on /admin/elevation-proof (preview only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { sanitizeExportDiagnostics } from '../base44/shared/systemHealth/exportDiagnostics.js';
import { describeExportTiming } from '../src/components/admin/system-health/exportTimingBrief.js';
import { ELEVATION_ART_AUTHORITY } from '../src/components/report/elevation/elevationArtAuthority.js';

const { jsPDF } = createRequire(import.meta.url)('jspdf');
const code = buildSync({
  stdin: {
    contents: ['elevationArtworkPlan', 'artworkFilterPixels', 'elevationArtworkPublication', 'appendReportPage', 'assembleReportPages', 'elevationDrawingAssets', 'exportDiagnostics']
      .map((name) => `export * from './src/components/library/${name}.js';`).join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, platform: 'node', format: 'cjs', alias: { '@': resolve('src') }, external: ['jspdf'],
}).outputFiles[0].text;
const mod = { exports: {} };
new Function('module', 'exports', 'require', code)(mod, mod.exports, createRequire(import.meta.url));
const { planElevationArtwork, readArtworkFilter, applyArtworkFilter, fittedImageRect, pageArtwork, restoreCompleteDrawings,
  summariseArtwork, appendReportPage, assembleReportPages, prepareElevationDrawings, beginExportDiagnostics } = mod.exports;

/* ── A minimal SVG document with real affine transforms ───────────────────── */
const mul = (m, n) => ({ a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b, c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d, e: m.a * n.e + m.c * n.f + m.e, f: m.b * n.e + m.d * n.f + m.f });
const identity = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
class Node {
  constructor(localName, attrs = {}, children = []) {
    this.localName = localName; this.attrs = attrs; this.children = children; this.parentNode = null;
    children.forEach((child) => { child.parentNode = this; });
  }
  getAttribute(name) { return this.attrs[name] === undefined ? null : String(this.attrs[name]); }
  hasAttribute(name) { return this.attrs[name] !== undefined; }
  contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
  closest(name) { for (let n = this; n; n = n.parentNode) if (n.localName === name) return n; return null; }
  querySelectorAll(name) { return this.children.flatMap((c) => [...(name === '*' || c.localName === name ? [c] : []), ...c.querySelectorAll(name)]); }
  getScreenCTM() {
    let m = this.parentNode ? this.parentNode.getScreenCTM() : identity;
    if (this.attrs.matrix) m = mul(m, this.attrs.matrix);
    if (this.localName === 'svg') {
      const { x = 0, y = 0, width, height, viewBox } = this.attrs;
      const [vx, vy, vw, vh] = viewBox;
      const s = Math.min(width / vw, height / vh);
      m = mul(m, { a: s, b: 0, c: 0, d: s, e: x + (width - vw * s) / 2 - vx * s, f: y + (height - vh * s) / 2 - vy * s });
    }
    return m;
  }
  getBoundingClientRect() {
    const m = this.localName === 'svg' ? (this.parentNode?.getScreenCTM() || identity) : this.getScreenCTM();
    if (this.localName === 'g') {
      const boxes = this.children.filter((c) => c.localName !== 'defs').map((c) => c.getBoundingClientRect());
      return { left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)), right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)) };
    }
    const { x = 0, y = 0, width = 0, height = 0 } = this.attrs;
    const pts = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]].map(([px, py]) => [m.a * px + m.c * py + m.e, m.b * px + m.d * py + m.f]);
    return { left: Math.min(...pts.map((p) => p[0])), right: Math.max(...pts.map((p) => p[0])), top: Math.min(...pts.map((p) => p[1])), bottom: Math.max(...pts.map((p) => p[1])) };
  }
}
const h = (name, attrs, ...children) => new Node(name, attrs, children);
const readStyle = (node) => ({ getPropertyValue: (key) => node.attrs?.[key] ?? '' });
const q43 = ELEVATION_ART_AUTHORITY.q43;
const HREF = 'data:image/png;base64,QQ==';
const KNOCKOUT = '1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 -0.333 -0.333 -0.333 1 0';
const knockout = (id) => h('defs', {}, h('filter', { id, 'color-interpolation-filters': 'sRGB' }, h('feColorMatrix', { type: 'matrix', values: KNOCKOUT })));
let serial = 0;
/** One cabinet as the approved renderer draws it: page knock-out, nested crop, native-size image. */
function cabinet(x, y, width = 40, height = 28.845, { matrix, href = HREF, image = {} } = {}) {
  serial += 1;
  const art = h('image', { x: 0, y: 0, width: q43.native.width, height: q43.native.height, href, preserveAspectRatio: 'xMidYMid meet', ...image });
  const node = h('g', matrix ? { matrix } : {}, knockout(`f${serial}`),
    h('g', { filter: `url(#f${serial})` }, h('svg', { x, y, width, height, viewBox: [q43.box.x, q43.box.y, q43.box.width, q43.box.height], 'data-elevation-art': 'q43' }, art)));
  return { node, art };
}
const drawing = (...children) => h('svg', { width: 640, height: 400, viewBox: [0, 0, 640, 400] }, ...children);
const loader = (size = q43.native) => async (href, filters) => ({ key: `k${href.length}-${filters.length}`, dataUrl: href, ...size });
const near = (a, b, tolerance = 1e-3) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);

test('source crop and placement follow the drawing: the cropped cabinet fills exactly its drawn box', async () => {
  const { node } = cabinet(100, 80, 40, 40 * q43.box.height / q43.box.width);
  const plan = await planElevationArtwork(drawing(node), readStyle, loader());
  assert.equal(plan.placements.length, 1);
  const [placement] = plan.placements;
  const scale = 40 / q43.box.width;
  near(placement.quad[0][0], 100 - q43.box.x * scale);
  near(placement.quad[0][1], 80 - q43.box.y * scale);
  near(placement.quad[1][0] - placement.quad[0][0], q43.native.width * scale);
  assert.deepEqual(placement.clips[0].map((p) => p.map((v) => Math.round(v * 1000) / 1000)).slice(0, 2), [[100, 80], [140, 80]]);
});

test('the report\'s print rules keep the approved crop on all three elevation sheets', async () => {
  const styles = readFileSync('src/components/report/ReportPrintStyles.jsx', 'utf8');
  for (const side of ['front', 'left', 'right']) {
    assert.match(styles, new RegExp(`#pdf-elevation-${side} svg svg:not\\(\\[style\\*="overflow"\\]\\)[^}]*overflow: hidden !important`));
  }
  // Artwork that is genuinely unclipped is published unclipped, never guessed.
  const { node, art } = cabinet(100, 80);
  art.parentNode.attrs.overflow = 'visible';
  assert.equal((await planElevationArtwork(drawing(node), readStyle, loader())).placements[0].clips.length, 0);
});

test('a rotated cabinet keeps its own rotation, and a mirrored one its mirroring', async () => {
  const quarter = { a: 0, b: 1, c: -1, d: 0, e: 300, f: 0 };
  const turned = (await planElevationArtwork(drawing(cabinet(100, 80, 40, 28.845, { matrix: quarter }).node), readStyle, loader())).placements[0].quad;
  near(turned[1][0], turned[0][0]);
  assert.ok(turned[1][1] > turned[0][1]);
  const mirror = { a: -1, b: 0, c: 0, d: 1, e: 400, f: 0 };
  const flipped = (await planElevationArtwork(drawing(cabinet(100, 80, 40, 28.845, { matrix: mirror }).node), readStyle, loader())).placements[0].quad;
  assert.ok(flipped[1][0] < flipped[0][0]);
});

test('elements drawn over an artwork become foreground; everything else stays in the base', async () => {
  const room = h('rect', { x: 0, y: 0, width: 640, height: 400 });
  const label = h('text', { x: 300, y: 10, width: 30, height: 10 });
  const surface = h('rect', { x: 90, y: 60, width: 200, height: 120 });
  const frame = h('path', { x: 85, y: 55, width: 210, height: 130 });
  const { node, art } = cabinet(100, 80);
  const plan = await planElevationArtwork(drawing(room, node, label, surface, frame), readStyle, loader());
  assert.deepEqual(plan.foreground, [surface, frame]);
  assert.deepEqual(plan.background, [room, label]);
  assert.deepEqual(plan.removed, [art]);
});

test('unsupported placements stay in the drawing with a fixed reason', async () => {
  const reason = async (build, load = loader()) => {
    const plan = await planElevationArtwork(build, readStyle, load);
    assert.equal(plan.placements.length, 0);
    assert.equal(plan.removed.length, 0);
    return plan.refusals[0];
  };
  assert.equal(await reason(drawing(cabinet(1, 1, 40, 30, { href: 'https://x/y.png' }).node)), 'source_unavailable');
  assert.equal(await reason(drawing(cabinet(1, 1, 40, 30, { image: { width: undefined } }).node)), 'missing_dimensions');
  assert.equal(await reason(drawing(cabinet(1, 1).node), async () => { throw new Error('bad'); }), 'decode_failed');
  assert.equal(await reason(drawing(h('g', { opacity: 0.5 }, cabinet(1, 1).node))), 'group_opacity');
  assert.equal(await reason(drawing(h('g', { 'clip-path': 'url(#none)' }, cabinet(1, 1).node))), 'unsupported_clip');
  const blurred = drawing(h('defs', {}, h('filter', { id: 'b', 'color-interpolation-filters': 'sRGB' }, h('feGaussianBlur', {}))), h('g', { filter: 'url(#b)' }, cabinet(1, 1).node));
  assert.equal(await reason(blurred), 'unsupported_filter');
  const outside = cabinet(1, 1);
  outside.art.getBoundingClientRect = () => ({ left: 500, top: 0, right: 520, bottom: 10 });
  assert.equal(await reason(drawing(outside.node)), 'transform_mismatch');
});

test('an artwork that something in between must cover is kept flattened, the others still publish', async () => {
  const cover = h('rect', { x: 100, y: 80, width: 60, height: 40 });
  const first = cabinet(100, 80);
  const second = cabinet(120, 90);
  const third = cabinet(400, 80);
  const plan = await planElevationArtwork(drawing(first.node, cover, second.node, third.node), readStyle, loader());
  assert.deepEqual(plan.refusals, ['stacking_order']);
  assert.deepEqual(plan.removed, [first.art, third.art]);
});

test('the drawing\'s own filter is applied exactly, and white page becomes transparent', () => {
  const operations = readArtworkFilter(knockout('x').children[0]);
  const data = applyArtworkFilter(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 128, 128, 128, 255]), operations);
  assert.ok(data[3] <= 1);
  assert.equal(data[7], 255);
  assert.ok(Math.abs(data[11] - 127) <= 1);
  assert.equal(readArtworkFilter(h('filter', { 'color-interpolation-filters': 'linearRGB' })), null);
});

test('aspect rules: meet, slice and none', () => {
  const box = { x: 0, y: 0, width: 100, height: 100 };
  assert.deepEqual(fittedImageRect(box, { width: 200, height: 100 }, 'xMidYMid meet'), { x: 0, y: 25, width: 100, height: 50 });
  assert.deepEqual(fittedImageRect(box, { width: 200, height: 100 }, 'xMidYMid slice'), { x: -50, y: 0, width: 200, height: 100 });
  assert.equal(fittedImageRect(box, { width: 200, height: 100 }, 'none'), box);
});

/* ── The finished PDF ─────────────────────────────────────────────────────── */
function png(width, height, shade) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, body) => { const out = Buffer.alloc(12 + body.length); out.writeUInt32BE(body.length, 0); out.write(type, 4); body.copy(out, 8); out.writeUInt32BE(crc(out.subarray(4, 8 + body.length)), 8 + body.length); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
  const rows = Buffer.alloc((width * 4 + 1) * height, shade);
  for (let y = 0; y < height; y += 1) rows[y * (width * 4 + 1)] = 0;
  return `data:image/png;base64,${Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]).toString('base64')}`;
}
const paper = { widthMm: 186, heightMm: 273, marginMm: 12 };
const square = (x, y, w, hh) => [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh]];
const art = png(1024, 769, 90);
const other = png(751, 1024, 60);
const sheet = (placements, extra = {}) => ({
  dataUrl: png(70, 102, 255), width: 2109, height: 3087, scale: 3,
  artwork: { version: 1, pageWidthPx: 703, placements, count: placements.length, resources: { a: { dataUrl: art, width: 1024, height: 769 }, b: { dataUrl: other, width: 751, height: 1024 } }, overlays: [], ...extra },
});
const place = (key, x, y) => ({ key, quad: square(x, y, 16, 12), clips: [square(x + 1, y + 1, 14, 10)] });
const newPdf = () => new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
const text = (pdf) => Buffer.from(pdf.output('arraybuffer')).toString('latin1');
const count = (value, pattern) => (value.match(pattern) || []).length;

test('the finished PDF retains the original pixels once per model, however often it is placed', () => {
  const pdf = newPdf();
  appendReportPage(pdf, sheet([place('a', 100, 100), place('a', 200, 100), place('b', 300, 100)]), paper, 0);
  appendReportPage(pdf, sheet([place('a', 50, 60)]), paper, 1);
  const out = text(pdf);
  assert.equal(count(out, /\/Width 1024\s+\/Height 769\s+\/ColorSpace \/DeviceRGB/g), 1);
  assert.equal(count(out, /\/Width 751\s+\/Height 1024\s+\/ColorSpace \/DeviceRGB/g), 1);
  assert.equal(count(out, /\/I\d+ Do/g), 2 + 4);
  assert.equal(count(out, /h W n/g), 4);
  assert.equal(count(out, /\/Type \/Page\b/g), 2);
});

test('placement is converted to page points without a second geometry', () => {
  const pdf = newPdf();
  appendReportPage(pdf, sheet([{ key: 'a', quad: square(0, 0, 703, 100), clips: [] }]), paper, 0);
  const matrix = /([\d.]+) 0 -?0 ([\d.]+) ([\d.]+) ([\d.]+) cm\n1\.\s+0\s+0\s+1\./.exec(text(pdf)) || /q\n([\d.-]+) 0 -?0 ([\d.-]+) ([\d.-]+) ([\d.-]+) cm/.exec(text(pdf).split('/I0 Do')[1]);
  near(Number(matrix[1]), 186 * 72 / 25.4, 0.01);
  near(Number(matrix[3]), 12 * 72 / 25.4, 0.01);
});

test('foreground is painted after the artwork', () => {
  const pdf = newPdf();
  appendReportPage(pdf, sheet([place('a', 100, 100)], { overlays: [{ dataUrl: png(30, 30, 10), x: 90, y: 90, width: 60, height: 60 }] }), paper, 0);
  assert.deepEqual(text(pdf).match(/\/I\d+ Do/g), ['/I0 Do', '/I1 Do', '/I2 Do']);
});

test('an incomplete or unembeddable sheet is refused, never issued without its cabinet', async () => {
  const signal = { throwIfAborted() {} };
  const run = (raster) => assembleReportPages(newPdf(), [raster], paper, signal);
  const missing = sheet([place('a', 1, 1)]); missing.artwork.count = 2;
  const lost = sheet([place('zz', 1, 1)]);
  const broken = sheet([place('a', 1, 1)]); broken.artwork.resources.a = { dataUrl: 'data:image/png;base64,AAAA' };
  const unplaced = sheet([place('a', NaN, 1)]);
  for (const raster of [missing, lost, broken, unplaced]) {
    await assert.rejects(run(raster), (error) => error.reportArtwork === true);
  }
  assert.equal((await run({ ...missing, artwork: null })).pageCount, 1);
});

/* ── Preparation, recovery and diagnostics ────────────────────────────────── */
const asset = { artwork: { placements: [place('a', 10, 10)], resources: { a: { width: 1024, height: 769 } }, overlay: { dataUrl: 'o', x: 5, y: 5, width: 9, height: 9 } } };
const at = (left, top) => ({ getBoundingClientRect: () => ({ left, top, width: 703 }) });

test('page artwork is moved with its drawing; a restored sheet carries none', () => {
  const swaps = [];
  const root = {};
  const page = { id: 'pdf-elevation-front', ...at(20, 30) };
  const sheets = new Map([[page.id, [{ asset, root, image: { ...at(50, 70), replaceWith: (node) => swaps.push(node) } }]]]);
  const layer = pageArtwork(sheets, page, { width: 2109, scale: 3 });
  assert.equal(layer.pageWidthPx, 703);
  assert.deepEqual(layer.placements[0].quad[0], [40, 50]);
  assert.equal(layer.overlays[0].x, 35);
  assert.equal(pageArtwork(sheets, { id: 'other', ...at(0, 0) }, { width: 1, scale: 1 }), null);
  assert.equal(restoreCompleteDrawings(sheets, page), 1);
  assert.deepEqual(swaps, [root]);
  assert.equal(pageArtwork(sheets, page, { width: 2109, scale: 3 }), null);
});

test('a flattened prepared drawing is never reused where original artwork is required', async (t) => {
  const set = (name, value) => { const old = globalThis[name]; globalThis[name] = value; t.after(() => { if (old === undefined) delete globalThis[name]; else globalThis[name] = old; }); };
  let encoded = 0;
  set('XMLSerializer', class { serializeToString() { return '<svg/>'; } });
  set('Image', class { set src(_) { this.onload(); } });
  set('document', { createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL() { encoded += 1; return 'data:image/png;base64,AAAA'; } }) });
  const box = () => ({ width: 500, height: 300 });
  const style = { setProperty() {}, removeProperty() {} };
  const run = (assets, publishArtwork) => {
    const doc = { defaultView: { getComputedStyle: () => ({ getPropertyValue: () => '' }) }, createElement: () => ({ style: {}, setAttribute() {}, getBoundingClientRect: box }), createElementNS: () => ({}) };
    const clone = () => ({ style, cloneNode: clone, querySelectorAll: () => [], querySelector: () => null, getAttribute() {}, setAttribute() {} });
    const root = { ownerDocument: doc, outerHTML: '<svg/>', getAttribute() {}, getBoundingClientRect: box, querySelectorAll: () => [], cloneNode: clone, replaceWith() {} };
    const page = { id: 'pdf-elevation-front', getBoundingClientRect: box, querySelectorAll: (q) => (q === 'svg' ? [root] : []) };
    doc.getElementById = (id) => (id === page.id ? page : null);
    return prepareElevationDrawings(doc, { assets, publishArtwork });
  };
  const assets = new Map();
  assert.equal((await run(assets, false)).prepared, 1);
  assert.equal((await run(assets, false)).reused, 1);
  // The shadow root is unavailable here, so the split is refused and the sheet is
  // prepared complete rather than taken from the flattened evidence.
  const hybrid = await run(assets, true);
  assert.equal(hybrid.prepared, 1);
  assert.equal(hybrid.artwork.why.split_failed, 1);
  assert.equal(hybrid.sheets.size, 0);
  assert.equal((await run(assets, true)).reused, 1);
  assert.equal(encoded, 2);
});

test('System Health receives bounded evidence and nothing else', () => {
  const recorder = beginExportDiagnostics({});
  const sheets = new Map([['pdf-elevation-front', [{ asset: { artwork: { ...asset.artwork, placements: [place('a', 1, 1), place('a', 2, 2)] } } }]]]);
  recorder.note('artwork', summariseArtwork(sheets, ['decode_failed'], 3, 12.4));
  recorder.note('artwork', { emb: 40, asm: 90, kb: 948 });
  const data = recorder.finish('completed');
  assert.deepEqual([data.art.pl, data.art.im, data.art.re, data.art.w, data.art.h], [2, 1, 1, 1024, 769]);
  const safe = sanitizeExportDiagnostics({ ...data, art: { ...data.art, href: 'https://secret', why: { ...data.art.why, client_name: 1 } } });
  assert.deepEqual(safe.art.why, { decode_failed: 1 });
  assert.equal(safe.art.href, undefined);
  assert.match(describeExportTiming(safe).join('\n'), /2 placements from 1 images \(1 reused\), largest 1024×769/);
});

test('System Designer drawings and artwork take no part in publication', () => {
  for (const file of ['room/FrontElevation.jsx', 'room/SideElevation.jsx', 'report/elevation/ElevationArtworkIcon.jsx', 'report/ProductArtwork.jsx']) {
    assert.doesNotMatch(readFileSync(`src/components/${file}`, 'utf8'), /elevationArtwork(Plan|Publication)|appendReportArtwork/);
  }
});