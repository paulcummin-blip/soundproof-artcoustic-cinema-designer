/**
 * project-open-failure-metadata-propagation.test.mjs
 * ---------------------------------------------------
 * Acceptance for the diagnostic metadata propagation correction that lets a
 * confirmed entity_list HTTP 429 and its consequential project-opening failure
 * share one System Health notification group.
 *
 * What is proved here (no SDK, no email, no network):
 *   1. The hydration error state carries the original structured HTTP status
 *      from a failed read, and clears it on success / reset / switch / retry so
 *      stale metadata cannot misclassify a later failure.
 *   2. A consequential PROJECT_LOAD_FAILED with the carried 429 status and the
 *      underlying DATA_REQUEST_FAILED with 429 normalise to the SAME mechanism
 *      and therefore the SAME notification group key (same env + account).
 *   3. A PROJECT_LOAD_FAILED without structured 429 evidence stays separately
 *      classified (no broad message matching).
 *   4. Preview and production remain strictly separate.
 *   5. Different dealer accounts remain strictly separate.
 *   6. Retry-After is preserved as bounded diagnostic context only.
 */

import assert from "node:assert/strict";

import {
  getProjectHydration,
  beginProjectHydration,
  beginDesignHydration,
  completeDesignHydration,
  failDesignHydration,
  failProjectHydration,
  resetProjectHydration,
  retryProjectHydration,
  subscribeProjectHydration,
  _resetProjectHydrationForTest,
} from "../src/components/state/projectHydrationStore.js";

import {
  normalizeFailureMechanism,
  computeNotificationGroupKey,
} from "../base44/shared/systemHealth/notificationGroupKey.js";

let pass = 0;
let fail = 0;
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// ---- 1. Hydration error-state metadata propagation ---------------------------

test("failDesignHydration carries the original structured HTTP status", () => {
  _resetProjectHydrationForTest();
  beginProjectHydration("p1");
  beginDesignHydration("p1");
  failDesignHydration("p1", "Request failed", { httpStatus: 429, retryAfter: "30" });
  const s = getProjectHydration();
  assert.equal(s.error, "Request failed");
  assert.equal(s.failureHttpStatus, 429);
  assert.equal(s.failureRetryAfter, "30");
  assert.equal(s.status, "failed");
});

test("failDesignHydration ignores non-numeric status (never inferred from text)", () => {
  _resetProjectHydrationForTest();
  beginProjectHydration("p1");
  beginDesignHydration("p1");
  failDesignHydration("p1", "something went wrong", { httpStatus: "too many requests" });
  const s = getProjectHydration();
  assert.equal(s.failureHttpStatus, null);
  assert.equal(s.failureRetryAfter, null);
});

test("failDesignHydration defaults metadata to null when none supplied", () => {
  _resetProjectHydrationForTest();
  beginProjectHydration("p1");
  beginDesignHydration("p1");
  failDesignHydration("p1", "Request failed");
  const s = getProjectHydration();
  assert.equal(s.failureHttpStatus, null);
  assert.equal(s.failureRetryAfter, null);
});

test("completeDesignHydration clears carried failure metadata", () => {
  _resetProjectHydrationForTest();
  beginProjectHydration("p1");
  beginDesignHydration("p1");
  failDesignHydration("p1", "Request failed", { httpStatus: 429, retryAfter: "30" });
  // Simulate a successful re-open after the failure.
  beginDesignHydration("p1");
  completeDesignHydration("p1", { name: "Project One" });
  const s = getProjectHydration();
  assert.equal(s.error, null);
  assert.equal(s.failureHttpStatus, null);
  assert.equal(s.failureRetryAfter, null);
  assert.equal(s.status, "loaded");
});

test("resetProjectHydration clears carried failure metadata", () => {
  _resetProjectHydrationForTest();
  beginProjectHydration("p1");
  beginDesignHydration("p1");
  failDesignHydration("p1", "Request failed", { httpStatus: 429 });
  resetProjectHydration();
  const s = getProjectHydration();
  assert.equal(s.error, null);
  assert.equal(s.failureHttpStatus, null);
  assert.equal(s.failureRetryAfter, null);
});

test("switching to a different project clears carried failure metadata", () => {
  _resetProjectHydrationForTest();
  beginProjectHydration("p1");
  beginDesignHydration("p1");
  failDesignHydration("p1", "Request failed", { httpStatus: 429 });
  beginProjectHydration("p2");
  const s = getProjectHydration();
  assert.equal(s.projectId, "p2");
  assert.equal(s.error, null);
  assert.equal(s.failureHttpStatus, null);
  assert.equal(s.failureRetryAfter, null);
});

test("re-opening the same project (beginProjectHydration) clears stale metadata", () => {
  _resetProjectHydrationForTest();
  beginProjectHydration("p1", { name: "One" });
  beginDesignHydration("p1");
  failDesignHydration("p1", "Request failed", { httpStatus: 429 });
  // beginProjectHydration for the same project clears the error.
  beginProjectHydration("p1", { name: "One" });
  const s = getProjectHydration();
  assert.equal(s.error, null);
  assert.equal(s.failureHttpStatus, null);
  assert.equal(s.failureRetryAfter, null);
});

