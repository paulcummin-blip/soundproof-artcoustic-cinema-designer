// Private Engineering Review (Phase 1): backend access, integrity, deduplication,
// retention and cost. Runs the REAL service module against an in-memory store that
// counts every record operation.
//
// Run: node --test test/engineering-review-service.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { performEngineeringReviewOperation } from "../base44/shared/engineeringReview/reviewService.js";
import { REVIEW_LIMITS, sanitizeReviewPayload } from "../base44/shared/engineeringReview/reviewEvidenceContract.js";

const PROJECT = "6b1b2e7e975044869db47f3b";
const VERSION = "6b1b2e8b45a3e2f5c91a6722";
const OTHER_PROJECT = "6b1ad7220a5651560700702f";

const ADMIN = { allowed: true, isMasterAdmin: true, capabilities: { soundProof: true }, user: { account_id: null } };
const dealer = (accountId) => ({ allowed: true, isMasterAdmin: false, capabilities: { soundProof: true }, user: { account_id: accountId } });
const NO_SOUND_PROOF = { allowed: true, isMasterAdmin: false, capabilities: { soundProof: false }, user: { account_id: "acct-A" } };
const DENIED = { allowed: false, reason: "MEMBERSHIP_SUSPENDED" };
const SESSION = { id: "u1", email: "owner@example.com" };

const REVIEW_ENTITIES = ["EngineeringReviewSet", "EngineeringReviewEvidence"];

function createService({ clock = Date.parse("2026-12-11T09:00:00Z") } = {}) {
  const tables = { Project: [], ProjectVersion: [], EngineeringReviewSet: [], EngineeringReviewEvidence: [] };
  const calls = { read: 0, write: 0, review: 0, log: [] };
  let seq = 0;
  let tick = clock;
  const iso = () => new Date((tick += 1000)).toISOString();
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const hex24 = (n) => String(n).padStart(24, "0");
  const note = (kind, name, op) => {
    calls[kind] += 1;
    if (REVIEW_ENTITIES.includes(name)) calls.review += 1;
    calls.log.push(`${name}.${op}`);
  };
  const entity = (name) => ({
    async filter(query = {}, options) {
      note("read", name, "filter");
      await Promise.resolve();
      let rows = tables[name].filter((row) => Object.entries(query).every(([k, v]) => row[k] === v));
      const sort = options?.sort;
      if (sort) {
        const key = sort.replace(/^-/, "");
        rows = [...rows].sort((a, b) => String(a[key]).localeCompare(String(b[key])) * (sort.startsWith("-") ? -1 : 1));
      }
      if (options?.limit) rows = rows.slice(0, options.limit);
      return options ? { items: clone(rows), has_more: false, next_cursor: null } : clone(rows);
    },
    async count(query = {}) {
      note("read", name, "count");
      return tables[name].filter((row) => Object.entries(query).every(([k, v]) => row[k] === v)).length;
    },
    async create(data) {
      note("write", name, "create");
      await Promise.resolve();
      const row = { ...clone(data), id: hex24((seq += 1)), created_date: iso(), updated_date: iso() };
      tables[name].push(row);
      return clone(row);
    },
    async update(id, patch) {
      note("write", name, "update");
      const row = tables[name].find((r) => r.id === id);
      if (!row) throw Object.assign(new Error("missing"), { status: 404 });
      Object.assign(row, clone(patch), { updated_date: iso() });
      return clone(row);
    },
    async delete(id) {
      note("write", name, "delete");
      tables[name] = tables[name].filter((r) => r.id !== id);
      return { ok: true };
    },
  });
  const entities = Object.fromEntries(Object.keys(tables).map((name) => [name, entity(name)]));
  tables.Project.push({ id: PROJECT, account_id: "acct-A", name: "Cinema A", client_name: "Client A", dealer_name: "Dealer A" });
  tables.ProjectVersion.push({ id: VERSION, project_id: PROJECT, version_name: "Design 1" });
  tables.Project.push({ id: OTHER_PROJECT, account_id: "acct-B", name: "Cinema B" });
  return {
    service: { entities }, tables, calls,
    now: () => new Date((tick += 1000)),
    resetCalls() { calls.read = 0; calls.write = 0; calls.review = 0; calls.log.length = 0; },
  };
}

