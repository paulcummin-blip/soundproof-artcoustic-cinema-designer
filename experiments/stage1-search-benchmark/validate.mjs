// Targeted-coverage validation + measurement (isolated, in-memory).
// - Runs the REAL production engine twice per room/quantity: existing search only
//   (includeAddedCoverage:false) and the search with the added coverage.
// - Dixon is evaluated with the EXACT authoritative RSP (auto_from_screen rule applied
//   to the saved screen) and the saved seating, with per-seat official P20 and
//   product cabinet boundary / overlap checks (SUB3-12).
// Reads only /tmp/bench_rooms_raw.json. Writes only the /tmp result file.
import fs from "node:fs";
import { performance } from "node:perf_hooks";

import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { computeEffectiveRsp } from "@/components/room/rsp/computeEffectiveRsp";
import { resolveRspScreenWidthM } from "@/components/room/rsp/screenGeometryResolver";
import { buildPhysicalArrangementFingerprint } from "@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";
import { resolveInstallableWallCentre, validateCabinetBoundary, validateCabinetOverlap } from "@/components/room/bass/stage2/installableWallCentreAuthority";
import { getCabinetHeightM } from "@/components/utils/subwooferInstanceMigration";
import { applyBassSmoothing } from "@/components/room/bass/bassGraphSmoothing";
import { artcousticHouseCurveOffsetAt } from "@/components/utils/artcousticHouseCurve";
import { deriveResponseAnchoredTarget } from "@/components/utils/houseCurveTargetAuthority";
import { computeOfficialP20Assessment } from "@/components/utils/bassAuthoritativeAssessment";
import { resolveSeatPriority } from "@/components/utils/seatPriorityAuthority";
import { generateAddedCoverageCandidates } from "@/components/room/bass/stage1/stage1AddedCoverage";
import { MAX_BOOST_DB, MAX_CUT_DB } from "@/components/utils/realisticPostCalibrationPrediction";

const [, , outPath, roomsArg, quantitiesArg] = process.argv;
const rooms = (roomsArg || "dixon,ribble,ellaway").split(",");
const quantities = (quantitiesArg || "1,2,4").split(",").map(Number);
const raw = JSON.parse(fs.readFileSync("/tmp/bench_rooms_raw.json", "utf8"));
const physicsOptions = DEFAULT_BEST_SUB_LAYOUT_PHYSICS;
const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const emit = (o) => fs.appendFileSync(outPath, JSON.stringify(o) + "\n");
const fp = buildPhysicalArrangementFingerprint;

function roomFixture(key) {
  const r = raw[key];
  const roomDims = { widthM: r.roomDims.widthM, lengthM: r.roomDims.lengthM, heightM: r.roomDims.heightM };
  const seatingPositions = r.seats.map((s) => ({
    id: s.id, x: s.x, y: s.y, z: s.z ?? 1.2, priority: s.priority, earHeightM: s.z ?? 1.2, rowNumber: s.rowNumber,
  }));
  let rspPosition;
  let rspBasis;
  if (key === "dixon") {
    // Saved design: auto_from_screen, screen front plane 0.367 m, 140" visible width.
    const eff = computeEffectiveRsp({
      rspMode: "auto_from_screen", roomWidthM: roomDims.widthM, screenFrontPlaneM: 0.367,
      screenWidthM: resolveRspScreenWidthM({ visibleWidthInches: 140 }),
    });
    rspPosition = { x: eff.effectiveRspX_m, y: Math.round(eff.effectiveRspY_m * 1000) / 1000, z: 1.2 };
    rspBasis = "exact (auto_from_screen)";
  } else {
    const meanY = seatingPositions.reduce((a, s) => a + s.y, 0) / seatingPositions.length;
    rspPosition = { x: roomDims.widthM / 2, y: meanY, z: 1.2 };
    rspBasis = "benchmark approximation (mean seat Y), identical for both arms";
  }
  return { roomDims, seatingPositions, rspPosition, rspBasis };
}

