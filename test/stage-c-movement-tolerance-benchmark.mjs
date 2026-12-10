// ADI Stage C — practical movement-tolerance benchmark (NON-PRODUCTION, read-only).
//
// Measures, through the PRODUCTION engine path (evaluateStage2Placement ->
// generateCanonicalCandidatePool -> selectCandidateFromPool -> canonical
// authority), how far P14, P18, P19, P20 and Primary/Secondary seating
// consistency move when seats or a subwoofer are displaced by 10, 30, 50 and
// 100 mm from the geometry of the LAST COMPLETED calculation (the anchor).
//
// Each distance is measured against the anchor, never against the previous
// interaction, because that is the comparison the policy is evidence for.
// A second set of runs starts from the most response-sensitive position found
// by a local sweep (the steepest worst-seat P20 gradient), which is where an
// acoustically significant null is most likely to make a small move matter.
//
// No project record is touched. No acoustic maths, threshold or production file
// is modified: this file only calls existing authorities.
//
// Usage: node test/stage-c-movement-tolerance-benchmark.mjs <B|C> <2|4>

import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "vite";

const roomKey = String(process.argv[2] || "B").toUpperCase();
const quantity = Number(process.argv[3] || 2);
const MODEL = "SUB2-12";
const AMP_W = 1000;
const SOURCE_BOTTOM_M = 0.10;
const TARGET = Object.freeze({ p14TargetBasis: "minimum", p14TargetLevel: 2, p14TargetDb: 112, p18TargetBasis: "minimum" });
const DISTANCES_MM = [10, 30, 50, 100];