function payloadFor({ base = "fp1234", stage2 = null, project = PROJECT, version = VERSION, extra = {} } = {}) {
  const freqs = [20, 40, 80, 120];
  const option = (q) => ({
    quantity: q, finalistId: `f${q}`, familyId: "front-pair", familyLabel: "Front wall",
    coordinates: [{ x: 1, y: 0.2, placement: "front" }],
    evidenceKey: JSON.stringify([base, q, `f${q}`, q]),
    placementKind: "practical",
    screening: { rspDeviationDb: 1.2 },
    qualificationCurves: {
      frequencies: freqs, rsp: [0, 1, 0, -1],
      seats: [
        { seatId: "seat-r1-c1", priority: "primary", spl: [0, 1, 0, -1] },
        { seatId: "seat-r1-c2", priority: "secondary", spl: [0, 2, 0, -2] },
      ],
    },
    qualificationFailures: [],
    recommendation: { status: q === 1 ? "not_recommended" : "recommended", tier: q === 1 ? "less_suitable" : "recommended", worstDeviationDb: 2 },
    ...extra,
  });
  return {
    schema: 1, project_id: project, version_id: version,
    stage1: { fingerprint: `${base}|rec:1,2,4`, candidate_count: 120, criteria_version: "x", options: [option(1), option(2), option(4)] },
    stage2: stage2 ? { fingerprint: stage2, model: "SUB3-12", p14_target_key: "t", options: [] } : null,
    design: {
      room: { widthM: 4, lengthM: 6, heightM: 2.4 }, rsp: { x: 2, y: 3 },
      seats: [
        { id: "seat-r1-c1", x: 1, y: 3, z: 1, rowNumber: 1, priority: "primary" },
        { id: "seat-r1-c2", x: 3, y: 3, z: 1, rowNumber: 1, priority: "secondary" },
      ],
      sub_model: null, p14_target_key: null, amplifier_power_per_sub_w: null,
    },
  };
}

const run = (env, access, body, session = SESSION) =>
  performEngineeringReviewOperation(env.service, { access, session, body, now: env.now });
const capture = (env, payload, access = dealer("acct-A")) => run(env, access, { action: "capture", payload });
const setKeyOf = async (env, payload) => (await capture(env, payload)).body.set_key;

// ── Access restrictions ────────────────────────────────────────────────────

test("an anonymous call is refused and touches nothing", async () => {
  const env = createService();
  for (const action of ["capture", "list", "get", "annotate", "attach_electronic"]) {
    const result = await performEngineeringReviewOperation(env.service, { access: null, session: null, body: { action } });
    assert.equal(result.status, 401, action);
  }
  assert.equal(env.calls.read + env.calls.write, 0);
});

test("a dealer, a restricted login and a denied login cannot list, read or annotate, and no record is read", async () => {
  const env = createService();
  const key = await setKeyOf(env, payloadFor());
  env.resetCalls();
  for (const access of [dealer("acct-A"), NO_SOUND_PROOF, DENIED, { ...ADMIN, isMasterAdmin: false }, { ...ADMIN, allowed: false }]) {
    for (const body of [{ action: "list" }, { action: "get", set_key: key }, { action: "annotate", set_key: key, target: "set", status: "accepted", note: "x" }]) {
      const result = await run(env, access, body);
      assert.equal(result.status, 403, `${body.action} for ${JSON.stringify(access).slice(0, 40)}`);
      assert.deepEqual(Object.keys(result.body), ["error"], "a refusal reveals nothing");
    }
  }
  assert.equal(env.calls.read + env.calls.write, 0, "refused before any record was read or written");
});

test("a login without Sound Proof access, or from another account, cannot capture", async () => {
  const env = createService();
  assert.equal((await capture(env, payloadFor(), NO_SOUND_PROOF)).status, 403);
  assert.equal((await capture(env, payloadFor(), DENIED)).status, 403);
  assert.equal((await capture(env, payloadFor(), dealer("acct-B"))).status, 403, "another account's dealer");
  assert.equal((await capture(env, payloadFor(), dealer(""))).status, 403, "a login with no account");
  assert.equal(env.tables.EngineeringReviewSet.length + env.tables.EngineeringReviewEvidence.length, 0, "nothing stored");
});

