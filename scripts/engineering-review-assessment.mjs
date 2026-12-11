// Private Engineering Review (Phase 1): storage and request-overhead assessment.
//
// Replays real saved Stage 1 recommendation sets through the SAME presentation
// selection the dealer sees (buildStage1Recommendations), builds the archive
// payload with the production builder, passes it through the server's whitelist
// sanitiser, and reports what an archived set costs against the evidence it is
// derived from, and what each request moves.
//
// Input: a JSON array of { projectId, versionId, stage1State, roomDims,
// seatingPositions, plan?, stage2State? } exported from the application's own saved
// data (default /tmp/er_samples.json). A sample that carries `stage2State` is
// archived with its Stage 2 shortlist; samples without it are Stage 1 only and
// Stage 2 is reported as NOT MEASURED here (never assumed).
//
// Options:
//   --stage2-kb=<n>   a separately MEASURED average Stage 2 shortlist size (KB)
//                     to include in the projection. Omit it and the projection is
//                     labelled Stage 1 + electronic only.
//
// Run: node --import ./test/_alias-register.mjs scripts/engineering-review-assessment.mjs [samples.json] [--stage2-kb=7.1]
import fs from "node:fs";
import zlib from "node:zlib";
import { performance } from "node:perf_hooks";

import { buildStage1Recommendations } from "@/components/room/bass/bda/stage1RecommendationSelection";
import { buildAdiShortlist } from "@/components/room/bass/bda/adiShortlistSelection";
import { buildSeatPriorityMap } from "@/components/room/bass/stage2/stage2CanonicalEvaluation";
import { QUALIFICATION_CRITERIA_VERSION } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { buildReviewSetPayload } from "@/components/engineeringReview/buildReviewSetPayload";
import { buildElectronicSummary } from "@/components/engineeringReview/buildElectronicSummary";
import {
  sanitizeReviewPayload, sanitizeElectronicResult, buildReviewSummary,
} from "../base44/shared/engineeringReview/reviewEvidenceContract.js";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--")) || "/tmp/er_samples.json";
const stage2Arg = args.find((a) => a.startsWith("--stage2-kb="));
const stage2KbMeasured = stage2Arg ? Number(stage2Arg.split("=")[1]) : null;

const samples = JSON.parse(fs.readFileSync(file, "utf8"));
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const bytes = (v) => Buffer.byteLength(JSON.stringify(v));

const skipped = { noRoom: 0, notThreeOptions: 0 };
const rows = [];
for (const sample of samples) {
  const { stage1State, roomDims, seatingPositions, plan, stage2State } = sample;
  if (!roomDims || !stage1State) { skipped.noRoom += 1; continue; }
  const options = buildStage1Recommendations(stage1State, { roomDims, seatingPositions });
  const ready = options.filter((o) => o?.ready);
  if (ready.length !== 3) { skipped.notThreeOptions += 1; continue; }

  const buckets = [stage1State.one_sub_result, stage1State.two_sub_result, stage1State.four_sub_result].filter(Boolean);
  // Same unique-arrangement count the recommendation hook publishes.
  const candidateCount = buckets.some((r) => !Number.isFinite(Number(r.uniqueArrangementCount)))
    ? null : buckets.reduce((sum, r) => sum + Number(r.uniqueArrangementCount), 0);
  const sourceStage1 = bytes({ a: stage1State.one_sub_result, b: stage1State.two_sub_result, c: stage1State.four_sub_result });

  let stage2 = null;
  if (stage2State) {
    const shortlist = buildAdiShortlist(stage2State, buildSeatPriorityMap(seatingPositions), {
      roomDims, selectedSubModel: sample.subModel || null, subwooferBottomHeightM: sample.bottomHeightM ?? 0,
    });
    stage2 = { fingerprint: stage2State.fingerprint, model: sample.subModel || null, p14TargetKey: sample.p14TargetKey || null, options: shortlist, state: stage2State };
  }

  const t0 = performance.now();
  const payload = buildReviewSetPayload({
    projectId: sample.projectId,
    versionId: sample.versionId,
    stage1: { fingerprint: stage1State.fingerprint, candidateCount, criteriaVersion: QUALIFICATION_CRITERIA_VERSION, options },
    stage2,
    // The saved samples carry no RSP; it is two numbers (about 40 bytes) so it is
    // left out rather than invented.
    design: { roomDims, rspPosition: null, seatingPositions, subModel: sample.subModel || null, p14TargetKey: sample.p14TargetKey || null },
  });
  const buildMs = performance.now() - t0;
  if (!payload) { skipped.notThreeOptions += 1; continue; }

  const t1 = performance.now();
  const { payload: clean, bytes: archiveBytes } = sanitizeReviewPayload(payload);
  const sanitiseMs = performance.now() - t1;
  const requestBytes = bytes({ action: "capture", payload });
  const gzip = zlib.gzipSync(Buffer.from(JSON.stringify({ action: "capture", payload }))).length;

  let electronicBytes = 0;
  const electronic = buildElectronicSummary(plan);
  if (electronic) electronicBytes = bytes(sanitizeElectronicResult(electronic));

  // One listing row = the Set record without evidence (what the list request returns).
  const listing = buildReviewSummary(clean);
  const listRowBytes = bytes({
    set_key: "x".repeat(64), project_id: sample.projectId, version_id: sample.versionId, project_name: "n".repeat(40),
    client_name: "n".repeat(30), dealer_name: "n".repeat(30), version_name: "n".repeat(20), captured_at: "2026-01-01T00:00:00.000Z",
    review_status: "unreviewed", ...listing,
  });

  rows.push({
    seats: seatingPositions.length, sourceStage1, archiveBytes, requestBytes, gzip, electronicBytes,
    planBytes: plan ? bytes(plan) : 0, buildMs, sanitiseMs, listRowBytes,
    hasStage2: Boolean(stage2),
    sideAlternatives: clean.stage1.options.filter((o) => o.sideWallAlternative).length,
  });
}