async function run(fixture, quantity, includeAddedCoverage) {
  const ctx = prepareStage1Context({ ...fixture, physicsOptions });
  let evalCalls = 0;
  const pool = { evaluate: async (c, o) => { evalCalls += 1; return evaluateCandidate(c, ctx, o); } };
  const t0 = performance.now();
  const res = await runStage1SearchForQuantity({
    roomDims: fixture.roomDims, rspPosition: fixture.rspPosition, seatingPositions: fixture.seatingPositions,
    physicsOptions, quantity, generationId: null, pool, includeAddedCoverage,
  });
  const ms = Math.round(performance.now() - t0);
  const target = res.finalists.find((f) => f.id === res.recommendationId) || res.recommendationFinalist;
  const q = target?.qualification;
  return {
    res, ms, evalCalls,
    summary: {
      includeAddedCoverage, ms, evalCalls,
      candidateCount: res.candidateCount, uniqueArrangementCount: res.uniqueArrangementCount ?? null,
      added: res.addedCoverageCandidateCount ?? 0, refined: res.refinementCandidateCount,
      status: res.recommendationStatus, recommendationId: res.recommendationId,
      p19: round(q?.p19?.deviationDb), primary: round(q?.p20?.primary?.worstDb), secondary: round(q?.p20?.secondary?.worstDb),
      qualification: q?.status ?? null,
      finalists: res.finalists.map((f) => ({ id: f.id, q: f.qualification?.status ?? null })),
    },
  };
}

// Per-seat official P20 (replicates the qualification pipeline's inputs; read-only cross-check).
function perSeat(fixture, candidate) {
  const ctx = prepareStage1Context({ ...fixture, physicsOptions });
  const r = evaluateCandidate(candidate, ctx, { pointsPerOctave: 32, returnResponseEvidence: true });
  const rsp = r.transfer.rspCurve.map((p) => ({ frequency: p.frequency, spl: p.spl }));
  const anchor = deriveResponseAnchoredTarget({ rawCurve: rsp, startHz: 20, endHz: 200 });
  const targetAt = (f) => anchor + artcousticHouseCurveOffsetAt(f);
  const sm = applyBassSmoothing(rsp, "third").map((p) => ({ frequency: +p.frequency, spl: +p.spl }));
  const interp = (c, f) => {
    if (f <= c[0].frequency) return c[0].spl; if (f >= c[c.length - 1].frequency) return c[c.length - 1].spl;
    let lo = 0, hi = c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >>> 1; if (c[m].frequency < f) lo = m; else hi = m; }
    return c[lo].spl + (c[hi].spl - c[lo].spl) * ((f - c[lo].frequency) / (c[hi].frequency - c[lo].frequency));
  };
  const corr = (f) => Math.max(-MAX_CUT_DB, Math.min(MAX_BOOST_DB, targetAt(f) - interp(sm, f)));
  const apply = (c) => c.map((p) => ({ frequency: p.frequency, spl: p.spl + corr(p.frequency) }));
  const p20 = computeOfficialP20Assessment({
    rspPostEqCurve: apply(rsp),
    perSeatPostEqCurves: r.transfer.seatCurves.map((s) => ({ seatId: s.originalSeatId, responseData: apply(s.responseData.map((p) => ({ frequency: p.frequency, spl: p.spl }))) })),
    assessmentStartHz: 20, assessmentEndHz: 120,
  });
  return {
    qualification: { status: r.qualification.status, p19: round(r.qualification.p19.deviationDb), primary: round(r.qualification.p20.primary?.worstDb), secondary: round(r.qualification.p20.secondary?.worstDb), failures: r.qualification.failures.length },
    seats: p20.perSeatResults.map((s) => ({
      seat: s.seatId, priority: String(resolveSeatPriority(fixture.seatingPositions.find((x) => x.id === s.seatId))),
      deviationDb: round(s.variationDbRaw, 3), atHz: round(s.worstFrequencyHz, 1), level: s.level,
    })),
  };
}