test("ownership comes from the stored project, never the payload; unknown project or version is 404", async () => {
  const env = createService();
  assert.equal((await capture(env, payloadFor({ project: OTHER_PROJECT, version: VERSION }))).status, 403, "acct-A dealer, acct-B project");
  assert.equal((await capture(env, payloadFor({ project: "6b0000000000000000000000" }))).status, 404);
  assert.equal((await capture(env, payloadFor({ version: "6b0000000000000000000000" }))).status, 404);
  assert.equal(env.tables.EngineeringReviewSet.length, 0);
});

test("the platform administrator can capture any project and is stamped from the stored project", async () => {
  const env = createService();
  const result = await capture(env, payloadFor(), ADMIN);
  assert.equal(result.body.result, "created");
  const [set] = env.tables.EngineeringReviewSet;
  assert.equal(set.account_id, "acct-A");
  assert.equal(set.project_name, "Cinema A");
  assert.equal(set.dealer_name, "Dealer A");
  assert.equal(set.version_name, "Design 1");
});

test("an unknown action is refused", async () => {
  const env = createService();
  assert.equal((await run(env, ADMIN, { action: "delete_all" })).status, 400);
  assert.equal((await run(env, ADMIN, {})).status, 400);
});

test("the review entities are service-only for every operation", () => {
  for (const name of REVIEW_ENTITIES) {
    const schema = JSON.parse(fs.readFileSync(new URL(`../base44/entities/${name}.jsonc`, import.meta.url), "utf8"));
    for (const op of ["read", "create", "update", "delete"]) {
      assert.equal(schema.rls?.[op]?.user_condition?.role, "__ENGINEERING_REVIEW_SERVICE_ONLY__", `${name}.${op}`);
    }
  }
});

// ── Evidence integrity ─────────────────────────────────────────────────────

test("only whitelisted evidence is stored: unknown keys are dropped, malformed evidence is refused", async () => {
  const env = createService();
  const dirty = payloadFor({ extra: { injected: "x".repeat(10), __proto__: { polluted: true } } });
  dirty.unexpected = { big: "y" };
  dirty.design.secret = "z";
  const result = await capture(env, dirty);
  assert.equal(result.status, 200);
  const stored = JSON.stringify(env.tables.EngineeringReviewEvidence[0].evidence);
  assert.ok(!stored.includes("injected") && !stored.includes("unexpected") && !stored.includes("secret") && !stored.includes("polluted"));

  const refused = async (mutate) => {
    const payload = payloadFor({ base: "fp9999" });
    mutate(payload);
    return (await capture(env, payload)).status;
  };
  assert.equal(await refused((p) => { p.stage1.options[0].qualificationCurves.rsp[0] = "NaN"; }), 400, "non-numeric curve");
  assert.equal(await refused((p) => { p.stage1.options[0].qualificationCurves.rsp = [0]; }), 400, "curve length mismatch");
  assert.equal(await refused((p) => { p.stage1.options[1].evidenceKey = JSON.stringify(["other", 2, "f2", 2]); }), 400, "evidence key from another set");
  assert.equal(await refused((p) => { p.stage1.options[0].quantity = 3; }), 400, "unsupported quantity");
  assert.equal(await refused((p) => { p.design.seats = []; }), 400, "no seating");
  assert.equal(await refused((p) => { p.design.room.widthM = -1; }), 400, "invalid room");
  assert.equal(await refused((p) => { p.project_id = "not-an-id"; }), 400, "invalid project id");
  assert.equal(await refused((p) => { p.schema = 99; }), 400, "unsupported schema");
  assert.equal(await refused((p) => { p.stage1.options[0].screening = { blob: "x".repeat(2000) }; }), 400, "oversized text");
  assert.equal(env.tables.EngineeringReviewSet.length, 1, "refusals stored nothing");
});

