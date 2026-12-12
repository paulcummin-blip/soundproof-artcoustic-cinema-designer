// Engineering Review: automatic evidence capture from the normal engineering workflow.
//
// Exercises the REAL capture-timing rules, the REAL payload builder and the REAL
// backend service (in-memory store), end to end:
//   * only COMPLETED assessments are captured (Stage 1 provisional, Stage 1 + 2 formal)
//   * the same unchanged design is never captured twice; a changed design is distinct
//   * a failing archive never throws into the designer's workflow
//
// Run: node --import ./test/_alias-register.mjs --test test/engineering-review-auto-capture.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { QUALIFICATION_CRITERIA_VERSION } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { buildRecommendationVerdict, markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { buildReviewSetPayload } from "@/components/engineeringReview/buildReviewSetPayload";
import { resolveCapturePlan } from "@/components/engineeringReview/reviewCapturePlan";
import { sendReviewCapture, sendElectronicResult } from "@/components/engineeringReview/reviewCaptureClient";
import { ledgerHas, ledgerKey, ledgerRemember, resetLedgerForTests, LEDGER_MAX_ENTRIES } from "@/components/engineeringReview/reviewCaptureLedger";
import { performEngineeringReviewOperation } from "../base44/shared/engineeringReview/reviewService.js";

const PROJECT = "6b1b2e7e975044869db47f3b";
const VERSION = "6b1b2e8b45a3e2f5c91a6722";
const ACCESS = { allowed: true, isMasterAdmin: false, capabilities: { soundProof: true }, user: { account_id: "acct-A" } };
const SESSION = { id: "u1", email: "owner@example.com" };

const qual = (p19, primary, secondary) => ({
  version: QUALIFICATION_CRITERIA_VERSION, key: "k", status: "qualifies", worstDeviationDb: Math.max(p19, primary, secondary),
  band: { startHz: 20, endHz: 120 }, p19: { deviationDb: p19, hz: 60, level: 1 },
  p20: { primary: { worstDb: primary, worstHz: 70 }, secondary: { worstDb: secondary, worstHz: 100 } },
  p20Limit: { provisionalDb: 6 }, failures: [],
});
// The real evidence key is JSON [fingerprint base, quantity, finalist id, sources].
const option = (quantity, q, base) => ({
  quantity, ready: true, finalistId: `f${quantity}`, familyId: "front-pair", familyLabel: "Front wall",
  evidenceKey: JSON.stringify([base, quantity, `f${quantity}`, quantity]),
  coordinates: [{ x: 1, y: 0.2, placement: "front" }], screening: null,
  recommendation: buildRecommendationVerdict({ recommendationStatus: "recommended" }, { qualification: q }, "k", true),
});
const stage1Options = (shift = 0, base = "geo1") => markAcousticRanking([
  option(1, qual(3 + shift, 3, 3), base), option(2, qual(2 + shift, 2, 2), base), option(4, qual(1.5 + shift, 1.5, 1.5), base),
]);
const stage2Options = [{ quantity: 2, finalistId: "f2", coordinates: [{ x: 1, y: 0.2, placement: "front" }], model: "SUB3-12", valid: true }];

const recFor = (over = {}) => ({
  stage1Status: "complete", stage1Fingerprint: "geo1|rec:1,2,4", stage1Options: stage1Options(), stage1CandidateCount: 90,
  status: "complete", isCurrent: true, stage2Fingerprint: "s2-a", options: stage2Options,
  stage2Review: { state: {}, model: "SUB3-12", p14TargetKey: "t1", amplifierPowerPerSubW: 1000 }, ...over,
});
const plan = (rec, recommendationSettled = true) => resolveCapturePlan({ projectId: PROJECT, versionId: VERSION, rec, recommendationSettled });

test("only completed assessments are captured: Stage 1 provisional, or Stage 1 + formal Stage 2", () => {
  assert.equal(plan(recFor()).kind, "stage2");
  assert.equal(plan(recFor({ status: "awaiting-prerequisites", isCurrent: false, stage2Fingerprint: null, stage2Review: null })).kind, "stage1");
  // Intermediate or incomplete states never reach the archive.
  for (const over of [
    { stage1Status: "discovering" }, { stage1Status: "incomplete" }, { stage1Status: "error" },
    { status: "evaluating", isCurrent: false }, { status: "error" }, { status: "unavailable" },
    { isCurrent: false }, { stage2Review: null },
    { stage1Options: stage1Options().slice(0, 2) }, { stage1Fingerprint: null },
  ]) assert.equal(plan(recFor(over)), null, JSON.stringify(Object.keys(over)));
  assert.equal(resolveCapturePlan({ projectId: null, versionId: VERSION, rec: recFor(), recommendationSettled: true }), null);
  assert.equal(plan(null), null);
});

