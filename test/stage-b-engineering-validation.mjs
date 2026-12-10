// ADI Stage B — engineering validation fixture (NON-PRODUCTION, read-only).
//
// Replays the historical electronic-adjustment candidates of the read-only
// sandbox through the PRODUCTION decision authority that the Stage B automatic
// workflow uses (resolveCalibrationAutoApply with applyValidatedSimulation, the
// output/extension safety envelope and the eligible[0] selection of
// OptimiseAndCalculate.handleStart), at fixed physical positions, and re-assesses
// the Stage 2 prediction at equipment-resolution settings.
//
// No project, version or dealer record is touched. No acoustic maths, threshold
// or production file is modified: this file only calls existing authorities.
//
// Scope limits: calculation timings are headless Node timings only; the EQ rows
// are a rounding-sensitivity check on the published prediction, not an
// equipment capability assessment (see the EQ LIMITATION note below).
//
// Usage: node test/stage-b-engineering-validation.mjs <B|C> <2|4>

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "vite";

const tScript = performance.now();
const roomKey = String(process.argv[2] || "B").toUpperCase();
const quantity = Number(process.argv[3] || 2);
const MODEL = "SUB2-12";
const AMP_W = 1000;
const SOURCE_BOTTOM_M = 0.10;
const TARGET = Object.freeze({ p14TargetBasis: "minimum", p14TargetLevel: 2, p14TargetDb: 112, p18TargetBasis: "minimum" });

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
const priorityOf = new Map(room.seatingPositions.map((s) => [s.id, s.priority]));
const round = (v, d = 3) => (Number.isFinite(Number(v)) ? Number(Number(v).toFixed(d)) : null);
const now = () => performance.now();
const snap = (v, step) => Math.round(v / step) * step;