test("the sanitiser bounds payload size", () => {
  const huge = payloadFor();
  huge.stage1.options[0].qualificationCurves.seats = Array.from({ length: 65 }, (_, i) => ({ seatId: `s${i}`, priority: "primary", spl: [0, 1, 0, -1] }));
  assert.throws(() => sanitizeReviewPayload(huge), /Too many seat curves/);
});

test("the sanitiser keeps every evidence value verbatim (no rounding, no reordering)", () => {
  const payload = payloadFor();
  payload.stage1.options[0].qualificationCurves.rsp = [0.123456789012, 1.000000000001, -0.5, 2.718281828459];
  const { payload: clean } = sanitizeReviewPayload(payload);
  assert.deepEqual(clean.stage1.options[0].qualificationCurves.rsp, [0.123456789012, 1.000000000001, -0.5, 2.718281828459]);
  assert.deepEqual(clean.stage1.options[0].coordinates, payload.stage1.options[0].coordinates);
  assert.equal(clean.stage1.options[0].recommendation.status, "not_recommended");
});

// ── Deduplication ──────────────────────────────────────────────────────────

test("the same set captured again is stored once", async () => {
  const env = createService();
  const first = await capture(env, payloadFor());
  const second = await capture(env, payloadFor());
  assert.equal(first.body.result, "created");
  assert.equal(second.body.result, "exists");
  assert.equal(first.body.set_key, second.body.set_key);
  assert.equal(env.tables.EngineeringReviewSet.length, 1);
  assert.equal(env.tables.EngineeringReviewEvidence.length, 1);
});

test("a different Stage 2 fingerprint, version or Stage 1 fingerprint is a distinct set", async () => {
  const env = createService();
  const keys = new Set([
    await setKeyOf(env, payloadFor()),
    await setKeyOf(env, payloadFor({ stage2: "stage2:v3:aaaa|rec:1,2,4" })),
    await setKeyOf(env, payloadFor({ stage2: "stage2:v3:bbbb|rec:1,2,4" })),
    await setKeyOf(env, payloadFor({ base: "fp5678" })),
  ]);
  assert.equal(keys.size, 4);
  assert.equal(env.tables.EngineeringReviewSet.length, 4);
});

test("the same identity with different content is counted, never stored twice or overwritten", async () => {
  const env = createService();
  await capture(env, payloadFor());
  const changed = payloadFor();
  changed.stage1.options[0].qualificationCurves.rsp[1] = 3.5;
  const result = await capture(env, changed);
  assert.equal(result.body.result, "exists_different_content");
  assert.equal(env.tables.EngineeringReviewSet.length, 1);
  assert.equal(env.tables.EngineeringReviewSet[0].digest_mismatch_count, 1);
  assert.equal(env.tables.EngineeringReviewEvidence[0].evidence.stage1.options[0].qualificationCurves.rsp[1], 1, "the original evidence is kept");
});

test("two simultaneous captures of one set leave exactly one record", async () => {
  const env = createService();
  const results = await Promise.all([capture(env, payloadFor()), capture(env, payloadFor())]);
  assert.ok(results.every((r) => r.status === 200));
  assert.equal(env.tables.EngineeringReviewSet.length, 1);
  assert.equal(env.tables.EngineeringReviewEvidence.length, 1);
  assert.equal(env.tables.EngineeringReviewEvidence[0].set_key, env.tables.EngineeringReviewSet[0].set_key);
});

// ── Review: Accept / Challenge / Investigate, permanent notes ──────────────

test("the administrator can accept, challenge and investigate each quantity and the set, with notes", async () => {
  const env = createService();
  const key = await setKeyOf(env, payloadFor());
  const annotate = (target, status, note, expected) => run(env, ADMIN, { action: "annotate", set_key: key, target, status, note, expected_updated_date: expected });

  let result = await annotate("q2", "accepted", "Two subs agree with REW expectation.");
  assert.equal(result.status, 200);
  assert.equal(result.body.set.review_status, "accepted");
  result = await annotate("q4", "investigating", "Check rear-wall pair at 55 Hz.", result.body.set.updated_date);
  assert.equal(result.body.set.review_status, "investigating", "investigating outranks accepted");
  result = await annotate("q1", "challenged", "One sub should not qualify.", result.body.set.updated_date);
  assert.equal(result.body.set.review_status, "challenged", "challenged outranks investigating");
  assert.equal(result.body.set.reviews.q2.note, "Two subs agree with REW expectation.");
  assert.equal(result.body.set.reviews.q4.status, "investigating");
  assert.equal(result.body.set.review_log.length, 3);
  assert.equal(result.body.set.reviewed_by, "owner@example.com");

  const read = await run(env, ADMIN, { action: "get", set_key: key });
  assert.equal(read.body.set.reviews.q1.note, "One sub should not qualify.");
  assert.ok(read.body.evidence.stage1.options.length === 3);
});

