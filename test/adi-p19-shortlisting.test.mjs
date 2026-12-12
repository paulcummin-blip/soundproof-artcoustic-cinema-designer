// ADI crossover shortlisting: response quality as a second screening track.
// A crossover that mainly reduces an RSP peak around 100 Hz (P19-led) must not be
// discarded before canonical confirmation merely because P20 does not improve.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  rspResponseProfile,
  primarySeatProfiles,
  responseEvidence,
  primaryResponseProtectionHolds,
  rspResponseQualityDb,
  primaryWorstP20,
  qualityRank,
  seatProtectionsHold,
  selectQualityShortlist,
  buildFinalistSet,
} from "../src/components/room/bass/improveBassV2/crossoverScreeningQuality.js";
import { artcousticHouseCurveOffsetAt } from "../src/components/utils/artcousticHouseCurve.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

// 1/6-octave grid, 20-160 Hz, following the house-curve shape plus an optional
// Gaussian peak (in log-frequency) around `peakHz`.
function curve({ peakDb = 0, peakHz = 100, level = 90 }) {
  const out = [];
  for (let f = 20; f <= 160; f *= 2 ** (1 / 12)) {
    const octaves = Math.log2(f / peakHz);
    const bump = peakDb * Math.exp(-(octaves * octaves) / (2 * 0.12 * 0.12));
    out.push({ frequency: f, spl: level + artcousticHouseCurveOffsetAt(f) + bump });
  }
  return out;
}

const band = [20, 160];
const priority = new Map([["p1", "primary"], ["p2", "primary"], ["s1", "secondary"]]);
const seats = (p1, p2, s1) => [
  { seatId: "p1", variationDbRaw: p1 },
  { seatId: "p2", variationDbRaw: p2 },
  { seatId: "s1", variationDbRaw: s1 },
];
let n = 0;
const rec = ({ score, quality, perSeat, hp = 24, lp = 24 }) => ({
  key: "k" + n++,
  score,
  quality,
  perSeat,
  qualityRank: qualityRank({ quality, primaryWorst: primaryWorstP20(perSeat, priority) }),
  crossover: { speakerHpSlopeDbPerOct: hp, subwooferLpSlopeDbPerOct: lp },
});

describe("response-quality measure", () => {
  it("scores a 100 Hz peak worse than the same response without it, independent of level", () => {
    const peaked = rspResponseQualityDb(curve({ peakDb: 7 }), ...band);
    const smooth = rspResponseQualityDb(curve({ peakDb: 0 }), ...band);
    const smoothLouder = rspResponseQualityDb(curve({ peakDb: 0, level: 97 }), ...band);
    expect(peaked).toBeGreaterThan(smooth + 2.5);
    expect(smooth).toBeLessThan(0.75);
    expect(Math.abs(smooth - smoothLouder)).toBeLessThan(0.01);
  });

  it("reports an unusable curve as Infinity rather than a good score", () => {
    expect(rspResponseQualityDb([], ...band)).toBe(Infinity);
  });
});

describe("shortlisting retains the peak-reducing candidate", () => {
  const baseline = rec({
    score: 4, quality: rspResponseQualityDb(curve({ peakDb: 7 }), ...band), perSeat: seats(3.0, 3.2, 4.0),
  });
  // Peak removed, P20 unchanged (seat consistency does not improve at all).
  const peakReducing = rec({
    score: 4.6, quality: rspResponseQualityDb(curve({ peakDb: 1 }), ...band), perSeat: seats(3.0, 3.2, 4.0),
  });
  // Ten candidates that rank better on seat consistency alone.
  const consistencyOnly = Array.from({ length: 10 }, (_, i) => rec({
    score: 3.0 + i * 0.05, quality: baseline.quality, perSeat: seats(2.8, 3.0, 3.8),
  }));
  const all = [baseline, peakReducing, ...consistencyOnly];

  it("the old P20-only top eight would have excluded it", () => {
    const top = all.slice().sort((a, b) => a.score - b.score).slice(0, 8).map((c) => c.key);
    expect(top.includes(peakReducing.key)).toBe(false);
  });

  it("the shortlist retains it for canonical confirmation", () => {
    const { finalists, qualityOnly } = buildFinalistSet({
      all, slopePairs: [[24, 24]], baselineRecord: baseline, priorityMap: priority,
    });
    expect(finalists.some((c) => c.key === peakReducing.key)).toBe(true);
    expect(qualityOnly.map((c) => c.key)).toEqual([peakReducing.key]);
  });

  it("keeps the existing consistency finalists and adds at most three by quality", () => {
    const many = Array.from({ length: 6 }, (_, i) => rec({
      score: 5 + i, quality: 1 + i * 0.1, perSeat: seats(3.0, 3.2, 4.0),
    }));
    const { finalists, qualityOnly } = buildFinalistSet({
      all: [...all, ...many], slopePairs: [[24, 24]], baselineRecord: baseline, priorityMap: priority,
    });
    expect(qualityOnly.length).toBeLessThanOrEqual(3);
    expect(finalists.length).toBeLessThanOrEqual(8 + 1 + 3);
    consistencyOnly.slice(0, 7).forEach((c) => expect(finalists.some((f) => f.key === c.key)).toBe(true));
  });
});