function cabinetChecks(fixture, candidate) {
  const model = "sub3-12";
  const sources = candidate.sources.map((s, i) => {
    const c = resolveInstallableWallCentre({ roomDims: fixture.roomDims, xNorm: s.xNorm, yNorm: s.yNorm, modelKey: model });
    return { ...c, z: 0.05, cabinetHeightM: getCabinetHeightM(model, "vertical"), idx: i };
  });
  const boundary = sources.map((s) => validateCabinetBoundary({ centre: s, roomDims: fixture.roomDims, cabinetWidthM: s.cabinetWidthM, cabinetDepthM: s.cabinetDepthM }));
  const overlap = validateCabinetOverlap({ sources });
  const xs = sources.map((s) => s.x).sort((a, b) => a - b);
  return {
    model, cabinetWidthM: sources[0].cabinetWidthM, cabinetDepthM: sources[0].cabinetDepthM,
    centresX: xs.map((x) => round(x, 3)), gapsBetweenCabinetsM: xs.slice(1).map((x, i) => round(x - xs[i] - sources[0].cabinetWidthM, 3)),
    boundaryValid: boundary.every((b) => b.valid), boundaryViolations: boundary.flatMap((b) => b.violations),
    overlapValid: overlap.valid, overlapViolations: overlap.violations.length,
  };
}

for (const key of rooms) {
  const fixture = roomFixture(key);
  emit({ kind: "fixture", room: key, roomDims: fixture.roomDims, rsp: fixture.rspPosition, rspBasis: fixture.rspBasis, seats: fixture.seatingPositions.length });
  for (const quantity of quantities) {
    const base = await run(fixture, quantity, false);
    const next = await run(fixture, quantity, true);
    // Retention: every qualifying finalist of the existing search is still listed.
    const nextFps = new Set(next.res.finalists.map(fp));
    const retained = base.res.finalists.filter((f) => f.qualification?.status === "qualifies").every((f) => nextFps.has(fp(f)));
    emit({ kind: "compare", room: key, quantity, retainedQualifyingFinalists: retained, existing: base.summary, withAddedCoverage: next.summary });
    if (key === "dixon" && quantity === 4) {
      const quad = { id: "FOUR_SINGLE_WALL_ROW:front", familyId: "FOUR_SINGLE_WALL_ROW", sources: [[0.05, 0], [0.95, 0], [0.45, 0], [0.55, 0]].map(([xNorm, yNorm]) => ({ xNorm, yNorm })) };
      emit({ kind: "dixon-front-wall-quad", exactRsp: fixture.rspPosition, ...perSeat(fixture, quad), cabinets: cabinetChecks(fixture, quad) });
      // The arrangement Stage 1 actually recommends (installable with the representative cabinet).
      const practical = next.res.finalists.find((f) => f.id === next.res.recommendationId);
      if (practical) emit({ kind: "dixon-recommended-practical", id: practical.id, exactRsp: fixture.rspPosition, ...perSeat(fixture, practical), cabinets: cabinetChecks(fixture, practical) });
      const approx = { ...fixture, rspPosition: { x: fixture.roomDims.widthM / 2, y: 3.6, z: 1.2 } };
      // Every added single-wall row on the exact Dixon inputs: qualification AND SUB3-12 fit.
      const ctxRow = prepareStage1Context({ ...fixture, physicsOptions });
      const rows = generateAddedCoverageCandidates(4, []).map((c) => {
        const r = evaluateCandidate(c, ctxRow, { pointsPerOctave: 32, returnResponseEvidence: true });
        const cab = cabinetChecks(fixture, c);
        return { id: c.id, status: r.qualification.status, p19: round(r.qualification.p19.deviationDb), primary: round(r.qualification.p20.primary?.worstDb), secondary: round(r.qualification.p20.secondary?.worstDb), sub312Fits: cab.boundaryValid && cab.overlapValid };
      });
      emit({ kind: "dixon-row-scan", rows });
      emit({ kind: "dixon-front-wall-quad-benchmark-rsp", rsp: approx.rspPosition, ...perSeat(approx, quad) });
    }
  }
}
emit({ kind: "done" });