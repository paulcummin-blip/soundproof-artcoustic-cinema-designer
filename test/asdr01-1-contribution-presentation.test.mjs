// asdr01-1-contribution-presentation.test.mjs
// ------------------------------------------
// ASDR-01.1 regression protection. Two separate defects are guarded here.
//
// 1. CONTRIBUTION PRESENTATION
//    An ASDR contribution is additive:
//        multiplier × weight  +  continuous coverage credit  +  aiming credit
//    The discrete maximum (12 × weight) is the ceiling of the MULTIPLIER term
//    alone, so an earned/maximum pair compares two different scoring bases and
//    is never shown. The contribution is stated in earned points, with the
//    additive credits named on a second line only when they apply. Rounding is
//    display only: the full-precision points remain the scoring authority, and
//    no discrete maximum is ever imposed on a bonus-inclusive contribution.
//
// 2. THE RP22 SUMMARY FLOOR
//    "No lower than L2" is a MINIMUM RP22 PERFORMANCE statement: the lowest
//    assessed level in the seating category. It is not the weighted ASDR
//    scoring aggregate (best seat for every parameter except P17), and the two
//    metrics must never be substituted for one another. Every summary that
//    states a floor reduces the per-seat authority through the one shared
//    reduction, so equivalent summaries cannot disagree.
//
// The engineering evidence is the real published authority for Genesis AV
// (Osprey House), captured in test/fixtures/asdr01-1-osprey-publication.json.
// Nothing here recalculates engineering: the test consumes the same published
// authority the live application and both report summaries consume.
//
// Run: node --import ./test/_mount-loader.mjs test/asdr01-1-contribution-presentation.test.mjs

import { readFileSync } from "node:fs";
import {
  asdrContributionLines,
  formatAsdrPoints,
  formatAsdrScorecardPoints,
} from "../src/components/report/technical/asdrContributionPresentation.js";
import { summariseEngineeringResults } from "../src/components/engineering/engineeringSummaryAuthority.js";
import {
  parameterFloorLevel,
  seatScopeFloorLevel,
} from "../src/components/utils/rp22/seatScopeFloorAuthority.js";
import { buildSeatPriorityFingerprint } from "../src/components/utils/seatScopeAuthority.js";
import { getCategoryForParam } from "../src/components/report/technical/technicalParameterMeta.js";

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/asdr01-1-osprey-publication.json", import.meta.url), "utf8"),
);

