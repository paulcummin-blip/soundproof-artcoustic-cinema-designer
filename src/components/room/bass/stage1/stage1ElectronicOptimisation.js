// stage1ElectronicOptimisation.js
// ---------------------------------------------------------------------------
// ADI: demonstrated, product-independent electronic optimisation of ONE refined
// Stage 1 arrangement.
//
// Given an arrangement's refined neutral evaluation and the source transfers it
// was summed from, this finds the realistic delay / gain / polarity / phase setting
// (stage1ElectronicSearch) and DEMONSTRATES it: the optimised response of every
// occupied seat is re-summed from the same transfers and put through the SAME
// qualification and screening as the neutral response. The optimised prediction
// then replaces the arrangement's principal evidence; the neutral evidence and the
// settings are kept on `electronic` for Graph Options and Engineering Mode.
//
// Nothing here changes a threshold, a criterion or RP22 grading. If no setting is
// materially better for the occupied seats, the neutral evidence stays as it was.
// ---------------------------------------------------------------------------

import { assessLocalOutput } from './localOutputProtection';
import { tuningPhaseRadians } from "@/bass/core/subwooferPhaseControl";
import { resolveSeatPriority, PRIMARY } from "@/components/utils/seatPriorityAuthority";
import {
  qualifyStage1Response, bestAvailableScore, compareBestAvailable, QUALIFICATION_STATUS,
} from "./stage1AcousticQualification";
import { screenCandidate, compareScreeningResults } from "./stage1Screening";
import {
  ELECTRONIC_LIMITS, ELECTRONIC_SEARCH_VERSION,
  symmetryGroups, buildSearchSpace, searchElectronicSettings, distanceAlignmentSeed,
} from "./stage1ElectronicSearch";

import { measurePreliminaryAcoustics } from '../bda/preliminaryAcoustics';

export const ELECTRONIC_OPTIMISATION_VERSION = "adi-electronic-2";
// An improvement smaller than this is noise, not a demonstrated gain.
export const MATERIAL_IMPROVEMENT_DB = 0.25;
const PRIMARY_NO_WORSE_DB = 0.05;
const SECONDARY_NO_WORSE_DB = 0.5;
const MIRROR_NO_WORSE_DB = 0.05;

const round = (v, places) => Math.round(v * 10 ** places) / 10 ** places;

// Retained neutral curves are kept to 0.01 dB: a display record, not engineering input.
const compactEvidence = (e) => !e ? null : {
  ...e,
  rspCurve: e.rspCurve.map((p) => ({ frequency: p.frequency, spl: round(p.spl, 2) })),
  seatCurves: e.seatCurves.map((c) => ({ ...c, responseData: c.responseData.map((p) => ({ frequency: p.frequency, spl: round(p.spl, 2) })) })),
};

function sumCurves(perSource, listeners, tuning) {
  const out = {};
  listeners.forEach((l) => {
    const freqs = perSource[0][l.key].freqsHz;
    const re = new Float64Array(freqs.length);
    const im = new Float64Array(freqs.length);
    perSource.forEach((transfers, i) => {
      const t = tuning[i];
      const a = 10 ** (t.gainDb / 20);
      const cp = transfers[l.key].complexPressure;
      freqs.forEach((f, k) => {
        const th = tuningPhaseRadians(f, t);
        const c = Math.cos(th); const s = Math.sin(th);
        re[k] += a * (cp[k].re * c - cp[k].im * s);
        im[k] += a * (cp[k].re * s + cp[k].im * c);
      });
    });
    out[l.key] = freqs.map((frequency, k) => ({ frequency, spl: 10 * Math.log10(Math.max(re[k] ** 2 + im[k] ** 2, 1e-20)) }));
  });
  return out;
}

function toTransfer(curves, listeners) {
  const rsp = listeners.find((l) => l.role === "rsp");
  return {
    rspCurve: curves[rsp.key],
    seatCurves: listeners.filter((l) => l.role !== "rsp").map((l) => ({
      seatKey: l.key, originalSeatId: l.originalSeatId, seatIndex: l.seatIndex, responseData: curves[l.key],
    })),
  };
}

// Mirrored listeners must keep identical predictions (EP-18).
function mirrorDeviationDb(transfer, seatingPositions, widthM) {
  const bySeat = new Map(transfer.seatCurves.map((c) => [c.seatIndex, c.responseData]));
  let worst = 0;
  let pairs = 0;
  seatingPositions.forEach((a, i) => {
    seatingPositions.forEach((b, j) => {
      if (j <= i || !bySeat.has(i) || !bySeat.has(j)) return;
      if (Math.abs(a.x + b.x - widthM) > 1e-6 || Math.abs(a.y - b.y) > 1e-6 || Math.abs((a.z ?? 0) - (b.z ?? 0)) > 1e-6) return;
      pairs += 1;
      const ca = bySeat.get(i); const cb = bySeat.get(j);
      ca.forEach((p, k) => { if (p.frequency >= 20 && p.frequency <= 120) worst = Math.max(worst, Math.abs(p.spl - cb[k].spl)); });
    });
  });
  return { pairs, worstDb: worst };
}