const ROOMS = {
  B: {
    name: "Room B", roomDims: { widthM: 4.0, lengthM: 6.3, heightM: 2.4 },
    rspPosition: { id: "rsp", x: 2.0, y: 3.5, z: 1.2 },
    seatingPositions: [
      { id: "primary-left", x: 1.0, y: 3.5, z: 1.2, priority: "primary" },
      { id: "primary-centre", x: 2.0, y: 3.5, z: 1.2, priority: "primary" },
      { id: "primary-right", x: 3.0, y: 3.5, z: 1.2, priority: "primary" },
      { id: "secondary-left", x: 1.0, y: 4.8, z: 1.2, priority: "secondary" },
      { id: "secondary-centre", x: 2.0, y: 4.8, z: 1.2, priority: "secondary" },
      { id: "secondary-right", x: 3.0, y: 4.8, z: 1.2, priority: "secondary" },
    ],
    layouts: {
      2: { trusted: [[2.0, 6.1725], [2.0, 0.1275]], tuning: [[7.977, 0], [0, 0]] },
      4: { trusted: [[2.0, 0.1275], [1.3, 6.1725], [2.0, 6.1725], [2.7, 6.1725]], tuning: [[10.807, 0], [0, -1.64], [7.162, -0.902], [0, -1.574]] },
    },
  },
  C: {
    name: "Room C", roomDims: { widthM: 4.8, lengthM: 7.5, heightM: 2.7 },
    rspPosition: { id: "rsp", x: 2.4, y: 4.0, z: 1.2 },
    seatingPositions: [
      { id: "primary-left", x: 1.2, y: 4.0, z: 1.2, priority: "primary" },
      { id: "primary-centre", x: 2.4, y: 4.0, z: 1.2, priority: "primary" },
      { id: "primary-right", x: 3.6, y: 4.0, z: 1.2, priority: "primary" },
      { id: "secondary-left", x: 1.2, y: 5.6, z: 1.2, priority: "secondary" },
      { id: "secondary-centre", x: 2.4, y: 5.6, z: 1.2, priority: "secondary" },
      { id: "secondary-right", x: 3.6, y: 5.6, z: 1.2, priority: "secondary" },
    ],
    layouts: {
      2: { trusted: [[2.4, 7.3725], [2.4, 0.1275]], tuning: [[0, 0], [10.846, 0]] },
      4: { trusted: [[3.26, 0.1275], [2.4, 0.1275], [1.54, 7.3725], [1.54, 0.1275]], tuning: [[0, 0], [10.064, 0], [2.998, 0], [14.514, 0]] },
    },
  },
};
const room = ROOMS[roomKey];
const layout = room.layouts[quantity];
const round = (v, d = 3) => (Number.isFinite(Number(v)) ? Number(Number(v).toFixed(d)) : null);
const now = () => performance.now();
const lvl = (v) => (Number.isFinite(Number(v)) ? Number(v) : Number(String(v ?? "").replace(/\D/g, "")) || 0);

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
try {
  const load = (p) => server.ssrLoadModule(p);
  const [stage2Mod, tuningMod, optMod, poolMod, finalMod, authorityMod, wallMod] = await Promise.all([
    load("/src/components/room/bass/stage2/stage2CanonicalEvaluation.js"),
    load("/src/components/room/bass/stage2/stage2TuningSearch.js"),
    load("/src/components/utils/canonicalBassOptimiser.js"),
    load("/src/components/utils/bassCandidatePoolSelection.js"),
    load("/src/components/room/bass/finalOptimisedBassResponse.js"),
    load("/src/components/utils/canonicalBassAuthorityEvaluation.js"),
    load("/src/components/room/bass/stage2/installableWallCentreAuthority.js"),
  ]);
  const { evaluateStage2Placement } = stage2Mod;
  const { resumWithTuning } = tuningMod;
  const { generateCanonicalCandidatePool } = optMod;
  const { selectCandidateFromPool } = poolMod;
  const { buildFinalOptimisedBassResponse } = finalMod;
  const { evaluateCanonicalBassAuthority } = authorityMod;
  const { COORDINATE_SPACE } = wallMod;
  const baseTuning = layout.tuning.map(([delayMs, gainDb]) => ({ delayMs, gainDb, polarity: 0 }));
  const curve = (r) => (r?.freqsHz || []).map((f, i) => ({ frequency: f, spl: Number(r?.splDb?.[i]) }))
    .filter((p) => Number.isFinite(p.frequency) && Number.isFinite(p.spl));

  // One full production evaluation of a displaced geometry. `seatShift` moves
  // the listed seat ids (and the RSP when `moveRsp`); `subShift` displaces one
  // wall subwoofer along its wall. Everything else is the anchor design.
  function evaluate({ seatShift = null, moveRsp = false, subShift = null }) {
    const t0 = now();
    const seatingPositions = room.seatingPositions.map((seat) => (seatShift && seatShift.ids.includes(seat.id)
      ? { ...seat, x: seat.x + (seatShift.dx || 0), y: seat.y + (seatShift.dy || 0) } : { ...seat }));
    const rspPosition = seatShift && moveRsp
      ? { ...room.rspPosition, x: room.rspPosition.x + (seatShift.dx || 0), y: room.rspPosition.y + (seatShift.dy || 0) }
      : { ...room.rspPosition };
    const finalist = {
      id: "anchor", familyId: "anchor",
      sources: layout.trusted.map(([x, y], i) => ({
        xNorm: (x + (subShift && subShift.index === i ? subShift.dx : 0)) / room.roomDims.widthM,
        yNorm: y < room.roomDims.lengthM / 2 ? 0 : 1, coordinateSpace: COORDINATE_SPACE.WALL_REFERENCE,
      })),
    };
    const raw = evaluateStage2Placement({
      finalist, roomDims: room.roomDims, rspPosition, seatingPositions, selectedSubModel: MODEL,
      amplifierPowerPerSubW: AMP_W, subwooferBottomHeightM: SOURCE_BOTTOM_M,
    });
    if (raw?.physicalRejection) return { rejected: true };
    const responses = resumWithTuning(raw.perSourcePerSeatComplexTransfers, baseTuning, raw.seatIds);
    const pm = new Map(raw.seatPriorityMap || []);
    const perSeatRawCurves = Object.entries(responses).filter(([s]) => s !== "rsp")
      .map(([seatId, r]) => ({ seatId, isPrimary: pm.get(String(seatId)) === "primary", responseData: curve(r) }));
    const sources = raw.sources.map((s, i) => ({ ...s, tuning: baseTuning[i] }));
    const pool = generateCanonicalCandidatePool({
      rawCurve: curve(responses.rsp), activeSubs: sources, usableLfHz: raw.usableLfHz, transitionHz: raw.transitionHz,
      correctionEndHz: 200, perSeatRawCurves, selectedP14TargetDb: TARGET.p14TargetDb, p14TargetBasis: TARGET.p14TargetBasis,
      p14TargetLevel: TARGET.p14TargetLevel, p18TargetBasis: TARGET.p18TargetBasis, perSourceComplexTransfers: [],
      normalizedTransferFingerprint: null, calibrationFingerprint: null,
    });
    const selection = selectCandidateFromPool(pool);
    const canonicalResult = buildFinalOptimisedBassResponse({ optimisationResult: selection, selectedLayout: sources });
    const a = evaluateCanonicalBassAuthority({
      canonicalResult, activeSubs: sources, usableLfHz: raw.usableLfHz, p14TargetBasis: TARGET.p14TargetBasis,
      p18TargetBasis: TARGET.p18TargetBasis, requestedLevel: TARGET.p14TargetLevel,
    });
    const priorityOf = new Map(room.seatingPositions.map((s) => [s.id, s.priority]));
    const seats = (a.perSeatP20Results || []).map((s) => ({ id: s.seatId, db: s.variationDbRaw, level: s.level, primary: priorityOf.get(s.seatId) === "primary" }));
    const worst = (list) => list.reduce((m, s) => (m == null || s.db > m.db ? s : m), null);
    return {
      ms: now() - t0,
      p14Db: a.achievedP14Db, p14Level: a.achievedP14Level, p18Hz: a.achievedP18FrequencyHz, p18Level: a.achievedP18Level,
      p19Db: a.achievedP19VariationDb, p19Level: a.achievedP19Level,
      p20Db: a.achievedP20VariationDb, p20Level: a.achievedP20Level,
      primaryDb: worst(seats.filter((s) => s.primary))?.db ?? null, primaryLevel: worst(seats.filter((s) => s.primary))?.level ?? null,
      secondaryDb: worst(seats.filter((s) => !s.primary))?.db ?? null, secondaryLevel: worst(seats.filter((s) => !s.primary))?.level ?? null,
    };
  }

  const delta = (a, b) => ({
    dP14Db: round(b.p14Db - a.p14Db, 3), dP18Hz: round(b.p18Hz - a.p18Hz, 3),
    dP19Db: round(b.p19Db - a.p19Db, 3), dP20Db: round(b.p20Db - a.p20Db, 3),
    dPrimaryDb: round(b.primaryDb - a.primaryDb, 3), dSecondaryDb: round(b.secondaryDb - a.secondaryDb, 3),
    levelChanged: ["p14Level", "p18Level", "p19Level", "p20Level", "primaryLevel", "secondaryLevel"]
      .filter((k) => lvl(a[k]) !== lvl(b[k])).map((k) => `${k}: L${lvl(a[k])}->L${lvl(b[k])}`),
  });

  const heapMb = () => round(process.memoryUsage().heapUsed / 1048576, 1);
  const heapStart = heapMb();
  const anchor = evaluate({});
  const scenarios = [
    { id: "all seats + RSP, along room length", build: (mm, off = 0) => ({ seatShift: { ids: room.seatingPositions.map((s) => s.id), dy: off + mm / 1000 }, moveRsp: true }), base: (off) => ({ seatShift: { ids: room.seatingPositions.map((s) => s.id), dy: off }, moveRsp: true }) },
    { id: "one primary seat, across room width", build: (mm, off = 0) => ({ seatShift: { ids: ["primary-left"], dx: off + mm / 1000 } }), base: (off) => ({ seatShift: { ids: ["primary-left"], dx: off } }) },
    { id: "subwoofer 1, along its wall", build: (mm, off = 0) => ({ subShift: { index: 0, dx: off + mm / 1000 } }), base: (off) => ({ subShift: { index: 0, dx: off } }) },
  ];

  const report = { metadata: { fixture: "stage-c-movement-tolerance-benchmark", productionCodeModified: false, projectRecordsTouched: false,
    room: room.name, quantity, model: MODEL, target: TARGET, distancesMm: DISTANCES_MM, generatedAt: new Date().toISOString() },
    anchor, anchorEvaluationMs: round(anchor.ms, 0), ordinary: [], sensitive: [] };

  // Ordinary positions: displaced from the anchor design itself.
  for (const sc of scenarios) {
    for (const mm of DISTANCES_MM) {
      const r = evaluate(sc.build(mm));
      report.ordinary.push({ scenario: sc.id, mm, ...delta(anchor, r), ms: round(r.ms, 0) });
    }
  }

  // Sensitive positions: sweep a local offset window, take the offset whose
  // worst-seat P20 changes most per 50 mm step, and treat that as the anchor.
  for (const sc of scenarios) {
    const offsets = [-0.30, -0.25, -0.20, -0.15, -0.10, -0.05, 0, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30];
    const sweep = offsets.map((off) => ({ off, ...evaluate(sc.base(off)) }));
    let best = { off: 0, slope: -1 };
    for (let i = 1; i < sweep.length; i += 1) {
      const slope = Math.abs(sweep[i].p20Db - sweep[i - 1].p20Db);
      if (Number.isFinite(slope) && slope > best.slope) best = { off: (sweep[i].off + sweep[i - 1].off) / 2, slope };
    }
    const sensitiveAnchor = evaluate(sc.base(best.off));
    for (const mm of DISTANCES_MM) {
      const r = evaluate(sc.build(mm, best.off));
      report.sensitive.push({ scenario: sc.id, anchorOffsetMm: round(best.off * 1000, 0), steepestP20StepDbPer50mm: round(best.slope, 3),
        mm, ...delta(sensitiveAnchor, r), ms: round(r.ms, 0) });
    }
  }

  const all = [...report.ordinary, ...report.sensitive];
  const worstBy = (key) => Math.max(...all.filter((r) => !r.rejected).map((r) => Math.abs(r[key] ?? 0)));
  report.summaryByDistance = DISTANCES_MM.map((mm) => {
    const rows = all.filter((r) => r.mm === mm);
    return {
      mm, maxAbsDP14Db: round(Math.max(...rows.map((r) => Math.abs(r.dP14Db ?? 0)))),
      maxAbsDP18Hz: round(Math.max(...rows.map((r) => Math.abs(r.dP18Hz ?? 0)))),
      maxAbsDP19Db: round(Math.max(...rows.map((r) => Math.abs(r.dP19Db ?? 0)))),
      maxAbsDP20Db: round(Math.max(...rows.map((r) => Math.abs(r.dP20Db ?? 0)))),
      maxAbsDPrimaryDb: round(Math.max(...rows.map((r) => Math.abs(r.dPrimaryDb ?? 0)))),
      maxAbsDSecondaryDb: round(Math.max(...rows.map((r) => Math.abs(r.dSecondaryDb ?? 0)))),
      levelChanges: rows.filter((r) => r.levelChanged.length).map((r) => `${r.scenario}${r.anchorOffsetMm != null ? ` @${r.anchorOffsetMm}mm` : ""}: ${r.levelChanged.join(", ")}`),
    };
  });
  report.memory = { heapStartMb: heapStart, heapEndMb: heapMb(), rssMb: round(process.memoryUsage().rss / 1048576, 1) };
  report.overall = { worstP19Db: round(worstBy("dP19Db")), worstP20Db: round(worstBy("dP20Db")), evaluations: all.length };

  mkdirSync(new URL("../experiments/stage-c-validation/", import.meta.url), { recursive: true });
  writeFileSync(new URL(`../experiments/stage-c-validation/movement-${roomKey.toLowerCase()}-q${quantity}.json`, import.meta.url), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ room: room.name, quantity, anchorMs: report.anchorEvaluationMs, summaryByDistance: report.summaryByDistance, memory: report.memory }));
} finally {
  await server.close();
}