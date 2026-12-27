// SEAT-08D. Fresh engine responses, seating maps and R5/R6 graphs. Offline.
// node --import ./test/_alias-register.mjs experiments/seat-03/guideEvidence.mjs <outDir>
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { fixture, placement } from './compare.mjs';
import { prepareGuide, guideGrid } from '@/components/room/bass/seatingGuide/guideField';
import { driveReference, assessCurve, guideDepth } from '@/components/room/bass/seatingGuide/guideAssessment';
import { paintGuide } from '@/components/room/bass/seatingGuide/guidePaint';
import { applyBassSmoothing } from '@/components/room/bass/bassGraphSmoothing';
import { computeNormalizedRoomTransfer } from '@/components/room/bass/normalizedRoomTransferEngine';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

const out = process.argv[2];
const BANDS = { standard: [20, 120], focus: [30, 60] };
const deepest = (curve, ref, [lo, hi]) => curve
  .filter(p => p.frequency >= lo && p.frequency <= hi)
  .reduce((best, p) => ref - p.spl > best.d ? { d: ref - p.spl, hz: p.frequency } : best, { d: 0, hz: null });
const seatName = i => `${i < 4 ? 'F' : 'R'}${i % 4 + 1}`;
const results = [];

const text = (x, y, s, size = 12, anchor = 'start', fill = '#111', bold = false) =>
  `<text x="${x}" y="${y}" font-family="sans-serif" font-size="${size}" text-anchor="${anchor}" fill="${fill}"${bold ? ' font-weight="bold"' : ''}>${s}</text>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>`;

function png(width, height, rgba) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), head = Buffer.alloc(4), tail = Buffer.alloc(4);
    head.writeUInt32BE(data.length); tail.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const rows = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) Buffer.from(rgba.buffer, y * width * 4, width * 4).copy(rows, y * (width * 4 + 1) + 1);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

// The product's own painter produces the map pixels.
function mapImage(field, w, h) {
  let pixels;
  paintGuide(field, {
    createImageData: () => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: image => { pixels = image.data; },
  }, w, h);
  return `data:image/png;base64,${png(w, h, pixels).toString('base64')}`;
}

function drawMap(ox, oy, size, c, field, depths, band, title) {
  const scale = Math.min(size / c.room.widthM, size / c.room.lengthM);
  const w = Math.round(c.room.widthM * scale), h = Math.round(c.room.lengthM * scale);
  let s = `<image x="${ox}" y="${oy}" width="${w}" height="${h}" href="${mapImage(field, Math.round(w / 2), Math.round(h / 2))}"/>`;
  s += `<rect x="${ox}" y="${oy}" width="${w}" height="${h}" fill="none" stroke="#213428" stroke-width="2"/>`;
  s += text(ox, oy - 8, title, 15, 'start', '#111', true);
  for (const sub of c.sources) s += `<rect x="${ox + sub.x * scale - 8}" y="${oy + sub.y * scale - 8}" width="16" height="16" fill="#111"/>`;
  c.seats.slice(1).forEach((seat, i) => {
    const d = depths[i][band], x = ox + seat.x * scale, y = oy + seat.y * scale;
    s += `<circle cx="${x}" cy="${y}" r="17" fill="${d >= 6 ? '#7f1d1d' : '#fff'}" stroke="${i < 4 ? '#4b5563' : '#9ca3af'}" stroke-width="${i < 4 ? 3.5 : 1.5}"/>`;
    s += text(x, y + 4, seatName(i), 12, 'middle', d >= 6 ? '#fff' : '#111', true);
    s += text(x, y + 31, `${d} dB`, 12, 'middle');
  });
  return s;
}

function drawGraph(ox, oy, w, h, raw, ref, title) {
  const X = f => ox + Math.log(f / 20) / Math.log(6) * w;
  const Y = db => oy + (12 - db) / 42 * h; // +12 to -30 dB relative to reference
  let s = `<rect x="${X(30)}" y="${oy}" width="${X(60) - X(30)}" height="${h}" fill="#eef3fd"/>`;
  for (const f of [20, 30, 40, 50, 60, 80, 100, 120]) {
    s += `<line x1="${X(f)}" y1="${oy}" x2="${X(f)}" y2="${oy + h}" stroke="#ddd"/>` + text(X(f), oy + h + 13, f, 11, 'middle', '#555');
  }
  for (const db of [12, 6, 0, -4, -6, -10, -20, -30]) {
    const stroke = db === 0 ? '#111' : db === -4 || db === -6 ? '#f87171' : '#ddd';
    s += `<line x1="${ox}" y1="${Y(db)}" x2="${ox + w}" y2="${Y(db)}" stroke="${stroke}"/>` + text(ox - 4, Y(db) + 4, db, 11, 'end', '#555');
  }
  const line = (curve, colour, width) => `<polyline fill="none" stroke="${colour}" stroke-width="${width}" points="${curve
    .filter(p => p.frequency >= 20 && p.frequency <= 120)
    .map(p => `${X(p.frequency).toFixed(1)},${Math.max(oy, Math.min(oy + h, Y(p.spl - ref))).toFixed(1)}`).join(' ')}"/>`;
  s += line(raw, '#bbb', 1) + line(applyBassSmoothing(raw, 'sixth'), '#2563eb', 1.2) + line(applyBassSmoothing(raw, 'third'), '#111', 2.5);
  return s + text(ox, oy - 6, title, 13, 'start', '#111', true);
}