// Historical candidate tunings: the sandbox variants for this room/quantity.
const dir = new URL("../experiments/improve-bass-v2/", import.meta.url);
const prefix = `room-${roomKey.toLowerCase()}-q${quantity}-`;
const VARIANTS = ["polarity-alone", "polarity-delay", "polarity-trim", "tuning-delay", "tuning-trim", "allpass-proof"];
const historical = [];
for (const v of VARIANTS) {
  const file = readdirSync(dir).find((f) => f === `${prefix}${v}.json`);
  if (!file) continue;
  const j = JSON.parse(readFileSync(new URL(file, dir), "utf8"));
  historical.push({
    id: v,
    tuning: j.result.tuning.map((t) => ({ delayMs: t.delayMs, gainDb: t.gainDb, polarity: t.polarity === "inverted" ? -1 : 0 })),
  });
}

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
try {
  const load = (p) => server.ssrLoadModule(p);
  const [stage2Mod, tuningMod, canonicalOptimiserMod, poolMod, finalMod, authorityMod, officialMod,
    applyMod, safetyMod, eqMod, wallMod, p19Mod] = await Promise.all([
    load("/src/components/room/bass/stage2/stage2CanonicalEvaluation.js"),
    load("/src/components/room/bass/stage2/stage2TuningSearch.js"),
    load("/src/components/utils/canonicalBassOptimiser.js"),
    load("/src/components/utils/bassCandidatePoolSelection.js"),
    load("/src/components/room/bass/finalOptimisedBassResponse.js"),
    load("/src/components/utils/canonicalBassAuthorityEvaluation.js"),
    load("/src/components/utils/bassAuthoritativeAssessment.js"),
    load("/src/components/room/bass/optimiseWorkflow/adiCalibrationAutoApplyAuthority.js"),
    load("/src/components/room/bass/improveBassV2/protectedSeatSafetyAuthority.js"),
    load("/src/components/utils/designEqBankLimits.js"),
    load("/src/components/room/bass/stage2/installableWallCentreAuthority.js"),
    load("/src/components/utils/p19AbsoluteTargetDeviation.js"),
  ]);
  const { COORDINATE_SPACE } = wallMod;
  const { evaluateStage2Placement } = stage2Mod;
  const { resumWithTuning } = tuningMod;
  const { generateCanonicalCandidatePool } = canonicalOptimiserMod;
  const { selectCandidateFromPool } = poolMod;
  const { buildFinalOptimisedBassResponse } = finalMod;
  const { evaluateCanonicalBassAuthority } = authorityMod;
  const { computeOfficialP20Assessment } = officialMod;
  const { evaluateP19AbsoluteTargetDeviation: computeOfficialP19Assessment } = p19Mod;
  const { resolveCalibrationAutoApply } = applyMod;
  const { evaluateProtectedSeatSafety } = safetyMod;
  const { peakingEqResponseDb } = eqMod;

  const finalist = {
    id: "trusted", familyId: "trusted",
    // The sandbox positions were recorded against an earlier cabinet footprint and are
    // now refused by the cabinet-boundary check, so each wall subwoofer is expressed as
    // a wall reference (the form Stage 1 produces) and resolved by the current authority.
    sources: layout.trusted.map(([x, y]) => ({ xNorm: x / room.roomDims.widthM,
      yNorm: y < room.roomDims.lengthM / 2 ? 0 : 1, coordinateSpace: COORDINATE_SPACE.WALL_REFERENCE })),
  };
  const tSim = now();
  const raw = evaluateStage2Placement({
    finalist, roomDims: room.roomDims, rspPosition: room.rspPosition, seatingPositions: room.seatingPositions,
    selectedSubModel: MODEL, amplifierPowerPerSubW: AMP_W, subwooferBottomHeightM: SOURCE_BOTTOM_M,
  });
  const simulationMs = now() - tSim;
  if (raw?.physicalRejection) throw new Error("Fixture placement rejected: " + JSON.stringify(raw.physicalRejection).slice(0, 600));
  const curve = (r) => (r?.freqsHz || []).map((f, i) => ({ frequency: f, spl: Number(r?.splDb?.[i]) }))
    .filter((p) => Number.isFinite(p.frequency) && Number.isFinite(p.spl));
  const sourceIds = raw.sources.map((_, i) => `s${i + 1}`);

  function evaluate(tuning, id) {
    const t0 = now();
    const responses = resumWithTuning(raw.perSourcePerSeatComplexTransfers, tuning, raw.seatIds);
    const pm = new Map(raw.seatPriorityMap || []);
    const perSeatRawCurves = Object.entries(responses).filter(([s]) => s !== "rsp")
      .map(([seatId, r]) => ({ seatId, isPrimary: pm.get(String(seatId)) === "primary", responseData: curve(r) }));
    const sources = raw.sources.map((s, i) => ({ ...s, tuning: tuning[i] }));
    const pool = generateCanonicalCandidatePool({
      rawCurve: curve(responses.rsp), activeSubs: sources, usableLfHz: raw.usableLfHz, transitionHz: raw.transitionHz,
      correctionEndHz: 200, perSeatRawCurves, selectedP14TargetDb: TARGET.p14TargetDb, p14TargetBasis: TARGET.p14TargetBasis,
      p14TargetLevel: TARGET.p14TargetLevel, p18TargetBasis: TARGET.p18TargetBasis, perSourceComplexTransfers: [],
      normalizedTransferFingerprint: null, calibrationFingerprint: null,
    });
    const selection = selectCandidateFromPool(pool);
    const sel = selection.selectedCandidate;
    const canonicalResult = buildFinalOptimisedBassResponse({ optimisationResult: selection, selectedLayout: sources });
    const a = evaluateCanonicalBassAuthority({
      canonicalResult, activeSubs: sources, usableLfHz: raw.usableLfHz, p14TargetBasis: TARGET.p14TargetBasis,
      p18TargetBasis: TARGET.p18TargetBasis, requestedLevel: TARGET.p14TargetLevel,
    });
    const rows = (list) => (list || []).map((s) => ({
      seatId: s.seatId, isPrimary: priorityOf.get(s.seatId) === "primary",
      variationDbRaw: s.variationDbRaw, level: s.level, worstFrequencyHz: s.worstFrequencyHz,
    }));
    // The decision-authority view of this confirmed result (same field names the
    // production comparison reads from a confirmed candidate / the published baseline).
    const result = {
      candidateId: id,
      achievedP19VariationDb: a.achievedP19VariationDb, achievedP19Level: a.achievedP19Level,
      achievedP20VariationDb: a.achievedP20VariationDb, achievedP20Level: a.achievedP20Level,
      worstSeatId: a.worstP20SeatId,
      perSeatP19: [], perSeatP20: rows(a.perSeatP20Results),
      p14AchievedDb: a.achievedP14Db, p14AchievedLevel: a.achievedP14Level, p14HeadroomDb: a.p14HeadroomDb,
      achievedP18Level: a.achievedP18Level,
      achievedP18Hz: a.achievedP18FrequencyHz, assessmentStartHz: a.assessmentStartHz, assessmentEndHz: a.assessmentEndHz,
      appliedTuning: tuning.map((t, i) => ({ sourceId: sourceIds[i], delayMs: t.delayMs, gainDb: t.gainDb,
        polarity: t.polarity < 0 ? -1 : 1, phaseControlDeg: 0 })),
    };
    return { result, selection, authority: a, sources, responses, ms: round(now() - t0, 0) };
  }

  const zeroTuning = raw.sources.map(() => ({ delayMs: 0, gainDb: 0, polarity: 0 }));
  const baseTuning = layout.tuning.map(([delayMs, gainDb]) => ({ delayMs, gainDb, polarity: 0 }));
  const baselineEval = evaluate(baseTuning, "stage2-baseline");
  const baseline = baselineEval.result;
  const instances = sourceIds.map((id, i) => ({
    id, enabled: true, model: MODEL, position: { x: raw.sources[i].x, y: raw.sources[i].y },
    delayMs: baseTuning[i].delayMs, gainDb: baseTuning[i].gainDb, polarity: 1, phaseControlDeg: 0,
  }));

  const sameTuning = (a, b) => a.every((t, i) => Math.abs(t.delayMs - b[i].delayMs) < 0.1
    && Math.abs(t.gainDb - b[i].gainDb) < 0.1 && (t.polarity < 0) === (b[i].polarity < 0));
  const seatSummary = (r) => r.perSeatP20.map((s) => `${s.seatId}:${round(s.variationDbRaw, 2)}`).join(" ");

  // The production decision, step for step (OptimiseAndCalculate.handleStart).
  function productionDecision(candidate, tuning) {
    const decision = resolveCalibrationAutoApply({
      baseline, candidate, objectives: null, instances, applyValidatedSimulation: true, crossoverChanged: false,
    });
    const levelOf = (v) => (Number.isFinite(Number(v)) ? Number(v) : Number(String(v).replace(/\D/g, "")) || 0);
    const safeOutput = candidate.p14AchievedDb >= baseline.p14AchievedDb - 0.1
      && levelOf(candidate.p14AchievedLevel) >= levelOf(baseline.p14AchievedLevel)
      && candidate.achievedP18Hz <= baseline.achievedP18Hz + 0.1;
    const changed = !sameTuning(tuning, baseTuning);
    const safety = evaluateProtectedSeatSafety(candidate, baseline);
    return {
      decision: decision.decision, reason: decision.reason, statement: decision.statement || decision.summary || null,
      safeOutput, changedSettings: changed,
      protectedSeatSafe: safety.safe, protectedSeatRegressions: safety.protectedSeatRegressions,
      eligible: decision.decision === "applied" && safeOutput && changed,
    };
  }

  const candidates = [];
  for (const h of historical) {
    const e = evaluate(h.tuning, h.id);
    const d = productionDecision(e.result, h.tuning);
    candidates.push({
      id: h.id, tuning: h.tuning, ms: e.ms, p19: round(e.result.achievedP19VariationDb), p19Level: e.result.achievedP19Level,
      p20: round(e.result.achievedP20VariationDb), p20Level: e.result.achievedP20Level, worstSeat: e.result.worstSeatId,
      worstSeatPriority: priorityOf.get(e.result.worstSeatId), p14Db: round(e.result.p14AchievedDb),
      p14Level: e.result.p14AchievedLevel, p18Hz: round(e.result.achievedP18Hz), seatsP20: seatSummary(e.result), ...d,
      _r: e.result,
    });
  }
  // The Stage 2 baseline presented to the decision as a candidate: it must never
  // displace itself.
  const selfEval = productionDecision(baseline, baseTuning);

  // Selection exactly as production: eligible sorted by P20 then P19; first wins.
  const eligible = candidates.filter((c) => c.eligible)
    .sort((a, b) => a._r.achievedP20VariationDb - b._r.achievedP20VariationDb
      || a._r.achievedP19VariationDb - b._r.achievedP19VariationDb);
  const chosen = eligible[0] || null;

  // ── Equipment resolution: re-assess the PUBLISHED (Stage 2) prediction ──
  const resolution = [];
  const scenarios = [
    { id: "delay 0.5 ms, gain 0.5 dB", step: 0.5, gstep: 0.5 },
    { id: "delay 0.1 ms, gain 0.5 dB (product UI step)", step: 0.1, gstep: 0.5 },
    { id: "delay 1 ms, gain 1 dB (coarse)", step: 1, gstep: 1 },
  ];
  for (const s of scenarios) {
    const q = baseTuning.map((t) => ({ delayMs: round(snap(t.delayMs, s.step), 3), gainDb: round(snap(t.gainDb, s.gstep), 3), polarity: t.polarity }));
    const e = evaluate(q, s.id);
    resolution.push({
      scenario: s.id, tuning: q.map((t) => `${t.delayMs}ms/${t.gainDb}dB`).join(" "),
      p19: round(e.result.achievedP19VariationDb), p19Level: e.result.achievedP19Level,
      p20: round(e.result.achievedP20VariationDb), p20Level: e.result.achievedP20Level, worstSeat: e.result.worstSeatId,
      p14Db: round(e.result.p14AchievedDb), p14Level: e.result.p14AchievedLevel, p18Hz: round(e.result.achievedP18Hz),
      dP19: round(e.result.achievedP19VariationDb - baseline.achievedP19VariationDb),
      dP20: round(e.result.achievedP20VariationDb - baseline.achievedP20VariationDb),
      dP14: round(e.result.p14AchievedDb - baseline.p14AchievedDb), ms: e.ms,
    });
  }

  // EQ resolution: apply rounded filter parameters to the published post-EQ curves.
  // EQ LIMITATION (documented, not worked around): this section only measures how
  // sensitive the PUBLISHED post-EQ prediction is to rounding of the generated
  // filter parameters. It is NOT an equipment capability assessment: no validated
  // filter bank or processor-specific capability model exists in the application,
  // so no statement is made that any specific processor can implement the EQ.
  // When the generated bank is empty the rounding rows are identical by
  // construction and prove nothing; the reference re-assessment also does not
  // reproduce the authority P19 exactly, so the rows are indicative only.
  const sel = baselineEval.selection.selectedCandidate;
  const bank = (sel.generatedFilterBank || []).filter((f) => f.enabled);
  const q = (f) => Number(f.Q ?? f.q);
  const target = baselineEval.authority.practicalCalibrationTarget?.length
    ? baselineEval.authority.practicalCalibrationTarget : sel.productionHouseCurveTarget;
  const a0 = baselineEval.authority;
  const assess = (rspCurve, seatCurves) => {
    const p19 = computeOfficialP19Assessment({ rspPostEqCurve: rspCurve, canonicalTargetCurve: target,
      assessmentStartHz: a0.assessmentStartHz, assessmentEndHz: a0.assessmentEndHz });
    const p20 = computeOfficialP20Assessment({ rspPostEqCurve: rspCurve, perSeatPostEqCurves: seatCurves,
      assessmentStartHz: a0.assessmentStartHz, assessmentEndHz: a0.assessmentEndHz });
    return { p19: p19?.variationDbRaw, p19Level: p19?.level, p20: p20?.worstSeat?.variationDbRaw,
      p20Level: p20?.worstSeat?.level, p20Seat: p20?.worstSeat?.seatId };
  };
  const shift = (points, fn) => (Array.isArray(points) ? points.map((p) => ({ ...p, spl: p.spl + fn(p.frequency) })) : points);
  let eqRows = [];
  try {
  const exactAssess = assess(sel.finalPostEqCurve, sel.perSeatPostEqCurves);
  eqRows = [{ scenario: "published filters (reference reassessment)", ...exactAssess, filters: bank.length,
    reproducesAuthorityP19: round(exactAssess.p19 - a0.achievedP19VariationDb, 3),
    reproducesAuthorityP20: round(exactAssess.p20 - a0.achievedP20VariationDb, 3) }];
  for (const s of [
    { id: "EQ 1 Hz / 0.5 dB / Q 0.1", f: 1, g: 0.5, qs: 0.1 },
    { id: "EQ 1 Hz / 1 dB / Q 0.5 (coarse)", f: 1, g: 1, qs: 0.5 },
  ]) {
    const rounded = bank.map((f) => ({ ...f, frequencyHz: snap(f.frequencyHz, s.f), gainDb: snap(f.gainDb, s.g), Q: Math.max(0.1, snap(q(f), s.qs)) }));
    const delta = (hz) => rounded.reduce((sum, f, i) => sum + peakingEqResponseDb(hz, f) - peakingEqResponseDb(hz, { ...bank[i], Q: q(bank[i]) }), 0);
    const r = assess(shift(sel.finalPostEqCurve, delta), (sel.perSeatPostEqCurves || []).map((c) => ({ ...c,
      responseData: shift(c.responseData, delta) })));
    eqRows.push({ scenario: s.id, ...r, dP19: round(r.p19 - exactAssess.p19), dP20: round(r.p20 - exactAssess.p20) });
  }
  } catch (error) { eqRows = [{ error: String(error?.message || error) }]; }

  // ── RP22 parameter report (read from the same authority results; no new threshold) ──
  // Level numbers are RP22 performance levels (higher is better). P18 is reported as
  // the extension frequency in Hz with its level; P19/P20 as dB variation with level.
  const lvl = (v) => (Number.isFinite(Number(v)) ? Number(v) : Number(String(v ?? "").replace(/\D/g, "")) || 0);
  const params = (r) => {
    const seats = r.perSeatP20;
    const worst = (list) => list.reduce((m, s) => (m == null || s.variationDbRaw > m.variationDbRaw ? s : m), null);
    const w = (list) => { const s = worst(list); return s ? { seat: s.seatId, p20Db: round(s.variationDbRaw, 2), p20Level: s.level } : null; };
    return {
      P14: { db: round(r.p14AchievedDb), level: r.p14AchievedLevel, targetDb: TARGET.p14TargetDb,
        headroomDb: round(r.p14AchievedDb - TARGET.p14TargetDb), objectiveLevel: TARGET.p14TargetLevel,
        meetsObjective: lvl(r.p14AchievedLevel) >= TARGET.p14TargetLevel },
      P18: { hz: round(r.achievedP18Hz), level: r.achievedP18Level, basis: TARGET.p18TargetBasis },
      P19_RSP: { db: round(r.achievedP19VariationDb), level: r.achievedP19Level },
      P20_worstSeatOverall: w(seats),
      P20_worstPrimary: w(seats.filter((s) => s.isPrimary)),
      P20_worstSecondary: w(seats.filter((s) => !s.isPrimary)),
      seatsP20: seatSummary(r),
    };
  };
  const levelChange = (before, after) => {
    const d = lvl(after) - lvl(before);
    return d > 0 ? `improved (L${lvl(before)} to L${lvl(after)})` : d < 0 ? `regressed (L${lvl(before)} to L${lvl(after)})` : `unchanged (L${lvl(after)})`;
  };
  const compare = (b, r) => {
    const pb = params(b), pr = params(r);
    return {
      P14: levelChange(b.p14AchievedLevel, r.p14AchievedLevel), P18: levelChange(b.achievedP18Level, r.achievedP18Level),
      P19: levelChange(b.achievedP19Level, r.achievedP19Level),
      P20_worst: levelChange(b.achievedP20Level, r.achievedP20Level),
      P20_primaryDb: `${pb.P20_worstPrimary?.p20Db} to ${pr.P20_worstPrimary?.p20Db}`,
      P20_secondaryDb: `${pb.P20_worstSecondary?.p20Db} to ${pr.P20_worstSecondary?.p20Db}`,
      P14HeadroomDeltaDb: round(pr.P14.headroomDb - pb.P14.headroomDb),
    };
  };
  const finalResult = chosen ? chosen._r : baseline;
  const finalTuning = chosen ? chosen.tuning : baseTuning;
  const reasonCounts = {};
  for (const c of candidates) reasonCounts[c.reason || c.decision] = (reasonCounts[c.reason || c.decision] || 0) + 1;
  const retentionReason = chosen
    ? `Replaced: candidate "${chosen.id}" passed the production decision, the output/extension safety envelope and the protected-seat check.`
    : `Retained: no evaluated candidate was eligible (${Object.entries(reasonCounts).map(([k, n]) => `${k} x${n}`).join(", ") || "none evaluated"}).`;
  const rp22 = {
    objective: `P14 minimum Level ${TARGET.p14TargetLevel} (${TARGET.p14TargetDb} dB), P18 basis ${TARGET.p18TargetBasis}`,
    original: params(baseline),
    final: params(finalResult),
    finalVsOriginal: compare(baseline, finalResult),
    objectiveMetOriginal: params(baseline).P14.meetsObjective,
    objectiveMetFinal: params(finalResult).P14.meetsObjective,
    otherParameters: "No other RP22 parameter is recalculated by an electronic adjustment: speaker positions, seating, RSP, products and crossover are unchanged, so P1-P13 and P15-P17, P21 are unaffected by construction.",
    evaluatedCandidates: candidates.map((c) => ({ id: c.id, evaluated: true, accepted: !!chosen && chosen.id === c.id,
      decision: c.decision, reason: c.reason, safeOutput: c.safeOutput, protectedSeatSafe: c.protectedSeatSafe,
      settingsChanged: c.changedSettings, vsOriginal: compare(baseline, c._r), final: params(c._r) })),
  };
  const timingSummary = {
    basis: "Headless Node calculation only. Not browser, worker-thread or dealer-visible time.",
    placementSimulationMs: round(simulationMs, 0), baselineEvaluationMs: baselineEval.ms,
    candidateEvaluationMs: candidates.map((c) => c.ms), allCandidatesMs: round(candidates.reduce((s, c) => s + c.ms, 0), 0),
    totalScriptMs: round(now() - tScript, 0),
  };

  const out = {
    metadata: { fixture: "stage-b-engineering-validation", productionCodeModified: false, projectRecordsTouched: false,
      room: room.name, quantity, model: MODEL, target: TARGET, generatedAt: new Date().toISOString() },
    rp22Report: { ...rp22, originalTuning: baseTuning, finalTuning, retention: retentionReason, timing: timingSummary },
    positionsFixed: raw.sources.map((s) => [round(s.x, 4), round(s.y, 4), round(s.z, 4)]),
    timing: { placementSimulationMs: round(simulationMs, 0), baselineEvaluationMs: baselineEval.ms,
      candidateEvaluationMs: candidates.map((c) => c.ms) },
    baseline: { tuning: baseTuning, p19: round(baseline.achievedP19VariationDb), p19Level: baseline.achievedP19Level,
      p20: round(baseline.achievedP20VariationDb), p20Level: baseline.achievedP20Level, worstSeat: baseline.worstSeatId,
      worstSeatPriority: priorityOf.get(baseline.worstSeatId), p14Db: round(baseline.p14AchievedDb),
      p14Level: baseline.p14AchievedLevel, p18Hz: round(baseline.achievedP18Hz), seatsP20: seatSummary(baseline) },
    baselineAsCandidate: selfEval,
    candidates: candidates.map(({ _r, ...c }) => c),
    chosen: chosen ? chosen.id : null,
    retention: chosen ? "candidate applied" : "Stage 2 prediction retained (no eligible candidate)",
    deliveredResolution: resolution,
    eqResolution: eqRows,
  };
  mkdirSync(new URL("../experiments/stage-b-validation/", import.meta.url), { recursive: true });
  writeFileSync(new URL(`../experiments/stage-b-validation/room-${roomKey.toLowerCase()}-q${quantity}.json`, import.meta.url),
    JSON.stringify(out, null, 2));
  console.log(JSON.stringify({ room: room.name, quantity, chosen: out.chosen, retention: out.retention,
    original: rp22.original, final: rp22.final, finalVsOriginal: rp22.finalVsOriginal, timing: timingSummary }));
} finally {
  await server.close();
}