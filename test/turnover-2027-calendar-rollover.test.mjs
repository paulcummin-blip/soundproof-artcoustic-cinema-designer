// TURNOVER-2027B — permanent Europe/London calendar-year handling.
// Fictional records and an explicit clock only. No live data, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  londonCalendarYear, londonParts, firstScheduledRunAt, londonWallClockToInstant,
  resolveTurnoverCalendarYear,
} from "../base44/shared/turnoverCalendar.js";
import { assessDealerRun, checkDealerSyncs } from "../base44/shared/systemHealth/dealerSyncHealth.js";
import * as frontCalendar from "../src/lib/commercial/turnoverCalendar.js";
import { assessDealerRun as frontAssess } from "../src/lib/commercial/dealerSyncAssessment.js";
import {
  buildThresholdReconciliationPlan, turnoverRewardKey, validateEntitlementContract,
} from "../base44/shared/turnoverRewardReconciliationAuthority.js";

const at = (iso) => Date.parse(iso);
const STREAMS = ["partner", "trade", "richer_sounds"];
const DEALER = "b9d453e8-3386-4294-bd99-7ad2d80120b2";
const ACCOUNT = "fictional-account-a";

function run(stream, year, startedIso, overrides = {}) {
  const started = new Date(startedIso);
  const finished = new Date(started.getTime() + 30000).toISOString();
  const importAt = new Date(started.getTime() - 3600000).toISOString();
  return {
    id: `${stream}-${startedIso}`, dealer_stream: stream, calendar_year: year,
    started_at: started.toISOString(), finished_at: finished, import_finished_at: importAt,
    status: "SUCCESS", dry_run: false, dealers_received: 10, dealers_matched: 10,
    dealers_unmatched: 0, error_count: 0, ...overrides,
  };
}
const daily = (stream, year, firstDay) => [run(stream, year, `${firstDay}T03:00:00.000Z`)];
const allStreams = (year, iso, overrides) => STREAMS.map((s) => run(s, year, iso, overrides));

// ---------------------------------------------------------------- calendar

test("London calendar year changes exactly at midnight on 1 January", () => {
  assert.equal(londonCalendarYear(at("2026-12-31T23:59:59Z")), 2026);
  assert.equal(londonCalendarYear(at("2027-01-01T00:00:00Z")), 2027);
  assert.equal(londonCalendarYear(at("2028-01-01T00:00:00Z")), 2028);
  assert.equal(londonCalendarYear(at("2029-01-01T00:00:00Z")), 2029);
});

test("first scheduled run is 03:00 UK local on 1 January, and 03:00 stays local in BST", () => {
  assert.equal(firstScheduledRunAt(2027), at("2027-01-01T03:00:00Z"));
  assert.equal(firstScheduledRunAt(2028), at("2028-01-01T03:00:00Z"));
  assert.equal(firstScheduledRunAt(2029), at("2029-01-01T03:00:00Z"));
  assert.equal(londonWallClockToInstant(2027, 7, 1, 3, 0), at("2027-07-01T02:00:00Z"));
  assert.equal(londonWallClockToInstant(2027, 12, 1, 3, 0), at("2027-12-01T03:00:00Z"));
});

test("leap-year day is a valid London date and the year is unchanged", () => {
  const p = londonParts(at("2028-02-29T12:00:00Z"));
  assert.deepEqual([p.year, p.month, p.day], [2028, 2, 29]);
  assert.equal(londonCalendarYear(at("2028-02-29T23:59:00Z")), 2028);
  assert.equal(londonCalendarYear(at("2028-12-31T23:59:59Z")), 2028);
  assert.equal(londonCalendarYear(at("2029-01-01T00:00:00Z")), 2029);
});

test("sync function year: current London year by default, valid historical years preserved", () => {
  assert.deepEqual(resolveTurnoverCalendarYear(undefined, at("2026-12-31T23:30:00Z")),
    { ok: true, year: 2026, explicit: false });
  assert.deepEqual(resolveTurnoverCalendarYear(undefined, at("2027-01-01T03:00:00Z")),
    { ok: true, year: 2027, explicit: false });
  assert.deepEqual(resolveTurnoverCalendarYear(undefined, at("2028-02-29T03:00:00Z")),
    { ok: true, year: 2028, explicit: false });
  assert.deepEqual(resolveTurnoverCalendarYear(2025, at("2027-01-01T03:00:00Z")),
    { ok: true, year: 2025, explicit: true });
  assert.deepEqual(resolveTurnoverCalendarYear("2026", at("2027-01-01T03:00:00Z")),
    { ok: true, year: 2026, explicit: true });
  for (const bad of [0, 1999, 2101, 2026.5, "abc", NaN, {}, true]) {
    assert.equal(resolveTurnoverCalendarYear(bad, at("2027-01-01T03:00:00Z")).ok, false, String(bad));
  }
});

