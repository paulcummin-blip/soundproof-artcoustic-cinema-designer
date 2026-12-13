// Practical placement judgement (adi-practical-2), evaluated OFFLINE against the frozen Stage 1
// evidence collected by collect.mjs (production engine, unchanged). Prints, per room and
// quantity, what the practical evidence recognises (consistency, shared and seat-dependent
// depressions, broad cancellations with their seats), the strengths and concerns of each more
// complex arrangement against the simplest, and the resulting preference with and without the
// practical judgement, plus the cost of the judgement itself.
//
// Run: node --import ./test/_alias-register.mjs experiments/stage1-practical/report.mjs [roomIndexes] [detail]
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";

import { ROOMS } from "../../test/fixtures/primaryLedBenchmark.mjs";
import { assessPracticalEvidence } from "@/components/room/bass/bda/stage1PracticalEvidence";
import { describePracticalDifferences } from "@/components/room/bass/bda/stage1PracticalJudgement";
import { MEANINGFUL_IMPROVEMENT_DB } from "@/components/room/bass/bda/stage1SimplerLayoutPreference";
import { buildRecommendationVerdict, markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { buildAssessmentSummary } from "@/components/room/bass/bda/stage1AssessmentSummary";
import { preferenceDetailLines } from "@/components/room/bass/bda/stage1PreferenceExplanation";

const dir = path.resolve("experiments/stage1-practical/results");
const r = (v, d = 1) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const only = process.argv[2] && process.argv[2] !== "all" ? process.argv[2].split(",").map(Number) : null;
const files = fs.readdirSync(dir).filter((f) => /^room-\d+\.json$/.test(f)).sort();
let judgementMs = 0;
let judgementCalls = 0;
const at = (d) => (d ? `${r(d.hz, 0)} Hz -${r(d.depthDb)} dB` : "none");

for (const file of files) {
  const rec = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  if (only && !only.includes(rec.index)) continue;
  const room = ROOMS[rec.index];
  console.log(`\n=== ${rec.name} (${room.roomDims.widthM}x${room.roomDims.lengthM}x${room.roomDims.heightM} m) ===`);
  const build = (withPractical) => Object.entries(rec.quantities).map(([q, v]) => {
    const f = v.finalist;
    const key = f.qualification.key;
    const t0 = performance.now();
    const practical = withPractical ? assessPracticalEvidence({ curves: f.qualification.curves, roomDims: room.roomDims }) : null;
    if (withPractical) { judgementMs += performance.now() - t0; judgementCalls += 1; }
    return {
      quantity: Number(q), ready: true, evidenceKey: key, qualificationCurves: f.qualification.curves,
      practical,
      recommendation: buildRecommendationVerdict({ recommendationStatus: v.recommendationStatus, qualificationSummary: v.qualificationSummary }, f, key, true),
    };
  });
  const without = markAcousticRanking(build(false));
  const withP = markAcousticRanking(build(true));
  for (const o of withP) {
    const p = o.practical;
    const c = p?.consistency.occupied;
    console.log(`  ${o.quantity}-sub ${o.recommendation.status}/${o.recommendation.tier} worst ${r(o.recommendation.worstDeviationDb)} dB`
      + ` | LF spread mean ${r(c?.meanDb)} worst ${r(c?.maxDb)} dB (${p?.occupiedCount} seats)`
      + ` | shared foundation ${at(p?.foundationShared)} upper ${at(p?.upperBassShared)}`
      + ` | broad cancellations ${p?.findings.map((x) => `${r(x.hz, 0)}Hz -${r(x.depthDb)}dB ${x.scope}${x.seatIds.length ? ` [${x.seatIds.map((s) => s.replace("seat-", "")).join(",")}]` : ""}`).join("; ") || "none"}`
      + ` | peaks ${p?.sharedPeaks.length} narrow ${p?.narrowCount}`);
  }
  const base = withP[0];
  for (const o of withP.slice(1)) {
    const d = describePracticalDifferences(base.practical, o.practical, MEANINGFUL_IMPROVEMENT_DB);
    if (!d) continue;
    const list = (a) => a.map((s) => `${s.label} ${r(s.deltaDb)} dB${s.hz ? ` @${r(s.hz, 0)}Hz` : ""}`).join("; ") || "none";
    console.log(`  ${o.quantity}-sub vs ${base.quantity}-sub  STRENGTHS: ${list(d.strengths)}`);
    console.log(`  ${" ".repeat(String(o.quantity).length + 4)}vs ${" ".repeat(String(base.quantity).length + 4)}  CONCERNS : ${list(d.concerns)}`);
  }
  const line = (opts) => buildAssessmentSummary(opts, []).join(" ");
  console.log(`  BEFORE: ${line(without)}`);
  console.log(`  AFTER : ${line(withP)}`);
  const pref = withP[0].recommendation.simplerLayout;
  console.log(`  preferred ${pref?.preferredQuantity ?? "-"} (was ${without[0].recommendation.simplerLayout?.preferredQuantity ?? "-"})`);
  if (process.argv[3] === "detail") preferenceDetailLines(pref).forEach((l) => console.log(`    ${l}`));
  const tiers = (o) => o.map((x) => `${x.quantity}:${x.recommendation.status}/${x.recommendation.tier}`).join(" ");
  console.log(`  tiers unchanged: ${tiers(without) === tiers(withP)} (${tiers(withP)})`);
}
console.log(`\npractical evidence: ${judgementCalls} arrangements, ${r(judgementMs, 1)} ms total, ${r(judgementMs / Math.max(1, judgementCalls), 2)} ms each`);