for (const n of [1, 2, 3, 4, 5, 6]) {
  const cases = [];
  for (const count of [1, 2, 4]) {
    const c = await placement(fixture(n, 'eight'), count);
    const setup = { roomDims: c.room, subsForSimulation: c.sources, physicsOptions, z: 1.2 };
    const evaluate = prepareGuide(setup);
    let map;
    for (const field of guideGrid(setup, evaluate)) if (field) map = field;
    const seats = c.seats.slice(1);
    const transfer = computeNormalizedRoomTransfer({ ...setup, seatingPositions: seats, pointsPerOctave: 96, listenerSelection: { mode: 'all' } });
    const ref = driveReference(c.sources, transfer.normalizationReference.sourceCurveDb);
    const curves = transfer.seatCurves.map(s => s.responseData);
    const depths = curves.map(curve => assessCurve(curve, ref));
    const sixth = curves.map(curve => {
      const s = applyBassSmoothing(curve, 'sixth');
      return { standard: guideDepth(deepest(s, ref, BANDS.standard).d), focus: guideDepth(deepest(s, ref, BANDS.focus).d) };
    });
    const hz = curves.map(curve => {
      const s = applyBassSmoothing(curve, 'third');
      return Object.fromEntries(Object.entries(BANDS).map(([k, b]) => [k, Math.round(deepest(s, ref, b).hz)]));
    });
    const mapShare = Object.fromEntries(Object.keys(BANDS).map(k => {
      const v = Array.from(map[k].values);
      return [k, [v.filter(x => x < 4).length, v.filter(x => x >= 4 && x < 6).length, v.filter(x => x >= 6).length, v.length]];
    }));
    results.push({ room: n, count, tuned: c.electronic, tuning: c.sources.map(s => s.tuning), third: depths, sixth, hz, mapShare });
    cases.push({ c, map, depths, curves, ref });
    const list = (rows, k) => rows.map(d => d[k]).join(',');
    console.log(`R${n}x${count} t=${+c.electronic} wide=${list(depths, 'standard')} @${list(hz, 'standard')} | w6=${list(sixth, 'standard')} | low=${list(depths, 'focus')} | l6=${list(sixth, 'focus')} | map=${JSON.stringify(mapShare)}`);
  }

  for (const band of ['standard', 'focus']) {
    const body = text(20, 24, `R${n}  ${BANDS[band].join('–')} Hz  (black squares: subs, front of room at top)`, 18, 'start', '#111', true)
      + cases.map(({ c, map, depths }, i) => drawMap(20 + i * 400, 62, 475, c, map[band], depths, band, `${c.quantity} sub${c.quantity > 1 ? 's' : ''}`)).join('');
    writeFileSync(`${out}/r${n}-map-${band}.svg`, svg(1200, 560, body));
  }

  if (n >= 5) {
    // Best, middle and worst seat by unrounded 20–120 Hz 1/3-octave depth.
    let body = text(20, 20, `R${n}. dB relative to reference. Black: 1/3 octave. Blue: 1/6 octave. Grey: unsmoothed. Red lines: -4 and -6 dB.`, 14);
    cases.forEach(({ c, curves, ref, depths }, row) => {
      const order = curves.map((curve, i) => [i, deepest(applyBassSmoothing(curve, 'third'), ref, BANDS.standard).d]).sort((a, b) => a[1] - b[1]);
      [order[0], order[4], order[7]].forEach(([i], col) => {
        body += drawGraph(45 + col * 490, 55 + row * 250, 445, 200, curves[i], ref,
          `${c.quantity} sub · ${['best', 'middle', 'worst'][col]} seat ${seatName(i)} · ${depths[i].standard} dB (30–60: ${depths[i].focus} dB)`);
      });
    });
    writeFileSync(`${out}/r${n}-graphs.svg`, svg(1500, 800, body));
  }
}
writeFileSync(`${out}/results.json`, JSON.stringify(results));