test("a stale screen cannot overwrite a newer note", async () => {
  const env = createService();
  const key = await setKeyOf(env, payloadFor());
  const first = await run(env, ADMIN, { action: "annotate", set_key: key, target: "set", status: "accepted", note: "first" });
  const stale = first.body.set.updated_date;
  await run(env, ADMIN, { action: "annotate", set_key: key, target: "q2", status: "challenged", note: "newer", expected_updated_date: stale });
  const conflict = await run(env, ADMIN, { action: "annotate", set_key: key, target: "set", status: "accepted", note: "overwrite", expected_updated_date: stale });
  assert.equal(conflict.status, 409);
  assert.equal(env.tables.EngineeringReviewSet[0].reviews.set.note, "first");
  assert.equal(env.tables.EngineeringReviewSet[0].reviews.q2.note, "newer");
});

test("annotation input is validated", async () => {
  const env = createService();
  const key = await setKeyOf(env, payloadFor());
  const bad = (body) => run(env, ADMIN, { action: "annotate", set_key: key, ...body });
  assert.equal((await bad({ target: "q3", status: "accepted", note: "" })).status, 400, "quantity not in the set");
  assert.equal((await bad({ target: "set", status: "approved", note: "" })).status, 400, "unknown status");
  assert.equal((await bad({ target: "set", status: "accepted", note: "n".repeat(REVIEW_LIMITS.maxNoteChars + 1) })).status, 400, "note too long");
  assert.equal((await run(env, ADMIN, { action: "annotate", set_key: "nope", target: "set", status: "accepted" })).status, 400);
  assert.equal((await run(env, ADMIN, { action: "annotate", set_key: "a".repeat(64), target: "set", status: "accepted" })).status, 404);
});

test("the trail keeps the latest 40 changes", async () => {
  const env = createService();
  const key = await setKeyOf(env, payloadFor());
  for (let i = 0; i < 45; i += 1) await run(env, ADMIN, { action: "annotate", set_key: key, target: "set", status: i % 2 ? "accepted" : "investigating", note: `n${i}` });
  const log = env.tables.EngineeringReviewSet[0].review_log;
  assert.equal(log.length, REVIEW_LIMITS.maxLogEntries);
  assert.equal(log[log.length - 1].note_excerpt, "n44");
});

test("listing returns summaries and counts only: no evidence, no notes", async () => {
  const env = createService();
  const key = await setKeyOf(env, payloadFor());
  await setKeyOf(env, payloadFor({ stage2: "stage2:v3:aaaa|rec:1,2,4" }));
  await run(env, ADMIN, { action: "annotate", set_key: key, target: "set", status: "challenged", note: "private note" });
  const listed = await run(env, ADMIN, { action: "list" });
  assert.equal(listed.status, 200);
  assert.equal(listed.body.items.length, 2);
  assert.deepEqual(listed.body.counts, { unreviewed: 1, accepted: 0, challenged: 1, investigating: 0 });
  const text = JSON.stringify(listed.body);
  assert.ok(!text.includes("private note") && !text.includes("qualificationCurves") && !text.includes("review_log"));
  const filtered = await run(env, ADMIN, { action: "list", review_status: "challenged" });
  assert.equal(filtered.body.items.length, 1);
  assert.equal((await run(env, ADMIN, { action: "list", review_status: "bogus" })).status, 400);
});

// ── Electronic results ─────────────────────────────────────────────────────