describe("protections and thresholds", () => {
  const baseline = rec({ score: 4, quality: 7, perSeat: seats(3.0, 3.2, 4.0) });

  it("rejects a quality gain that worsens a Primary seat by more than 0.5 dB", () => {
    const bad = rec({ score: 4, quality: 2, perSeat: seats(3.7, 3.2, 4.0) });
    expect(seatProtectionsHold(baseline.perSeat, bad.perSeat, priority)).toBe(false);
    expect(selectQualityShortlist([bad], baseline, priority)).toEqual([]);
  });

  it("allows small Primary movement and up to 2 dB on a Secondary seat", () => {
    const ok = rec({ score: 4, quality: 2, perSeat: seats(3.4, 3.2, 5.8) });
    const tooFar = rec({ score: 4, quality: 2, perSeat: seats(3.0, 3.2, 6.2) });
    expect(selectQualityShortlist([ok], baseline, priority)).toEqual([ok]);
    expect(selectQualityShortlist([tooFar], baseline, priority)).toEqual([]);
  });

  it("ignores gains below the 0.25 dB material threshold", () => {
    const tiny = rec({ score: 4, quality: 6.9, perSeat: seats(3.0, 3.2, 4.0) });
    expect(selectQualityShortlist([tiny], baseline, priority)).toEqual([]);
  });

  it("prefers lower Primary-seat deviation when quality is equal", () => {
    const a = rec({ score: 4, quality: 2, perSeat: seats(3.4, 3.4, 4.0) });
    const b = rec({ score: 4, quality: 2, perSeat: seats(3.0, 3.0, 4.0) });
    expect(selectQualityShortlist([a, b], baseline, priority, 1)).toEqual([b]);
  });

  it("returns nothing without a baseline record", () => {
    expect(selectQualityShortlist([baseline], null, priority)).toEqual([]);
  });
});