let failures = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail === undefined ? "" : `  → ${JSON.stringify(detail)}`}`);
  }
}

// ── The real published contributions ─────────────────────────────────────
const p17 = fixture.as_published.contributions.find((c) => c.key === "p17");
const p1 = fixture.as_published.contributions.find((c) => c.key === "p1");

console.log("\n1. Full-precision evidence is preserved");
check("P17 earned points are 82.85714285714286 exactly", p17.earnedPoints === 82.85714285714286, p17.earnedPoints);
check("P17 coverage credit is 42.85714285714286 exactly", p17.continuousPoints === 42.85714285714286, p17.continuousPoints);
check("P17 multiplier and weight are 8 and 5", p17.multiplier === 8 && p17.effectiveWeight === 5);
check("P17 discrete maximum is 60", p17.maximumPoints === 60);
check("P17 contribution exceeds its discrete maximum (additive credits are real)", p17.earnedPoints > p17.maximumPoints);

const frozen = JSON.parse(JSON.stringify(p17));
const p17Lines = asdrContributionLines(p17);
check("presentation does not mutate the contribution", JSON.stringify(p17) === JSON.stringify(frozen));

console.log("\n2. P17 displays 83 points");
check("earned points display as 83", formatAsdrPoints(p17.earnedPoints) === "83", formatAsdrPoints(p17.earnedPoints));
check("scorecard column states 83", formatAsdrScorecardPoints(p17) === "83", formatAsdrScorecardPoints(p17));
check("line 1 states the earned contribution", p17Lines?.[0] === "ASDR · Weight 5 · Contribution 83 points", p17Lines?.[0]);

console.log("\n3. Base and additive coverage credits are presented correctly");
check("line 2 names the base score and the coverage credit",
  p17Lines?.[1] === "Base score 40 · Coverage credit +43", p17Lines?.[1]);
check("no aiming credit is shown when none applies", !/Aiming credit/.test(p17Lines?.[1] || ""));

const aimingContribution = { ...p17, aimingPoints: 2.4 };
const aimingLines = asdrContributionLines(aimingContribution);
check("an aiming credit joins the credit line",
  aimingLines?.[1] === "Base score 40 · Coverage credit +43 · Aiming credit +2", aimingLines?.[1]);

console.log("\n4. The misleading 83 / 60 presentation is removed");
for (const [label, lines] of [["P17", p17Lines], ["P1", asdrContributionLines(p1)], ["aiming", aimingLines]]) {
  const joined = (lines || []).join(" | ");
  check(`${label} states no earned/maximum pair`, !/\d\s*\/\s*\d/.test(joined), joined);
  check(`${label} never states the discrete maximum`, !/\b60\b/.test(joined), joined);
}
check("the discrete maximum is not imposed on the displayed points", formatAsdrScorecardPoints(p17) !== "60");

console.log("\n5. Parameters without additive credits state one line");
const p1Lines = asdrContributionLines(p1);
check("P1 states exactly one line", p1Lines?.length === 1, p1Lines);
check("P1 states 48 points", p1Lines?.[0] === "ASDR · Weight 6 · Contribution 48 points", p1Lines?.[0]);

const roomContribution = { key: "screen", scope: "room", mode: "recommended", multiplier: 4, effectiveWeight: 3, earnedPoints: 12, maximumPoints: 36 };
const roomLines = asdrContributionLines(roomContribution);
check("a recommended room contribution is labelled and stated once",
  roomLines?.length === 1 && roomLines[0] === "ASDR · Recommended · Weight 3 · Contribution 12 points", roomLines);

// ── The published summary, through the one summary boundary ──────────────
const seats = fixture.seat_priority_fingerprint.split("|").map((pair) => {
  const [id, priority] = pair.split(":");
  return { id, priority };
});
const authority = {
  parameters: fixture.parameter_authority,
  seatIds: fixture.scopes.project,
};
const summary = summariseEngineeringResults({
  designRatingAuthority: authority,
  seats,
  seatHudById: {},
  roomResultsByParameter: {},
  perSeatRp23: {},
});

console.log("\n6. Design Performance Index and seat identity are unchanged");
check("Primary DPI remains 117", summary?.primary?.designPerformanceIndex === 117, summary?.primary?.designPerformanceIndex);
check("Secondary DPI remains 111", summary?.secondary?.designPerformanceIndex === 111, summary?.secondary?.designPerformanceIndex);
check("Project DPI remains 117", summary?.project?.designPerformanceIndex === 117, summary?.project?.designPerformanceIndex);
check("Primary and Secondary scopes are unchanged",
  JSON.stringify(summary?.primary?.seatIds) === JSON.stringify(fixture.scopes.primary)
  && JSON.stringify(summary?.secondary?.seatIds) === JSON.stringify(fixture.scopes.secondary));
check("the seat-priority fingerprint is unchanged",
  buildSeatPriorityFingerprint(seats) === fixture.seat_priority_fingerprint,
  buildSeatPriorityFingerprint(seats));

const recordedP1 = fixture.parameter_authority.p1.seats;
check("every seat's P1 grade is unchanged",
  Object.entries(recordedP1).every(([seatId, seat]) => seat.level === (recordedP1[seatId]?.level)));

console.log("\n7. Osprey House: the secondary Spatial Resolution floor is L1, not L2");
const secondarySpatial = (summary?.secondary?.categories || [])
  .find((category) => category.label === "Spatial Resolution");
check("the secondary Spatial Resolution floor is L1", secondarySpatial?.floorLevel === "L1", secondarySpatial?.floorLevel);
check("the previous publication stated L2 (the defect being corrected)",
  fixture.as_published.category_floors.secondary["Spatial Resolution"] === "L2",
  fixture.as_published.category_floors.secondary["Spatial Resolution"]);
check("the two lowest secondary seats are genuinely L1",
  fixture.scopes.secondary.filter((id) => recordedP1[id]?.level === "L1").length === 2);
check("the secondary P1 floor is L1", parameterFloorLevel(fixture.parameter_authority.p1, fixture.scopes.secondary) === "L1");

console.log("\n8. The primary category is limited by P5, not by P1");
check("the primary P1 floor is L3", parameterFloorLevel(fixture.parameter_authority.p1, fixture.scopes.primary) === "L3");
const primarySpatial = (summary?.primary?.categories || [])
  .find((category) => category.label === "Spatial Resolution");
check("the primary Spatial Resolution floor is L1", primarySpatial?.floorLevel === "L1", primarySpatial?.floorLevel);
check("P5 is named as a limiting parameter",
  (primarySpatial?.limitingParams || []).some((parameter) => parameter.key === "p5"),
  (primarySpatial?.limitingParams || []).map((parameter) => parameter.key));

console.log("\n9. Minimum RP22 performance is not the weighted ASDR score");
const secondaryP1Contribution = (summary?.designRating?.scopedRatings?.secondary?.contributions || [])
  .find((contribution) => contribution.key === "p1");
check("P1's scoring aggregation is the best assessed seat (L3)",
  secondaryP1Contribution?.resultLevel === "L3", secondaryP1Contribution?.resultLevel);
check("P1's floor is the worst assessed seat (L1)",
  summary?.parameterSummaries?.secondary?.p1?.level === "L1", summary?.parameterSummaries?.secondary?.p1?.level);
check("the floor and the scoring aggregation are different metrics",
  secondaryP1Contribution?.resultLevel !== summary?.parameterSummaries?.secondary?.p1?.level);

console.log("\n10. Equivalent summaries agree with the authoritative evidence");
const RANK = { FAIL: 0, L1: 1, L2: 2, L3: 3, L4: 4 };
for (const scope of ["primary", "secondary", "project"]) {
  for (const category of summary?.[scope]?.categories || []) {
    if (category.isScreen || !category.floorLevel) continue;
    const members = Object.entries(summary?.parameterSummaries?.[scope] || {})
      .filter(([key, entry]) => entry?.scope === "seat"
        && entry?.level
        && getCategoryForParam(Number(String(key).replace(/^p/, ""))) === category.label)
      .map(([, entry]) => entry.level);
    if (members.length === 0) continue;
    const lowest = members.reduce((worst, level) => (RANK[level] < RANK[worst] ? level : worst), members[0]);
    check(`${scope} · ${category.label}: the category floor is the lowest assessed parameter level`,
      category.floorLevel === lowest, { floor: category.floorLevel, lowest });
    check(`${scope} · ${category.label}: every limiting parameter states the category floor`,
      (category.limitingParams || []).every((parameter) => parameter.level === category.floorLevel));
  }
}

const seatScopeFloor = seatScopeFloorLevel(fixture.parameter_authority.p1, fixture.scopes.secondary);
check("the shared reduction is the one both summaries use",
  seatScopeFloor === summary?.parameterSummaries?.secondary?.p1?.level, seatScopeFloor);

console.log(`\n${failures === 0 ? "ALL ASDR-01.1 REGRESSIONS PASS" : `${failures} assertion(s) failed`}\n`);
process.exit(failures === 0 ? 0 : 1);