test("Stage 1 and Stage 2 stay distinct identities, built from the existing engineering fingerprints", () => {
  const s1 = plan(recFor({ status: "awaiting-prerequisites", isCurrent: false, stage2Fingerprint: null, stage2Review: null }));
  const s2 = plan(recFor());
  assert.notEqual(s1.key, s2.key);
  assert.equal(plan(recFor()).key, s2.key, "the same unchanged design has the same identity");
  assert.notEqual(plan(recFor({ stage2Fingerprint: "s2-b" })).key, s2.key, "a new product or target is distinct");
  assert.notEqual(plan(recFor({ stage1Fingerprint: "geo2|rec:1,2,4" })).key, s2.key, "new geometry is distinct");
});

test("the presented options settle before capture: a short pause once Primary-led is final, a longer one otherwise", () => {
  assert.equal(plan(recFor(), true).delayMs, 3000);
  assert.ok(plan(recFor(), false).delayMs > plan(recFor(), true).delayMs);
});

test("the ledger stops the same unchanged design being sent again, and stays bounded", () => {
  resetLedgerForTests();
  const key = ledgerKey(plan(recFor()).key);
  assert.equal(ledgerHas(key), false);
  ledgerRemember(key, "a".repeat(64));
  assert.equal(ledgerHas(key), true);
  for (let i = 0; i < LEDGER_MAX_ENTRIES + 20; i += 1) ledgerRemember(`k${i}`);
  assert.equal(ledgerHas(key), false, "oldest entries are dropped");
  assert.equal(ledgerHas(`k${LEDGER_MAX_ENTRIES + 19}`), true);
});

// ── In-memory archive, running the REAL backend service ──────────────────────
function archive() {
  const tables = { Project: [{ id: PROJECT, account_id: "acct-A", name: "Internal test project" }],
    ProjectVersion: [{ id: VERSION, project_id: PROJECT, version_name: "Design 1" }], EngineeringReviewSet: [], EngineeringReviewEvidence: [] };
  let seq = 0;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const entity = (name) => ({
    async filter(query = {}, options) {
      const rows = tables[name].filter((row) => Object.entries(query).every(([k, v]) => row[k] === v));
      return options ? { items: clone(rows), has_more: false } : clone(rows);
    },
    async count() { return tables[name].length; },
    async create(data) { const row = { ...clone(data), id: String(++seq).padStart(24, "0"), created_date: new Date(1e12 + seq).toISOString() }; tables[name].push(row); return clone(row); },
    async update(id, patch) { Object.assign(tables[name].find((r) => r.id === id), clone(patch)); return {}; },
    async delete(id) { tables[name] = tables[name].filter((r) => r.id !== id); return {}; },
  });
  const service = { entities: Object.fromEntries(Object.keys(tables).map((n) => [n, entity(n)])) };
  const invoke = async (body) => {
    const out = await performEngineeringReviewOperation(service, { access: ACCESS, session: SESSION, body });
    if (out.status >= 400) throw Object.assign(new Error("request failed"), { response: { status: out.status } });
    return { data: out.body };
  };
  return { tables, invoke };
}

const design = { roomDims: { widthM: 4, lengthM: 6, heightM: 2.4 }, rspPosition: { x: 2, y: 3 },
  seatingPositions: [{ id: "a", x: 2, y: 3, priority: "primary" }, { id: "b", x: 2, y: 4.5, priority: "secondary" }] };
const payloadOf = (rec) => buildReviewSetPayload({
  projectId: PROJECT, versionId: VERSION,
  stage1: { fingerprint: rec.stage1Fingerprint, candidateCount: rec.stage1CandidateCount, criteriaVersion: QUALIFICATION_CRITERIA_VERSION, options: rec.stage1Options },
  stage2: rec.stage2Review && rec.status === "complete"
    ? { fingerprint: rec.stage2Fingerprint, model: rec.stage2Review.model, p14TargetKey: rec.stage2Review.p14TargetKey, options: rec.options, state: rec.stage2Review.state } : null,
  design: { ...design, subModel: rec.stage2Review?.model ?? null, p14TargetKey: rec.stage2Review?.p14TargetKey ?? null, amplifierPowerPerSubW: rec.stage2Review?.amplifierPowerPerSubW ?? null },
});