describe("search wiring keeps the canonical pipeline and safety gate", () => {
  const search = read("src/components/room/bass/improveBassV2/crossoverIntegrationSearch.js");
  it("sends quality finalists through the existing confirmation loop and safety gate", () => {
    expect(search).toMatch(/buildFinalistSet\(/);
    expect(search).toMatch(/for\(const candidate of finalists\)\{\s*const result=evaluateStage2ConfirmationWithTuning/);
    expect(search).toMatch(/integrationSafetyIssues\(baseline,result\)/);
  });
  it("leaves the confirmation thresholds unchanged", () => {
    expect(search).toMatch(/MATERIAL_THRESHOLD_DB = 0\.25/);
    expect(search).toMatch(/P19_REGRESSION_LIMIT_DB = 0\.1/);
    expect(search).toMatch(/before\.isPrimary \? 0\.5 : 2/);
  });
  it("uses the quality track for seeds and a joint-search parent", () => {
    expect(search).toMatch(/qualitySeed/);
    expect(search).toMatch(/withQualityParent\(/);
  });
  it("measures peaks, cancellations and the installed crossover region", () => {
    expect(search).toMatch(/rspResponseProfile\(/);
    expect(search).toMatch(/responseEvidence\(/);
  });
  it("judges every Primary seat from the per-seat responses already combined", () => {
    expect(search).toMatch(/primarySeatProfiles\(combined\.combinedBySeat,/);
    // No second simulation: screening never calls the modal engine itself.
    expect(search).not.toMatch(/simulateAuthoritativeBassResponse|evaluateStage2Placement/);
  });
});

// Cancellations: a dip at the crossover (for example a delay or polarity
// mismatch between the loudspeakers and subwoofers) is as much a response
// problem as a peak, and EQ should not be asked to boost into it.
describe("cancellations and the crossover region", () => {
  const dipped = curve({ peakDb: -9, peakHz: 100 });
  const smooth = curve({ peakDb: 0 });

  it("separates a cancellation from a peak", () => {
    const dip = rspResponseProfile(dipped, ...band, 100);
    const peak = rspResponseProfile(curve({ peakDb: 7 }), ...band, 100);
    expect(dip.dipDb).toBeGreaterThan(3);
    expect(dip.peakDb).toBeLessThan(1);
    expect(peak.peakDb).toBeGreaterThan(3);
    expect(peak.dipDb).toBeLessThan(1);
    expect(dip.qualityDb).toBeGreaterThan(rspResponseProfile(smooth, ...band, 100).qualityDb + 2.5);
  });

  it("sees a crossover-region fault but not the same fault far below the crossover", () => {
    const atCrossover = rspResponseProfile(dipped, ...band, 100);
    const farBelow = rspResponseProfile(curve({ peakDb: -9, peakHz: 30 }), ...band, 100);
    expect(atCrossover.regionDb).toBeGreaterThan(3);
    expect(farBelow.regionDb).toBeLessThan(1);
  });

  const priorityMap = priority;
  const baseline = rec({ score: 4, quality: 7, perSeat: seats(3.0, 3.2, 4.0) });
  const withShape = (r, shape) => ({ ...r, ...shape, qualityRank: qualityRank({ quality: r.quality, ...shape, primaryWorst: 3.2 }) });
  const base = withShape(baseline, { dip: 7, region: 7 });

  it("retains a candidate that fills the crossover cancellation even when P20 does not improve", () => {
    const fixed = withShape(rec({ score: 4.6, quality: 1.5, perSeat: seats(3.0, 3.2, 4.0) }), { dip: 1.5, region: 1.5 });
    const consistency = Array.from({ length: 10 }, (_, i) => rec({ score: 3 + i * 0.05, quality: 7, perSeat: seats(2.8, 3.0, 3.8) }));
    const { finalists } = buildFinalistSet({
      all: [base, fixed, ...consistency], slopePairs: [[24, 24]], baselineRecord: base, priorityMap,
    });
    expect(finalists.some((c) => c.key === fixed.key)).toBe(true);
  });

  it("keeps a cancellation-led candidate when peak-led candidates would fill the quality slots", () => {
    const peaks = Array.from({ length: 4 }, (_, i) => withShape(
      rec({ score: 6 + i, quality: 2 + i * 0.1, perSeat: seats(3.0, 3.2, 4.0) }), { dip: 7, region: 7 }));
    const cancel = withShape(rec({ score: 9, quality: 6, perSeat: seats(3.0, 3.2, 4.0) }), { dip: 2, region: 6.5 });
    const picks = selectQualityShortlist([...peaks, cancel], { ...base, dip: 7, region: 7, quality: 7 }, priorityMap);
    expect(picks.length).toBe(3);
    expect(picks.some((c) => c.key === cancel.key)).toBe(true);
  });

  it("rejects fixing a peak by deepening a cancellation", () => {
    const trade = withShape(rec({ score: 4, quality: 3, perSeat: seats(3.0, 3.2, 4.0) }), { dip: 7.6, region: 3 });
    expect(selectQualityShortlist([trade], base, priorityMap)).toEqual([]);
  });

  it("prefers the shallower cancellation when worst-case quality is equal, so EQ boost is not relied on", () => {
    const deep = withShape(rec({ score: 4, quality: 3, perSeat: seats(3.0, 3.2, 4.0) }), { dip: 3, region: 3 });
    const shallow = withShape(rec({ score: 4, quality: 3, perSeat: seats(3.0, 3.2, 4.0) }), { dip: 1, region: 1 });
    expect(selectQualityShortlist([deep, shallow], base, priorityMap, 1)).toEqual([shallow]);
  });

  it("still protects every Primary seat when a cancellation is filled", () => {
    const harms = withShape(rec({ score: 4, quality: 2, perSeat: seats(3.7, 3.2, 4.0) }), { dip: 1, region: 1 });
    expect(selectQualityShortlist([harms], base, priorityMap)).toEqual([]);
  });
});

// The response is judged at the Primary listening positions too, from the per-seat
// curves already calculated. An RSP improvement must not conceal a poor Primary seat.
describe("Primary listening positions in response-quality screening", () => {
  const curves = { rsp: curve({ peakDb: 0 }), p1: curve({ peakDb: -9, peakHz: 100 }), p2: curve({ peakDb: 0 }), s1: curve({ peakDb: -12, peakHz: 100 }) };
  const ids = ["rsp", "p1", "p2", "s1"];
  const profiles = (c) => primarySeatProfiles(c, ids, priority, ...band, 100);

  it("profiles only Primary seats, never the RSP or Secondary seats", () => {
    expect(profiles(curves).map((s) => s.seatId)).toEqual(["p1", "p2"]);
  });

  it("takes the worse of the RSP and the worst Primary seat", () => {
    const rsp = rspResponseProfile(curves.rsp, ...band, 100);
    const evidence = responseEvidence(rsp, profiles(curves));
    expect(rsp.dipDb).toBeLessThan(1);
    expect(evidence.dip).toBeGreaterThan(3);
    expect(evidence.primaryQuality).toBeGreaterThan(3);
    expect(evidence.quality).toBeGreaterThanOrEqual(evidence.rspQuality);
  });

  const ev = (rspC, seatC) => responseEvidence(rspProfileOf(rspC), primarySeatProfiles(seatC, ids, priority, ...band, 100));
  const rspProfileOf = (c) => rspResponseProfile(c, ...band, 100);
  const shaped = (record, evidence) => ({ ...record, ...evidence, qualityRank: qualityRank({ quality: evidence.quality, dip: evidence.dip, region: evidence.region, primaryMean: evidence.primaryMean, primaryWorst: 3.2 }) });
  const baseEv = ev(curves.rsp, curves);
  const baseRec = shaped(rec({ score: 4, quality: 0, perSeat: seats(3.0, 3.2, 4.0) }), baseEv);

  it("does not let a cleaner RSP conceal a Primary seat that is still poor", () => {
    // RSP was already clean. Nothing changes at the Primary seat with the cancellation.
    const same = shaped(rec({ score: 4, quality: 0, perSeat: seats(3.0, 3.2, 4.0) }), ev(curve({ peakDb: 0, level: 91 }), curves));
    expect(selectQualityShortlist([same], baseRec, priority)).toEqual([]);
  });

  it("retains a candidate whose benefit is a filled cancellation at a Primary seat, with the RSP already clean", () => {
    const filled = { ...curves, p1: curve({ peakDb: -2, peakHz: 100 }) };
    const candidate = shaped(rec({ score: 4.5, quality: 0, perSeat: seats(3.0, 3.2, 4.0) }), ev(curves.rsp, filled));
    expect(candidate.quality).toBeLessThan(baseRec.quality - 2);
    expect(selectQualityShortlist([candidate], baseRec, priority)).toEqual([candidate]);
  });

  it("rejects a smoother RSP bought by deepening a Primary seat's cancellation", () => {
    const roughRspBase = shaped(rec({ score: 4, quality: 0, perSeat: seats(3.0, 3.2, 4.0) }), ev(curve({ peakDb: 6, peakHz: 100 }), curves));
    const worse = { ...curves, p2: curve({ peakDb: -9, peakHz: 100 }) };
    const candidate = shaped(rec({ score: 4, quality: 0, perSeat: seats(3.0, 3.2, 4.0) }), ev(curve({ peakDb: 0 }), worse));
    expect(selectQualityShortlist([candidate], roughRspBase, priority)).toEqual([]);
  });

  it("does not protect or reward Secondary seats through this evidence", () => {
    const secondaryWorse = { ...curves, s1: curve({ peakDb: -20, peakHz: 100 }) };
    expect(ev(curves.rsp, secondaryWorse).quality).toBeCloseTo(baseEv.quality, 6);
  });

  it("holds when baseline Primary evidence is absent, and fails if a Primary seat vanishes", () => {
    expect(primaryResponseProtectionHolds(undefined, [])).toBe(true);
    expect(primaryResponseProtectionHolds(baseEv.perSeatResponse, baseEv.perSeatResponse.slice(1))).toBe(false);
  });
});