test("an electronic result attaches once per plan, keeps the latest three, and only for the owner", async () => {
  const env = createService();
  const key = await setKeyOf(env, payloadFor());
  const attach = (planKey, access = dealer("acct-A")) =>
    run(env, access, { action: "attach_electronic", set_key: key, result: { plan_key: planKey, saved_at: "2026-12-11T09:00:00Z", outcome: "improved", decision_applied: true, calibration: { decision: "apply" } } });
  assert.equal((await attach("p1#a")).body.result, "attached");
  assert.equal((await attach("p1#a")).body.result, "exists", "same plan is not attached twice");
  assert.equal(env.tables.EngineeringReviewSet[0].has_electronic, true);
  for (const k of ["p2#a", "p3#a", "p4#a"]) await attach(k);
  assert.deepEqual(env.tables.EngineeringReviewEvidence[0].electronic_results.map((r) => r.plan_key), ["p2#a", "p3#a", "p4#a"]);
  assert.equal((await attach("p9#a", dealer("acct-B"))).status, 403);
  assert.equal((await attach("p9#a", NO_SOUND_PROOF)).status, 403);
  assert.equal((await run(env, dealer("acct-A"), { action: "attach_electronic", set_key: "a".repeat(64), result: { plan_key: "x" } })).status, 404);
});

// ── Retention ──────────────────────────────────────────────────────────────

test("retention keeps the newest unreviewed sets per version and never touches reviewed or annotated ones", async () => {
  const env = createService();
  const keys = [];
  for (let i = 0; i < REVIEW_LIMITS.perVersionUnreviewedCap + 4; i += 1) {
    keys.push((await capture(env, payloadFor({ stage2: `stage2:v3:${String(i).padStart(4, "0")}|rec:1,2,4` }))).body.set_key);
    if (i === 0) await run(env, ADMIN, { action: "annotate", set_key: keys[0], target: "q2", status: "accepted", note: "keep this" });
    if (i === 1) await run(env, ADMIN, { action: "annotate", set_key: keys[1], target: "set", status: "investigating", note: "" });
    if (i === 2) {
      await run(env, ADMIN, { action: "annotate", set_key: keys[2], target: "set", status: "challenged", note: "" });
      await run(env, ADMIN, { action: "annotate", set_key: keys[2], target: "set", status: "unreviewed", note: "" });
    }
  }
  const stored = new Set(env.tables.EngineeringReviewSet.map((s) => s.set_key));
  assert.ok(stored.has(keys[0]) && stored.has(keys[1]) && stored.has(keys[2]), "reviewed, status-only and reset-after-review sets all survive");
  const unprotected = env.tables.EngineeringReviewSet.filter((s) => ![keys[0], keys[1], keys[2]].includes(s.set_key));
  assert.equal(unprotected.length, REVIEW_LIMITS.perVersionUnreviewedCap, "the unreviewed cap holds");
  assert.ok(stored.has(keys[keys.length - 1]), "the newest set is kept");
  assert.equal(env.tables.EngineeringReviewEvidence.length, env.tables.EngineeringReviewSet.length, "evidence is pruned with its set");
});

test("unreviewed sets past the age limit are pruned; annotated ones are not", async () => {
  const env = createService();
  const oldKey = await setKeyOf(env, payloadFor({ stage2: "stage2:v3:old1|rec:1,2,4" }));
  const keptKey = await setKeyOf(env, payloadFor({ stage2: "stage2:v3:old2|rec:1,2,4" }));
  await run(env, ADMIN, { action: "annotate", set_key: keptKey, target: "set", status: "accepted", note: "n" });
  for (const row of env.tables.EngineeringReviewSet) row.captured_at = "2024-01-01T00:00:00.000Z";
  await capture(env, payloadFor({ stage2: "stage2:v3:new1|rec:1,2,4" }));
  const stored = env.tables.EngineeringReviewSet.map((s) => s.set_key);
  assert.ok(!stored.includes(oldKey));
  assert.ok(stored.includes(keptKey));
});

// ── Cost ───────────────────────────────────────────────────────────────────