test("all three daily workflows run at 03:00 Europe/London, pass no fixed year and differ only by stream", () => {
  const files = {
    partner: "Daily UK Turnover Reward Sync",
    trade: "Daily Trade Turnover Reward Sync",
    richer_sounds: "Daily Richer Sounds Turnover Reward Sync",
  };
  for (const [stream, name] of Object.entries(files)) {
    const text = readFileSync(new URL(`../base44/workflows/${name}.jsonc`, import.meta.url), "utf8");
    const workflow = JSON.parse(text);
    const config = workflow.trigger.config;
    assert.equal(config.cron_expression, "0 3 * * *");
    assert.equal(config.timezone, "Europe/London");
    assert.equal(config.ends_type, "never");
    const args = workflow.definition.do[0].sync_turnover.with.args;
    assert.deepEqual(args, { dry_run: false, stream });
    assert.ok(!/calendar_year|strftime|20\d\d/.test(JSON.stringify(workflow.definition)), name);
  }
});

// ------------------------------------------------------------ system health

test("31 December 2026 to 1 January 2027: no overdue warning before the first run is due", () => {
  const history = STREAMS.flatMap((s) => daily(s, 2026, "2026-12-31"));
  for (const iso of ["2026-12-31T23:59:59Z", "2027-01-01T00:00:00Z", "2027-01-01T02:30:00Z", "2027-01-01T03:30:00Z"]) {
    for (const stream of STREAMS) {
      const a = assessDealerRun(stream, history, at(iso));
      assert.equal(a.code, null, `${stream} ${iso}`);
    }
  }
  const midnight = assessDealerRun("partner", history, at("2027-01-01T00:00:00Z"));
  assert.equal(midnight.tradingYear, 2027);
  assert.equal(midnight.state, "AWAITING_FIRST_RUN");
  assert.equal(midnight.currentYearSyncAt, null, "a 2026 success is not a 2027 success");
  assert.equal(midnight.syncYear, 2026);
  assert.equal(midnight.reconciliation, "Awaiting 2027 run");
  assert.equal(assessDealerRun("partner", history, at("2026-12-31T23:59:59Z")).tradingYear, 2026);
});

test("the watchdog records nothing at midnight on 1 January 2027", async () => {
  const history = STREAMS.flatMap((s) => daily(s, 2026, "2026-12-31"));
  const recorded = [];
  const client = fakeClient(history);
  await checkDealerSyncs(client, at("2027-01-01T00:00:00Z"), async (_c, incident) => { recorded.push(incident); });
  assert.deepEqual(recorded, []);
});

test("first scheduled 2027 import: current-year success is reported as current", () => {
  const history = [
    ...STREAMS.flatMap((s) => daily(s, 2026, "2026-12-31")),
    ...allStreams(2027, "2027-01-01T03:00:00.000Z"),
  ];
  for (const stream of STREAMS) {
    const a = assessDealerRun(stream, history, at("2027-01-01T03:10:00Z"));
    assert.equal(a.state, "CURRENT");
    assert.equal(a.syncYear, 2027);
    assert.equal(a.importYear, 2027);
    assert.equal(a.reconciliation, "Complete");
    assert.equal(a.code, null);
  }
});

test("a 2026 success cannot conceal a failed 2027 run", async () => {
  const history = [
    ...STREAMS.flatMap((s) => daily(s, 2026, "2026-12-31")),
    run("partner", 2027, "2027-01-01T03:00:00.000Z", { status: "FAILED", finished_at: null, error_summary: "Portal feed unavailable" }),
  ];
  const a = assessDealerRun("partner", history, at("2027-01-01T04:00:00Z"));
  assert.equal(a.code, "FAILED");
  assert.equal(a.state, "FAILED");
  assert.equal(a.failureReason, "Portal feed unavailable");
  assert.equal(a.currentYearSyncAt, null);
  assert.equal(a.reconciliation, "Failed");
  const recorded = [];
  await checkDealerSyncs(fakeClient(history), at("2027-01-01T04:00:00Z"), async (_c, i) => { recorded.push(i); });
  assert.deepEqual(recorded.map((i) => i.error_code), ["TURNOVER_PARTNER_FAILED"]);
  assert.equal(recorded[0].severity, "high");
});

