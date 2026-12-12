// ADI crossover shortlisting: response quality as a second screening track.
// A crossover that mainly reduces an RSP peak around 100 Hz (P19-led) must not be
// discarded before canonical confirmation merely because P20 does not improve.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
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
});