/**
 * Order refined arrangements on their principal (demonstrated) acoustic evidence: the
 * canonical unrounded ordering used across quantities. Arrangements without that
 * evidence follow, in the existing screening order, and an exact tie falls to it too.
 * No subwoofer quantity, cost or count of electronic settings ever ranks anything.
 */
export function compareRefinedEvidence(a, b) {
  const sa = a?.electronic?.evaluated ? bestAvailableScore(a.qualification) : null;
  const sb = b?.electronic?.evaluated ? bestAvailableScore(b.qualification) : null;
  if (sa && sb) return compareBestAvailable(sa, sb) || compareScreeningResults(a, b);
  if (sa) return -1;
  if (sb) return 1;
  return compareScreeningResults(a, b);
}

const sourceTuning = (groups, settings, count) => {
  const out = new Array(count);
  groups.forEach((members, g) => members.forEach((i) => {
    const s = settings[g];
    out[i] = {
      sourceIndex: i,
      delayMs: round(s.delayMs, 2),
      gainDb: round(s.gainDb, 2),
      polarity: s.polarity,
      phaseControlDeg: Math.round(s.phaseControlDeg || 0),
    };
  }));
  return out;
};

const neutralTuning = (count) => Array.from({ length: count }, (_, i) => ({ sourceIndex: i, delayMs: 0, gainDb: 0, polarity: 1, phaseControlDeg: 0 }));

/**
 * @param {object} p.evaluated  refined evaluation (screening, transfer, responseEvidence, qualification)
 * @param {Array}  p.perSource  source transfers by listener, one per source, in source order
 * @param {object} p.context    { roomDims, rspPosition, seatingPositions }
 * @param {(transfer:object)=>object} p.buildEvidence  compact display-band evidence builder
 * @returns the evaluation, with optimised principal evidence when demonstrated; `electronic` always set
 */