test("an incomplete reconciliation is reported immediately and distinctly", () => {
  const history = [
    ...STREAMS.flatMap((s) => daily(s, 2026, "2026-12-31")),
    run("trade", 2027, "2027-01-01T03:00:00.000Z", { status: "PARTIAL", error_count: 2, error_summary: "2 dealers could not be reconciled" }),
    run("richer_sounds", 2027, "2027-01-01T03:00:00.000Z", { dealers_matched: 9, dealers_unmatched: 1 }),
  ];
  const trade = assessDealerRun("trade", history, at("2027-01-01T04:00:00Z"));
  assert.equal(trade.code, "INCOMPLETE");
  assert.equal(trade.reconciliation, "Incomplete");
  const rs = assessDealerRun("richer_sounds", history, at("2027-01-01T04:00:00Z"));
  assert.equal(rs.code, "INCOMPLETE");
  assert.match(rs.failureReason, /9 of 10 dealers matched/);
});

test("the three streams are monitored independently", () => {
  const history = [
    ...STREAMS.flatMap((s) => daily(s, 2026, "2026-12-31")),
    run("partner", 2027, "2027-01-01T03:00:00.000Z"),
    run("trade", 2027, "2027-01-01T03:00:00.000Z", { status: "FAILED", finished_at: null, error_summary: "Trade failed" }),
  ];
  const now = at("2027-01-01T04:30:00Z");
  assert.equal(assessDealerRun("partner", history, now).state, "CURRENT");
  assert.equal(assessDealerRun("trade", history, now).state, "FAILED");
  const rs = assessDealerRun("richer_sounds", history, now);
  assert.equal(rs.code, null);
  assert.equal(rs.state, "NO_CURRENT_YEAR_RUN");
});

test("48-hour protection survives rollover: a missing first run becomes overdue, and a stale source is never concealed", async () => {
  const fresh = STREAMS.flatMap((s) => daily(s, 2026, "2026-12-31"));
  assert.equal(assessDealerRun("partner", fresh, at("2027-01-01T12:00:00Z")).code, null);
  assert.equal(assessDealerRun("partner", fresh, at("2027-01-01T12:00:00Z")).state, "NO_CURRENT_YEAR_RUN");
  const overdue = assessDealerRun("partner", fresh, at("2027-01-02T03:01:00Z"));
  assert.equal(overdue.code, "OVERDUE");
  assert.match(overdue.failureReason, /no verified success in 48 hours/);

  // The source was already overdue before the year changed.
  const alreadyStale = STREAMS.flatMap((s) => daily(s, 2026, "2026-12-28"));
  const a = assessDealerRun("trade", alreadyStale, at("2027-01-01T00:00:00Z"));
  assert.equal(a.code, "OVERDUE");
  assert.equal(a.state, "OVERDUE");

  // A failure that was unresolved at rollover stays visible.
  const unresolved = [
    ...STREAMS.flatMap((s) => daily(s, 2026, "2026-12-30")),
    run("partner", 2026, "2026-12-31T03:00:00.000Z", { status: "FAILED", finished_at: null, error_summary: "Unresolved 31 Dec failure" }),
  ];
  const u = assessDealerRun("partner", unresolved, at("2027-01-01T00:00:00Z"));
  assert.equal(u.code, "FAILED");
  assert.equal(u.failureReason, "Unresolved 31 Dec failure");

  const recorded = [];
  await checkDealerSyncs(fakeClient(fresh), at("2027-01-02T03:01:00Z"), async (_c, i) => { recorded.push(i.error_code); });
  assert.deepEqual(recorded.sort(), ["TURNOVER_PARTNER_OVERDUE", "TURNOVER_RICHER_SOUNDS_OVERDUE", "TURNOVER_TRADE_OVERDUE"]);
});

test("a manual re-run of the previous year after rollover cannot hide a missing current-year import", () => {
  const history = [
    ...STREAMS.flatMap((s) => daily(s, 2026, "2026-12-31")),
    run("partner", 2026, "2027-01-02T09:00:00.000Z"),
  ];
  const a = assessDealerRun("partner", history, at("2027-01-03T10:00:00Z"));
  assert.equal(a.code, "OVERDUE");
  assert.equal(a.currentYearSyncAt, null);
});

