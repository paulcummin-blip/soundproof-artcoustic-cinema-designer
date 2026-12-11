// Private Engineering Review (Phase 1): storage and request-overhead assessment.
//
// Replays real saved Stage 1 recommendation sets through the SAME presentation
// selection the dealer sees (buildStage1Recommendations), builds the archive
// payload, passes it through the server's whitelist sanitiser, and reports what
// an archived set would cost against the evidence it is derived from.
//
// Input: a JSON array of { stage1State, roomDims, seatingPositions, plan? }
// exported from the application's own saved data (default /tmp/er_samples.json).
//
// Run: node --import ./test/_alias-register.mjs scripts/engineering-review-assessment.mjs [samples.json]
import fs from "node:fs";
import zlib from "node:zlib";
import { performance } from "node:perf_hooks";

import { buildStage1Recommendations } from "@/components/room/bass/bda/stage1RecommendationSelection";
import { QUALIFICATION_CRITERIA_VERSION } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { buildReviewSetPayload } from "@/components/engineeringReview/buildReviewSetPayload";
import { buildElectronicSummary } from "@/components/engineeringReview/buildElectronicSummary";
import { sanitizeReviewPayload, sanitizeElectronicResult } from "../base44/shared/engineeringReview/reviewEvidenceContract.js";

const file = process.argv[2] || "/tmp/er_samples.json";
const samples = JSON.parse(fs.readFileSync(file, "utf8"));
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const bytes = (v) => Buffer.byteLength(JSON.stringify(v));

const rows = [];
for (const sample of samples) {
  if (!sample.roomDims) continue;
  const { stage1State, roomDims, seatingPositions, plan } = sample;
  const options = buildStage1Recommendations(stage1State, { roomDims, seatingPositions });
  const ready = options.filter((o) => o?.ready);
  if (ready.length !== 3) { rows.push({ skipped: true, reason: `${ready.length}/3 options verified` }); continue; }

  const sourceStage1 = bytes({ a: stage1State.one_sub_result, b: stage1State.two_sub_result, c: stage1State.four_sub_result });
  const t0 = performance.now();
  const payload = buildReviewSetPayload({
    projectId: sample.projectId,
    versionId: sample.versionId,
    stage1: { fingerprint: stage1State.fingerprint, candidateCount: null, criteriaVersion: QUALIFICATION_CRITERIA_VERSION, options },
    stage2: null,
    design: { roomDims, rspPosition: { x: roomDims.widthM / 2, y: roomDims.lengthM / 2 }, seatingPositions, subModel: null, p14TargetKey: null },
  });
  const buildMs = performance.now() - t0;
  const t1 = performance.now();
  const { payload: clean, bytes: archiveBytes } = sanitizeReviewPayload(payload);
  const sanitiseMs = performance.now() - t1;
  const gzip = zlib.gzipSync(Buffer.from(JSON.stringify(clean))).length;

  let electronicBytes = 0;
  const electronic = buildElectronicSummary(plan);
  if (electronic) electronicBytes = bytes(sanitizeElectronicResult(electronic));

  rows.push({
    seats: seatingPositions.length, sourceStage1, archiveBytes, gzip, electronicBytes,
    planBytes: plan ? bytes(plan) : 0, buildMs, sanitiseMs,
    sideAlternatives: clean.stage1.options.filter((o) => o.sideWallAlternative).length,
  });
}

const ok = rows.filter((r) => !r.skipped);
const sum = (key) => ok.reduce((s, r) => s + r[key], 0);
const avg = (key) => (ok.length ? sum(key) / ok.length : 0);
const max = (key) => ok.reduce((m, r) => Math.max(m, r[key]), 0);
console.log(`samples read: ${samples.length}   assessed: ${ok.length}   skipped: ${rows.length - ok.length}`);
console.log(`Stage 1 evidence in the working cache (per version): avg ${kb(avg("sourceStage1"))}  max ${kb(max("sourceStage1"))}`);
console.log(`Archived Stage 1 payload (per set):                 avg ${kb(avg("archiveBytes"))}  max ${kb(max("archiveBytes"))}`);
console.log(`  same payload gzipped (transport only):            avg ${kb(avg("gzip"))}  max ${kb(max("gzip"))}`);
console.log(`Reduction vs working cache:                          ${(sum("sourceStage1") / sum("archiveBytes")).toFixed(1)}x smaller`);
console.log(`Electronic result (where a completed plan exists):   avg ${kb(ok.filter((r) => r.electronicBytes).reduce((s, r) => s + r.electronicBytes, 0) / Math.max(1, ok.filter((r) => r.electronicBytes).length))}  (saved plan avg ${kb(ok.filter((r) => r.planBytes).reduce((s, r) => s + r.planBytes, 0) / Math.max(1, ok.filter((r) => r.planBytes).length))})`);
console.log(`Browser build time per set:                          avg ${avg("buildMs").toFixed(1)} ms  max ${max("buildMs").toFixed(1)} ms`);
console.log(`Server sanitise time per set:                        avg ${avg("sanitiseMs").toFixed(1)} ms  max ${max("sanitiseMs").toFixed(1)} ms`);
console.log(`Sets with a side-wall alternative retained:          ${ok.filter((r) => r.sideAlternatives > 0).length}/${ok.length}`);
console.log("Projection (Stage 1 + typical Stage 2 + electronic, ~+10 KB):");
for (const n of [100, 1000, 5000]) console.log(`  ${String(n).padStart(5)} sets ≈ ${((avg("archiveBytes") + 10240) * n / 1048576).toFixed(1)} MB`);