export function optimiseStage1Electronics({ evaluated, perSource, context, pointsPerOctave, buildEvidence }) {
  const started = typeof performance !== "undefined" ? performance.now() : Date.now();
  const elapsed = () => Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - started);
  const base = { version: ELECTRONIC_OPTIMISATION_VERSION, searchVersion: ELECTRONIC_SEARCH_VERSION, evaluated: true, applied: false };
  const neutral = evaluated.qualification;
  const neutralScore = bestAvailableScore(neutral);
  const done = (extra) => ({ ...evaluated, electronic: { ...base, ...extra, score: neutralScore, searchMs: elapsed() } });
  if (!neutral || neutral.status === QUALIFICATION_STATUS.UNABLE || !neutralScore) return done({ reason: "neutral_unassessed" });
  if (!perSource || perSource.some((t) => !t)) return done({ reason: "transfers_unavailable" });

  const { seatingPositions, rspPosition, roomDims } = context;
  const sources = evaluated.sources;
  const seatCurves = evaluated.transfer?.seatCurves || [];
  const seatKeys = new Set(seatCurves.map((c) => c.seatKey));
  const rspKey = Object.keys(perSource[0]).find((k) => !seatKeys.has(k));
  if (!rspKey) return done({ reason: "transfers_unavailable" });
  const listeners = [{ key: rspKey, role: "rsp" }, ...seatCurves.map((c) => ({
    key: c.seatKey, seatIndex: c.seatIndex, originalSeatId: c.originalSeatId,
    role: resolveSeatPriority(seatingPositions[c.seatIndex]) === PRIMARY ? "primary" : "secondary",
  }))];

  const groups = symmetryGroups(sources);
  // One electronic group (one source, a mirrored pair, a centred source) has no relative
  // setting to optimise without breaking symmetry. Its bounded EQ is the shared correction
  // qualification already applies, so the neutral evidence IS its optimised evidence.
  if (groups.length < 2) return done({ reason: "single_electronic_group", groups });

  const space = buildSearchSpace({ perSource, groups, listeners });
  const search = searchElectronicSettings(space, {
    seeds: [distanceAlignmentSeed({ groups, sources, roomDims, rsp: rspPosition })],
  });

  const neutralMirror = mirrorDeviationDb(evaluated.transfer, seatingPositions, roomDims.widthM);
  const occupied = transfer => transfer.seatCurves.map(c=>({
    seatId:c.originalSeatId ?? c.seatKey, responseData:c.responseData,
    isPrimary:resolveSeatPriority(seatingPositions[c.seatIndex])===PRIMARY,
  }));
  const before = occupied(evaluated.transfer);
  let chosen = null, rejectedOutput = null, rejectedScore = null;
  for (const finalist of search.finalists) {
    const tuning = sourceTuning(groups, finalist.settings, sources.length);
    const transfer = toTransfer(sumCurves(perSource, listeners, tuning), listeners);
    const qualification = qualifyStage1Response({
      rspCurve: transfer.rspCurve, seatCurves: transfer.seatCurves, seatingPositions, key: neutral.key,
    });
    const score = bestAvailableScore(qualification);
    if (!score || qualification.status === QUALIFICATION_STATUS.UNABLE) continue;
    const mirror = mirrorDeviationDb(transfer, seatingPositions, roomDims.widthM);
    const eligible = score.main <= neutralScore.main + PRIMARY_NO_WORSE_DB
      && score.primary <= neutralScore.primary + PRIMARY_NO_WORSE_DB
      && score.secondary <= neutralScore.secondary + SECONDARY_NO_WORSE_DB
      && mirror.worstDb <= neutralMirror.worstDb + MIRROR_NO_WORSE_DB
      && finalist.retention.bandDb >= -ELECTRONIC_LIMITS.maxOutputSacrificeDb
      && finalist.retention.lowBandDb >= -ELECTRONIC_LIMITS.maxOutputSacrificeDb;
    if (!eligible) continue;
    const localOutput = assessLocalOutput(before, occupied(transfer), neutral.anchorDb, seatingPositions.length);
    if (!localOutput.passed) {
      if (!rejectedScore || compareBestAvailable(score, rejectedScore) < 0) {
        rejectedOutput = localOutput;
        rejectedScore = score;
      }
      continue;
    }
    if (!chosen || compareBestAvailable(score, chosen.score) < 0) chosen = { finalist, tuning, transfer, qualification, score, mirror, localOutput };
  }

  const gain = chosen && {
    main: neutralScore.main - chosen.score.main,
    primary: neutralScore.primary - chosen.score.primary,
    secondary: neutralScore.secondary - chosen.score.secondary,
  };
  const material = chosen && compareBestAvailable(chosen.score, neutralScore) < 0
    && Math.max(gain.main, gain.primary, gain.secondary) >= MATERIAL_IMPROVEMENT_DB;
  const common = {
    groups,
    evaluationCount: search.evaluations,
    rejectedOutput,
    symmetry: { tiedGroups: groups.filter((g) => g.length > 1).length, mirroredSeatPairs: neutralMirror.pairs, neutralMirrorDb: round(neutralMirror.worstDb, 3) },
  };
  if (!material) return done({ ...common, reason: chosen ? "no_material_gain" : "no_eligible_setting", tuning: neutralTuning(sources.length) });

  const key = neutral.key;
  const screening = { ...screenCandidate({ transferResult: chosen.transfer, seatingPositions, candidate: evaluated }), key: evaluated.screening?.key ?? key };
  const responseEvidence = { ...buildEvidence(chosen.transfer), key: evaluated.responseEvidence?.key ?? key, ppo: pointsPerOctave };
  return {
    ...evaluated,
    screening,
    responseEvidence,
    qualification: chosen.qualification,
    preliminaryAcoustics: measurePreliminaryAcoustics(chosen.transfer, seatingPositions, chosen.tuning, sources.length),
    electronic: {
      ...base, ...common,
      applied: true,
      reason: "demonstrated_gain",
      tuning: chosen.tuning,
      localOutput: chosen.localOutput,
      score: chosen.score,
      improvementDb: { main: round(gain.main, 3), primary: round(gain.primary, 3), secondary: round(gain.secondary, 3) },
      retention: { bandDb: round(chosen.finalist.retention.bandDb, 2), lowBandDb: round(chosen.finalist.retention.lowBandDb, 2), limitDb: ELECTRONIC_LIMITS.maxOutputSacrificeDb },
      symmetry: { ...common.symmetry, optimisedMirrorDb: round(chosen.mirror.worstDb, 3) },
      // The neutral prediction, kept for Graph Options and Engineering Mode.
      neutral: {
        // The neutral curves live in responseEvidence; the band curves of the
        // qualification are not repeated.
        qualification: { ...neutral, curves: null },
        responseEvidence: compactEvidence(evaluated.responseEvidence),
        screening: evaluated.screening,
        score: neutralScore,
      },
      searchMs: elapsed(),
    },
  };
}