test("dry runs never count for health", () => {
  const history = [
    ...STREAMS.flatMap((s) => daily(s, 2026, "2026-12-31")),
    run("partner", 2027, "2027-01-01T03:00:00.000Z", { dry_run: true, status: "DRY_RUN" }),
  ];
  assert.equal(assessDealerRun("partner", history, at("2027-01-01T04:00:00Z")).currentYearSyncAt, null);
});

test("rollover repeats automatically into 2028 (leap year) and 2029", () => {
  for (const year of [2027, 2028, 2029]) {
    const prev = year - 1;
    const history = [
      ...STREAMS.flatMap((s) => daily(s, prev, `${prev}-12-31`)),
    ];
    const before = assessDealerRun("partner", history, at(`${year}-01-01T00:00:00Z`));
    assert.equal(before.tradingYear, year);
    assert.equal(before.code, null);
    assert.equal(before.state, "AWAITING_FIRST_RUN");
    const after = [...history, ...allStreams(year, `${year}-01-01T03:00:00.000Z`)];
    assert.equal(assessDealerRun("partner", after, at(`${year}-01-01T03:30:00Z`)).state, "CURRENT");
  }
  // Leap day inside 2028 stays in 2028 for scheduling and health.
  const leap = [...allStreams(2028, "2028-02-28T03:00:00.000Z")];
  assert.equal(assessDealerRun("trade", leap, at("2028-02-29T02:00:00Z")).code, null);
  assert.equal(assessDealerRun("trade", leap, at("2028-02-29T02:00:00Z")).tradingYear, 2028);
});

test("frontend copies behave identically to the backend modules", () => {
  const history = [
    ...STREAMS.flatMap((s) => daily(s, 2026, "2026-12-31")),
    run("trade", 2027, "2027-01-01T03:00:00.000Z", { status: "PARTIAL", error_count: 1 }),
    run("partner", 2027, "2027-01-01T03:00:00.000Z"),
  ];
  for (const iso of ["2026-12-31T12:00:00Z", "2027-01-01T00:00:00Z", "2027-01-01T03:20:00Z", "2027-01-02T03:01:00Z", "2028-02-29T09:00:00Z"]) {
    for (const stream of STREAMS) {
      assert.deepEqual(frontAssess(stream, history, at(iso)), assessDealerRun(stream, history, at(iso)), `${stream} ${iso}`);
    }
    assert.equal(frontCalendar.londonCalendarYear(at(iso)), londonCalendarYear(at(iso)));
  }
  for (const y of [2027, 2028, 2029]) assert.equal(frontCalendar.firstScheduledRunAt(y), firstScheduledRunAt(y));
});

// ------------------------------------------------- credits and entitlement

function contract2027(dealers, year = 2027) {
  return { contract_version: 1, calendar_year: year, calculated_at: `${year}-01-01T02:00:00.000Z`, dealers };
}

test("genuine zero turnover at the start of a year is accepted and awards nothing; unavailable data is not zero", () => {
  const zero = validateEntitlementContract(contract2027([{
    dealer_account_id: DEALER, earned_thresholds_gbp: [], credits_per_threshold: 5,
    current_turnover_gbp: 0, turnover_source_updated_at: "2027-01-01T02:00:00.000Z",
  }]), 2027);
  assert.equal(zero.dealers[0].current_turnover_gbp, 0);
  assert.deepEqual(buildThresholdReconciliationPlan({
    accountId: ACCOUNT, calendarYear: 2027, earnedThresholds: [], ledgerEntries: [],
  }), []);

  // No amount supplied stays undefined (never coerced to 0).
  const unavailable = validateEntitlementContract(contract2027([
    { dealer_account_id: DEALER, earned_thresholds_gbp: [], credits_per_threshold: 5 },
  ]), 2027);
  assert.equal(unavailable.dealers[0].current_turnover_gbp, undefined);

  // A previous-year figure under a 2027 request, or the reverse, is rejected.
  assert.throws(() => validateEntitlementContract(contract2027([], 2026), 2027), /year mismatch/);
  assert.throws(() => validateEntitlementContract(contract2027([], 2027), 2026), /year mismatch/);
});