const sum = (key) => rows.reduce((s, r) => s + r[key], 0);
const avg = (key) => (rows.length ? sum(key) / rows.length : 0);
const max = (key) => rows.reduce((m, r) => Math.max(m, r[key]), 0);
const withElectronic = rows.filter((r) => r.electronicBytes);
const electronicShare = rows.length ? withElectronic.length / rows.length : 0;
const electronicAvg = withElectronic.length ? withElectronic.reduce((s, r) => s + r.electronicBytes, 0) / withElectronic.length : 0;

console.log(`samples read: ${samples.length}   assessed: ${rows.length}   skipped: ${skipped.noRoom + skipped.notThreeOptions}`
  + ` (no saved room or Stage 1 result: ${skipped.noRoom}; fewer than three verified options: ${skipped.notThreeOptions})`);
console.log(`Stage 2 in the assessed samples:                     ${rows.filter((r) => r.hasStage2).length}/${rows.length}`
  + (stage2KbMeasured == null ? "  (not measured in this run)" : ""));
console.log("");
console.log("STORAGE");
console.log(`Stage 1 evidence in the working cache (per version): avg ${kb(avg("sourceStage1"))}  max ${kb(max("sourceStage1"))}`);
console.log(`Archived set, Stage 1 (per set, stored):             avg ${kb(avg("archiveBytes"))}  max ${kb(max("archiveBytes"))}`);
console.log(`Reduction vs working cache:                          ${(sum("sourceStage1") / sum("archiveBytes")).toFixed(1)}x smaller`);
console.log(`Electronic result (completed plans, ${withElectronic.length}/${rows.length}):         avg ${kb(electronicAvg)}  (saved plan avg ${kb(rows.filter((r) => r.planBytes).reduce((s, r) => s + r.planBytes, 0) / Math.max(1, rows.filter((r) => r.planBytes).length))})`);
console.log(`Side-wall alternative retained:                      ${rows.filter((r) => r.sideAlternatives > 0).length}/${rows.length} sets`);
console.log("");
console.log("REQUEST OVERHEAD");
console.log(`Capture request body (one per completed set):        avg ${kb(avg("requestBytes"))}  max ${kb(max("requestBytes"))}`);
console.log(`  same request gzipped in transit:                   avg ${kb(avg("gzip"))}  max ${kb(max("gzip"))}`);
console.log(`Listing row (list request, no evidence):             avg ${kb(avg("listRowBytes"))}  -> a 50-row page is about ${kb(avg("listRowBytes") * 50)}`);
console.log(`Detail request (one set + its evidence):             avg ${kb(avg("archiveBytes"))}  max ${kb(max("archiveBytes"))}`);
console.log("");
console.log("COMPUTE");
console.log(`Browser build time per set:                          avg ${avg("buildMs").toFixed(1)} ms  max ${max("buildMs").toFixed(1)} ms`);
console.log(`Server sanitise time per set:                        avg ${avg("sanitiseMs").toFixed(1)} ms  max ${max("sanitiseMs").toFixed(1)} ms`);
console.log("");
const perSet = (avg("archiveBytes") + (stage2KbMeasured != null ? stage2KbMeasured * 1024 : 0) + electronicShare * electronicAvg);
console.log(`Projection per set: Stage 1 ${kb(avg("archiveBytes"))}`
  + (stage2KbMeasured != null ? ` + Stage 2 ${stage2KbMeasured.toFixed(1)} KB (measured separately)` : " (Stage 2 NOT included)")
  + ` + electronic ${kb(electronicShare * electronicAvg)} weighted = ${kb(perSet)}`);
for (const n of [100, 1000, 5000]) console.log(`  ${String(n).padStart(5)} sets ≈ ${(perSet * n / 1048576).toFixed(1)} MB`);