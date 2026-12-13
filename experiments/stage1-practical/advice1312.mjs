// Test 13/12: the dealer-facing ADI Design Advice and the preference record built from the saved
// two- and four-sub finalists, exactly as the app composes them (production code, unchanged inputs).
// Run: node --import ./test/_alias-register.mjs experiments/stage1-practical/advice1312.mjs
import fs from "node:fs";
import path from "node:path";
import { curvesFor, ROOM_13_12 } from "./parity1312.mjs";
import { assessPracticalEvidence } from "@/components/room/bass/bda/stage1PracticalEvidence";
import { buildRecommendationVerdict, markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { buildAssessmentSummary, conciseAssessmentLines } from "@/components/room/bass/bda/stage1AssessmentSummary";
import { preferenceDetailLines } from "@/components/room/bass/bda/stage1PreferenceExplanation";
import { QUALIFICATION_CRITERIA_VERSION } from "@/components/room/bass/stage1/stage1AcousticQualification";

const dir = path.resolve("experiments/stage1-practical/results");
const load = (q) => JSON.parse(fs.readFileSync(path.join(dir, `test-13-12-q${q}.json`), "utf8"));

export function options1312() {
  return [2, 4].map((quantity) => {
    const d = load(quantity);
    const curves = curvesFor(quantity);
    const finalist = { qualification: {
      version: QUALIFICATION_CRITERIA_VERSION, key: d.key, status: d.q.status, band: null, p19: d.q.p19, p20: d.q.p20,
      p20Limit: { provisionalDb: 6 }, seatResults: null, responseQuality: d.q.rq,
      failures: d.q.failures.map((f) => ({ ...f, text: `${f.group} P20 ${f.valueDb} dB at ${f.hz} Hz` })),
      worstDeviationDb: d.q.worst, curves,
    } };
    const result = { recommendationStatus: "not_recommended", qualificationSummary: d.qs };
    return {
      quantity, ready: true, evidenceKey: d.key, qualificationCurves: curves,
      practical: assessPracticalEvidence({ curves, roomDims: ROOM_13_12 }),
      recommendation: buildRecommendationVerdict(result, finalist, d.key, true),
    };
  });
}

if (process.argv[1].endsWith("advice1312.mjs")) {
  const opts = markAcousticRanking(options1312());
  opts.forEach((o) => console.log(`${o.quantity}-sub ${o.recommendation.status}/${o.recommendation.tier}`));
  const pref = opts[0].recommendation.simplerLayout;
  console.log("preference:", JSON.stringify(pref && { preferred: pref.preferredQuantity, earned: pref.earned, notEarned: pref.notEarned }));
  console.log("ADVICE:"); buildAssessmentSummary(opts, []).forEach((l) => console.log("  -", l));
  console.log("CONCISE:"); conciseAssessmentLines(buildAssessmentSummary(opts, [])).forEach((l) => console.log("  -", l));
}