test("rollover never expires, resets or reissues earned credits; repeated syncs add nothing", () => {
  const ledger = [
    { id: "trial", idempotency_key: `trial:${ACCOUNT}`, transaction_type: "TRIAL", delta: 3, created_date: "2026-01-01T00:00:00Z" },
    { id: "buy", idempotency_key: "purchase:1", transaction_type: "PURCHASED", delta: 10, created_date: "2026-02-01T00:00:00Z" },
    { id: "r1", idempotency_key: turnoverRewardKey(ACCOUNT, 2026, 10000), transaction_type: "UK_TURNOVER_REWARD", delta: 5, created_date: "2026-03-01T00:00:00Z" },
    { id: "r2", idempotency_key: turnoverRewardKey(ACCOUNT, 2026, 20000), transaction_type: "UK_TURNOVER_REWARD", delta: 5, created_date: "2026-04-01T00:00:00Z" },
    { id: "spent", idempotency_key: "activation:p1", transaction_type: "PROJECT_ACTIVATION", delta: -1, created_date: "2026-05-01T00:00:00Z" },
    { id: "grant", idempotency_key: "admin_grant:1", transaction_type: "ADMIN_GRANT", delta: 2, created_date: "2026-06-01T00:00:00Z" },
  ];
  const balance = (entries) => entries.reduce((n, e) => n + e.delta, 0);
  const before = balance(ledger);

  // 1 January 2027 with zero turnover: the 2026 awards are untouched.
  assert.deepEqual(buildThresholdReconciliationPlan({
    accountId: ACCOUNT, calendarYear: 2027, earnedThresholds: [], ledgerEntries: ledger,
  }), []);
  assert.equal(balance(ledger), before);

  // First 2027 threshold awards five credits once, under a 2027-specific key.
  const plan = buildThresholdReconciliationPlan({
    accountId: ACCOUNT, calendarYear: 2027, earnedThresholds: [10000], ledgerEntries: ledger,
  });
  assert.deepEqual(plan.map((a) => [a.kind, a.threshold, a.delta, a.idempotency_key]),
    [["AWARD", 10000, 5, turnoverRewardKey(ACCOUNT, 2027, 10000)]]);
  assert.notEqual(plan[0].idempotency_key, turnoverRewardKey(ACCOUNT, 2026, 10000));

  const applied = [...ledger, { id: "r2027", idempotency_key: plan[0].idempotency_key, transaction_type: "UK_TURNOVER_REWARD", delta: 5, created_date: "2027-01-01T03:00:00Z" }];
  assert.equal(balance(applied), before + 5);
  for (let repeat = 0; repeat < 3; repeat += 1) {
    assert.deepEqual(buildThresholdReconciliationPlan({
      accountId: ACCOUNT, calendarYear: 2027, earnedThresholds: [10000], ledgerEntries: applied,
    }), []);
  }
  // The 2026 entitlement itself is also stable when reconciled again as an explicit historical year.
  assert.deepEqual(buildThresholdReconciliationPlan({
    accountId: ACCOUNT, calendarYear: 2026, earnedThresholds: [10000, 20000], ledgerEntries: applied,
  }), []);
  assert.equal(balance(applied), before + 5);
});

test("five credits per complete £10,000 is unchanged for 2027, 2028 and 2029", () => {
  for (const year of [2027, 2028, 2029]) {
    const plan = buildThresholdReconciliationPlan({
      accountId: ACCOUNT, calendarYear: year, earnedThresholds: [10000, 20000, 30000], ledgerEntries: [],
    });
    assert.deepEqual(plan.map((a) => a.delta), [5, 5, 5]);
  }
});

// ------------------------------------------------------------ presentation

test("no operational surface still carries a fixed 2026 turnover label", () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  for (const p of [
    "src/pages/AccountDashboard.jsx",
    "src/pages/AdminAccounts.jsx",
    "src/pages/AdminAccountAccess.jsx",
    "src/components/admin/access/AccountAccessTable.jsx",
    "src/components/admin/access/AccountDetailDrawer.jsx",
    "src/components/admin/commercial/AccountGroupSection.jsx",
  ]) {
    const text = read(p);
    assert.ok(!/2026 turnover/i.test(text), p);
    assert.ok(!/new Date\(\)\.getFullYear\(\)/.test(text), `${p} must not use the browser time zone for the trading year`);
  }
  const email = read("base44/shared/invitationEmail/invitationEmailTemplates.js");
  assert.ok(!/turnover for 20\d\d/i.test(email));
  assert.match(email, /Your annual turnover qualifies for your Project Tokens already achieved and available\./);
  assert.match(email, /Your annual turnover qualifies for the Project Tokens you have already earned/);
});

function fakeClient(history) {
  return {
    asServiceRole: {
      entities: {
        TurnoverRewardSyncRun: { filter: async () => history },
        IncidentOccurrence: { filter: async () => [] },
      },
    },
  };
}