test("a completed assessment is archived with its evidence; the same design again creates no duplicate", async () => {
  const { tables, invoke } = archive();
  const first = await sendReviewCapture(payloadOf(recFor()), invoke);
  assert.equal(first.done, true);
  assert.equal(first.result, "created");
  assert.match(first.setKey, /^[a-f0-9]{64}$/);
  const [set] = tables.EngineeringReviewSet;
  assert.equal(set.has_stage2, true, "the formal Stage 2 result is kept");
  const evidence = tables.EngineeringReviewEvidence[0].evidence;
  assert.equal(evidence.stage1.criteria_version, QUALIFICATION_CRITERIA_VERSION, "methodology version kept");
  assert.equal(evidence.stage1.options.length, 3);
  assert.deepEqual(evidence.design.room, { widthM: 4, lengthM: 6, heightM: 2.4 });
  assert.equal(evidence.design.seats.length, 2, "seating kept");

  // Reopening the unchanged design: even if the request is sent, the archive does not duplicate.
  const again = await sendReviewCapture(payloadOf(recFor()), invoke);
  assert.equal(again.result, "exists");
  assert.equal(again.setKey, first.setKey);
  assert.equal(tables.EngineeringReviewSet.length, 1);
  assert.equal(tables.EngineeringReviewEvidence.length, 1);
});

test("a genuinely changed, completed design creates distinct evidence; Stage 1 stays distinct from Stage 2", async () => {
  const { tables, invoke } = archive();
  const stage1Only = recFor({ status: "awaiting-prerequisites", isCurrent: false, stage2Fingerprint: null, stage2Review: null });
  const a = await sendReviewCapture(payloadOf(stage1Only), invoke);
  const b = await sendReviewCapture(payloadOf(recFor()), invoke);
  const c = await sendReviewCapture(payloadOf(recFor({ stage1Fingerprint: "geo2|rec:1,2,4", stage1Options: stage1Options(1, "geo2") })), invoke);
  assert.equal(new Set([a.setKey, b.setKey, c.setKey]).size, 3);
  assert.equal(tables.EngineeringReviewSet.length, 3);
  assert.deepEqual(tables.EngineeringReviewSet.map((s) => s.has_stage2), [false, true, true], "provisional and formal are kept apart");
});

test("an electronic optimisation result attaches to its set once", async () => {
  const { tables, invoke } = archive();
  const { setKey } = await sendReviewCapture(payloadOf(recFor()), invoke);
  const result = { plan_key: "fp#2026-12-12T10:00:00Z", saved_at: "2026-12-12T10:00:00Z", outcome: "improved", baseline: null, calibration: { decision: "apply" }, applied_levers: [] };
  assert.equal((await sendElectronicResult(setKey, result, invoke)).result, "attached");
  assert.equal((await sendElectronicResult(setKey, result, invoke)).result, "exists");
  assert.equal(tables.EngineeringReviewEvidence[0].electronic_results.length, 1);
  assert.equal(tables.EngineeringReviewSet[0].has_electronic, true);
});

test("archive failure never throws into the workflow: transient errors can retry, refusals are final", async () => {
  const payload = payloadOf(recFor());
  const failing = (error) => async () => { throw error; };
  assert.deepEqual(await sendReviewCapture(payload, failing(new Error("Network Error"))), { done: false });
  assert.deepEqual(await sendReviewCapture(payload, failing(Object.assign(new Error("x"), { response: { status: 500 } }))), { done: false });
  assert.deepEqual(await sendReviewCapture(payload, failing(Object.assign(new Error("x"), { response: { status: 401 } }))), { done: false });
  assert.equal((await sendReviewCapture(payload, failing(Object.assign(new Error("x"), { response: { status: 403 } })))).done, true, "a shared recipient is never retried");
  assert.equal((await sendReviewCapture(payload, async () => ({ data: { unexpected: true } }))).done, false);
  assert.equal((await sendReviewCapture(payload, async () => undefined)).done, false);
  assert.equal((await sendElectronicResult("x", {}, failing(new TypeError("boom")))).done, false);
});

test("the capture is wired once, asynchronous, and cannot block saving, navigation or collaboration", () => {
  const read = (p) => fs.readFileSync(p, "utf8");
  const runner = read("src/components/room/bass/bda/EvaluatedRecommendationBackgroundRunner.jsx");
  assert.equal((runner.match(/useEngineeringReviewCapture\(/g) || []).length, 1);
  const hook = read("src/components/engineeringReview/useEngineeringReviewCapture.js");
  assert.match(hook, /setTimeout\(/, "deferred, not on the calculation path");
  assert.doesNotMatch(hook, /await /, "no awaited call inside the hook");
  assert.doesNotMatch(hook, /InvokeLLM|aiGateway|entities\./, "no AI call and no direct entity request from the browser");
  const source = `${hook}${read("src/components/engineeringReview/reviewCapturePlan.js")}${read("src/components/engineeringReview/reviewCaptureClient.js")}`;
  assert.doesNotMatch(source, /setInterval|computeStage|evaluate\(|runStage|schedule\(/, "nothing is recalculated and nothing polls");
  // The hook never touches the design save path.
  assert.doesNotMatch(hook, /saveDesign|autosave|updateMe|Project\.update|ProjectVersion/);
});