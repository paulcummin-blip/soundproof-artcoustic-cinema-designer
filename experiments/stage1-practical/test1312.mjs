// Test 13/12 (4.5 x 6.0 x 2.4 m): practical evidence for the saved two- and four-sub finalists.
// Run: node --import ./test/_alias-register.mjs experiments/stage1-practical/test1312.mjs
import fs from "node:fs";
import path from "node:path";
import { assessPracticalEvidence } from "@/components/room/bass/bda/stage1PracticalEvidence";
import { buildRecommendationVerdict, markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { buildAssessmentSummary } from "@/components/room/bass/bda/stage1AssessmentSummary";
import { preferenceDetailLines } from "@/components/room/bass/bda/stage1PreferenceExplanation";

const dir = path.resolve("experiments/stage1-practical/results");
const load = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
const frequencies = load("room-0.json").quantities[Object.keys(load("room-0.json").quantities)[0]].finalist.qualification.curves.frequencies;
const roomDims = { widthM: 4.5, lengthM: 6, heightM: 2.4 };
const full = { s: "secondary", p: "primary" };
const r = (v, d = 1) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

const build = (quantity, file) => {
  const d = load(file);
  const q = d.q;
  const curves = { frequencies, rsp: null, seats: d.curves.map(([seatId, p, spl]) => ({ seatId, priority: full[p], spl })) };
  const qualification = {
    version: d.qs.criteriaVersion, methodVersion: "adi-m005-1", provisional: true, key: d.key, status: q.status,
    band: { startHz: 20, endHz: 120 }, anchorDb: q.anchorDb, p19: q.p19, p20: q.p20, p20Limit: { provisionalDb: 6 },
    seatResults: q.seats.map(([seatId, p, deviationDb, hz]) => ({ seatId, priority: full[p], deviationDb, hz })),
    responseQuality: { basis: "seat-vs-target", ...q.rq }, curves, failures: q.failures, worstDeviationDb: q.worst,
  };
  const finalist = { id: d.id, qualification };
  return { quantity, finalist, d, qualification };
};
const items = [build(2, "test-13-12-q2.json"), build(4, "test-13-12-q4.json")];
const mk = (withPractical) => items.map((it) => ({
  quantity: it.quantity, ready: true, evidenceKey: it.qualification.key, qualificationCurves: it.qualification.curves,
  practical: withPractical ? assessPracticalEvidence({ curves: it.qualification.curves, roomDims }) : null,
  recommendation: buildRecommendationVerdict({ recommendationStatus: it.d.status, qualificationSummary: it.d.qs }, it.finalist, it.qualification.key, true),
}));
const without = markAcousticRanking(mk(false));
const withP = markAcousticRanking(mk(true));
for (const o of withP) {
  const p = o.practical;
  console.log(`${o.quantity}-sub ${o.recommendation.status}/${o.recommendation.tier} worst ${r(o.recommendation.worstDeviationDb)} dB`
    + ` | foundation shared ${p?.foundationShared ? `${r(p.foundationShared.hz, 0)} Hz -${r(p.foundationShared.depthDb)} dB` : "none"}`
    + ` | upper shared ${p?.upperBassShared ? `${r(p.upperBassShared.hz, 0)} Hz -${r(p.upperBassShared.depthDb)} dB` : "none"}`
    + ` | seat-dep ${p?.findings.filter((x) => x.scope === "seat").map((x) => `${r(x.hz, 0)}Hz${x.opposing ? "(opp)" : ""}`).join(",") || "-"}`
    + ` | peaks ${p?.sharedPeaks.length} narrow ${p?.narrowCount}`);
}
const line = (opts) => buildAssessmentSummary(opts, []).join(" ");
console.log(`BEFORE: ${line(without)}`);
console.log(`AFTER : ${line(withP)}`);
const pref = withP[0].recommendation.simplerLayout;
console.log(`preferred ${pref?.preferredQuantity ?? "-"} (was ${without[0].recommendation.simplerLayout?.preferredQuantity ?? "-"})`);
preferenceDetailLines(pref).forEach((l) => console.log(`  ${l}`));