test("retryProjectHydration clears carried failure metadata", () => {
  _resetProjectHydrationForTest();
  beginProjectHydration("p1");
  beginDesignHydration("p1");
  failDesignHydration("p1", "Request failed", { httpStatus: 429 });
  // retryProjectHydration would reload the page; stub the reload so the test
  // can inspect the published state without navigating away.
  const original = globalThis.window;
  try {
    globalThis.window = undefined;
    retryProjectHydration();
  } finally {
    globalThis.window = original;
  }
  const s = getProjectHydration();
  assert.equal(s.error, null);
  assert.equal(s.failureHttpStatus, null);
  assert.equal(s.failureRetryAfter, null);
});

test("failProjectHydration does not fabricate metadata (stays null)", () => {
  _resetProjectHydrationForTest();
  beginProjectHydration("p1");
  failProjectHydration("p1", "identity failed");
  const s = getProjectHydration();
  assert.equal(s.error, "identity failed");
  assert.equal(s.failureHttpStatus, null);
  assert.equal(s.failureRetryAfter, null);
});

// ---- 2. Notification grouping: consequential 429 joins underlying 429 --------

const ACCOUNT = "acct-dealer-a";

function groupFor(error_code, http_status, env, account) {
  const mechanism = normalizeFailureMechanism({ error_code, http_status });
  return computeNotificationGroupKey({
    failure_mechanism: mechanism,
    runtime_environment: env,
    account_id: account,
  });
}

test("underlying 429 and consequential 429 share one group", () => {
  const underlying = groupFor("DATA_REQUEST_FAILED", 429, "production", ACCOUNT);
  const consequential = groupFor("PROJECT_LOAD_FAILED", 429, "production", ACCOUNT);
  assert.equal(underlying, consequential);
  assert.equal(underlying, "ENTITY_RATE_LIMIT_429::production::" + ACCOUNT);
});

test("project-opening failure without 429 stays separately classified", () => {
  const noStatus = groupFor("PROJECT_LOAD_FAILED", null, "production", ACCOUNT);
  const rateLimit = groupFor("DATA_REQUEST_FAILED", 429, "production", ACCOUNT);
  assert.notEqual(noStatus, rateLimit);
  assert.equal(noStatus, "PROJECT_LOAD_FAILED::production::" + ACCOUNT);
});

test("non-429 project-opening failure (e.g. 500) is not grouped with 429", () => {
  const serverError = groupFor("PROJECT_LOAD_FAILED", 500, "production", ACCOUNT);
  const rateLimit = groupFor("DATA_REQUEST_FAILED", 429, "production", ACCOUNT);
  assert.notEqual(serverError, rateLimit);
  assert.equal(serverError, "PROJECT_LOAD_FAILED::production::" + ACCOUNT);
});

// ---- 4 & 5. Environment and account separation -----------------------------

test("preview and production 429 failures never share a group", () => {
  const preview = groupFor("PROJECT_LOAD_FAILED", 429, "preview", ACCOUNT);
  const prod = groupFor("DATA_REQUEST_FAILED", 429, "production", ACCOUNT);
  assert.notEqual(preview, prod);
  assert.equal(preview, "ENTITY_RATE_LIMIT_429::preview::" + ACCOUNT);
  assert.equal(prod, "ENTITY_RATE_LIMIT_429::production::" + ACCOUNT);
});

test("different dealer accounts never share a group", () => {
  const a = groupFor("PROJECT_LOAD_FAILED", 429, "production", "acct-a");
  const b = groupFor("DATA_REQUEST_FAILED", 429, "production", "acct-b");
  assert.notEqual(a, b);
});

test("same account, same env, same 429 — same group regardless of operation/page", () => {
  // The group key deliberately excludes operation/page/project/version.
  const a = groupFor("DATA_REQUEST_FAILED", 429, "production", ACCOUNT);
  const b = groupFor("PROJECT_LOAD_FAILED", 429, "production", ACCOUNT);
  assert.equal(a, b);
});

// ---- 6. Retry-After preserved as bounded diagnostic context -----------------

test("Retry-After is preserved as bounded context and not used to classify", () => {
  _resetProjectHydrationForTest();
  beginProjectHydration("p1");
  beginDesignHydration("p1");
  failDesignHydration("p1", "rate limited", { httpStatus: 429, retryAfter: "120" });
  const s = getProjectHydration();
  assert.equal(s.failureRetryAfter, "120");
  // Classification uses only http_status, never retryAfter.
  const m = normalizeFailureMechanism({ error_code: "PROJECT_LOAD_FAILED", http_status: s.failureHttpStatus });
  assert.equal(m, "ENTITY_RATE_LIMIT_429");
});

// ---- Runner ----------------------------------------------------------------

for (const { name, fn } of tests) {
  try {
    fn();
    pass++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    fail++;
    console.error(`  ✗ ${name}`);
    console.error(`    ${err && err.stack ? err.stack.split("\n").slice(0, 4).join("\n") : err}`);
  }
}

console.log(`\n${pass === fail ? "✅" : "❌"} ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);