test("record operations per request are small and fixed", async () => {
  const env = createService();
  await capture(env, payloadFor());
  env.resetCalls();
  const created = await capture(env, payloadFor({ stage2: "stage2:v3:cost|rec:1,2,4" }));
  assert.equal(created.body.result, "created");
  const createdOps = { read: env.calls.read, write: env.calls.write };
  env.resetCalls();
  await capture(env, payloadFor({ stage2: "stage2:v3:cost|rec:1,2,4" }));
  const existsOps = { read: env.calls.read, write: env.calls.write };
  env.resetCalls();
  await run(env, ADMIN, { action: "list" });
  const listOps = { read: env.calls.read, write: env.calls.write };
  env.resetCalls();
  await run(env, ADMIN, { action: "get", set_key: created.body.set_key });
  const getOps = { read: env.calls.read, write: env.calls.write };
  console.log("record operations per request:", JSON.stringify({ capture_new: createdOps, capture_repeat: existsOps, list: listOps, get: getOps }));
  assert.ok(createdOps.write === 2 && createdOps.read <= 6, "a new set: two writes, a handful of reads");
  assert.deepEqual(existsOps, { read: 3, write: 0 }, "a repeated capture only verifies and stops");
  assert.ok(listOps.read <= 5 && listOps.write === 0);
  assert.deepEqual(getOps, { read: 2, write: 0 });
});

test("capture never touches a project, version or any dealer record for writing", async () => {
  const env = createService();
  await capture(env, payloadFor());
  await capture(env, payloadFor({ stage2: "stage2:v3:w|rec:1,2,4" }));
  assert.ok(env.calls.log.every((entry) => !/^(Project|ProjectVersion)\.(create|update|delete)$/.test(entry)), env.calls.log.join(","));
  assert.ok(env.calls.log.filter((entry) => /\.(create|update|delete)$/.test(entry)).every((entry) => entry.startsWith("EngineeringReview")));
});

test("sanitising a maximum-size set is fast", () => {
  const payload = payloadFor();
  // A large real room: 24 seats, the 83-point 20-120 Hz grid the engine produces,
  // 6-character values, and a side-wall alternative on every quantity.
  // The engine rounds every qualification-curve value to two decimals before it
  // is recorded (stage1AcousticQualification round2), so the fixture does the
  // same. Unrounded floating-point values are not what the engine produces and
  // would inflate the payload with 17-digit noise the real evidence never has.
  const round2 = (v) => Math.round(v * 100) / 100;
  const freqs = Array.from({ length: 83 }, (_, i) => round2(20 + i * 1.2));
  const curves = () => ({
    frequencies: freqs, rsp: freqs.map(() => 1.23),
    seats: Array.from({ length: 24 }, (_, i) => ({ seatId: `seat-r${1 + (i >> 3)}-c${1 + (i % 8)}`, priority: i % 3 ? "primary" : "secondary", spl: freqs.map(() => round2(Math.random() * 10 - 5)) })),
  });
  for (const option of payload.stage1.options) {
    option.qualificationCurves = curves();
    option.sideWallAlternative = { ...option, evidenceKey: option.evidenceKey, qualificationCurves: curves(), placementKind: "alternative" };
  }
  const t0 = performance.now();
  const { bytes } = sanitizeReviewPayload(payload);
  const ms = performance.now() - t0;
  console.log(`maximum-size set: ${(bytes / 1024).toFixed(1)} KB sanitised in ${ms.toFixed(1)} ms`);
  assert.ok(bytes < REVIEW_LIMITS.maxPayloadBytes);
  assert.ok(ms < 100, `took ${ms} ms`);
});

test("the evidence-size limit still refuses an oversized set outright rather than trimming it", () => {
  const payload = payloadFor();
  const freqs = Array.from({ length: 200 }, (_, i) => 20 + i * 0.5);
  for (const option of payload.stage1.options) {
    option.qualificationCurves = {
      frequencies: freqs, rsp: freqs.map(() => 1.23),
      seats: Array.from({ length: 64 }, (_, i) => ({ seatId: `seat-${i}`, priority: "primary", spl: freqs.map(() => Math.random() * 10 - 5) })),
    };
  }
  assert.throws(() => sanitizeReviewPayload(payload), (error) => error.code === "INVALID_EVIDENCE" && /too large/.test(error.message));
});