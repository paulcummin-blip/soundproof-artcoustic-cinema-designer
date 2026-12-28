// GUARDIAN-03. Drives the real recorder, severity and notification rules against the
// in-memory store. Email is captured there; nothing is sent.
import test from 'node:test';
import assert from 'node:assert/strict';

const { recordSystemIncident, recordProposalGenerationIncident, recordIncidentRecovery } = await import('../base44/shared/systemHealth/incidentRecorder.js');
const { clientFailureSeverity } = await import('../base44/shared/systemHealth/operationMonitor.js');
const { classifyDocumentFailure } = await import('../base44/shared/systemHealth/collaborationFailurePolicy.js');
const { createHealthClient } = await import('./fixtures/healthStore.mjs');

const rows = (c, name) => [...c.asServiceRole.entities[name].rows.values()];
const client = () => {
  const health = createHealthClient();
  return Object.assign(health.client, { emails: health.emails, calls: health.calls });
};
const production = { runtime_environment: 'production', account_id: 'acc-test', project_id: 'proj-test' };

// What the browser reporting function does with an unhandled rejection.
const rejection = (c, over = {}) => recordSystemIncident(c, {
  ...production, component: 'user_experience', operation: 'async-action', error_code: 'UNHANDLED_REJECTION',
  severity: clientFailureSeverity('async-action', 'UNHANDLED_REJECTION', { route: '/Projects' }),
  page_path: '/Projects', error_detail: 'Rejected without an error object. Value type: undefined.', ...over,
});

test('isolated background rejection is recorded with unknown impact and no email', async () => {
  const c = client();
  await rejection(c);
  const [group] = rows(c, 'SystemHealthIncident');
  assert.equal(rows(c, 'IncidentOccurrence').length, 1);
  assert.equal(c.emails.length, 0);
  assert.equal(group.severity, 'medium');
  assert.equal(group.user_blocked, null);
  assert.equal(group.initial_notification_claimed, false);
});

test('rejections with no comparable evidence never escalate by count alone', async () => {
  const c = client();
  for (let i = 0; i < 5; i += 1) await rejection(c);
  assert.equal(rows(c, 'IncidentOccurrence').length, 5);
  assert.equal(c.emails.length, 0);
});

test('a recurring identifiable rejection escalates once, keeping each record', async () => {
  const c = client();
  const same = { error_detail: 'Cannot read shared summaries' };
  await rejection(c, same);
  await rejection(c, same);
  assert.equal(c.emails.length, 0);
  await rejection(c, same);
  assert.equal(c.emails.length, 1);
  assert.match(c.emails[0].html, /Recurring: 3 matching occurrences within 7 days/);
  await rejection(c, same);
  assert.equal(c.emails.length, 1);
  assert.equal(rows(c, 'SystemHealthIncident').length, 1);
  assert.deepEqual(rows(c, 'IncidentOccurrence').map((o) => o.severity), ['medium', 'medium', 'medium', 'medium']);
});

test('an isolated rejection never re-sends an older High alert as a reminder', async () => {
  const c = client();
  await rejection(c, { severity: 'high' });
  const [group] = rows(c, 'SystemHealthIncident');
  group.last_alert_sent_at = new Date(Date.now() - 2 * 86400000).toISOString();
  await rejection(c);
  assert.equal(c.emails.length, 1);
});

test('a confirmed user blockage on the same operation still alerts at once', async () => {
  assert.equal(clientFailureSeverity('async-action', 'UNHANDLED_REJECTION', { userBlocked: true }), 'high');
});

test('low-severity recovered failure and expected sharing refusal send nothing', async () => {
  const c = client();
  await recordSystemIncident(c, { ...production, component: 'engineering', operation: 'cache-write',
    error_code: 'ENGINEERING_CACHE_WRITE_FAILED', severity: 'low', user_blocked: false });
  await recordSystemIncident(c, { ...production, component: 'project_sharing', operation: 'projectSharePilot:status',
    error_code: 'PILOT_DENIED', severity: 'low' });
  assert.equal(rows(c, 'IncidentOccurrence').length, 2);
  assert.equal(c.emails.length, 0);
});

test('automatically recovered renewal failure is recorded, marked recovered and sends nothing', async () => {
  const c = client();
  const failure = { component: 'project_sharing', operation: 'projectSharePilot:renew', error_code: 'EDITING_RENEW_FAILED',
    account_id: 'acc-test', runtime_environment: 'production' };
  await recordSystemIncident(c, { ...failure, severity: 'medium', user_blocked: false });
  await recordIncidentRecovery(c, { ...failure, summary: 'Renewed.' });
  assert.equal(rows(c, 'SystemHealthIncident')[0].recovery_successful, true);
  assert.equal(rows(c, 'IncidentOccurrence').length, 1);
  assert.equal(c.emails.length, 0);
});

test('a low occurrence never holds the claim a simultaneous blocking failure needs', async () => {
  const c = client();
  const base = { component: 'project_sharing', operation: 'projectSharePilot:open', error_code: 'X_FAILED',
    account_id: 'acc-test', runtime_environment: 'production' };
  await recordSystemIncident(c, { ...base, severity: 'low' });
  c.calls.length = 0;
  await recordSystemIncident(c, { ...base, severity: 'low' });
  assert.equal(c.calls.filter((call) => call === 'SystemHealthIncident.updateMany').length <= 2, true);
  await Promise.all([
    recordSystemIncident(c, { ...base, severity: 'low' }),
    recordSystemIncident(c, { ...base, severity: 'high', user_blocked: true }),
  ]);
  assert.equal(c.emails.length, 1);
});

test('low severity consumes no slot, so a later genuine escalation is delivered', async () => {
  const c = client();
  const base = { component: 'project_sharing', operation: 'projectSharePilot:open', error_code: 'X_FAILED', runtime_environment: 'production' };
  await recordSystemIncident(c, { ...base, account_id: 'acc-test', severity: 'low' });
  const [before] = rows(c, 'SystemHealthIncident');
  assert.equal(before.initial_notification_claimed, false);
  assert.deepEqual(before.affected_production_accounts, ['acc-test']);
  await recordSystemIncident(c, { ...base, account_id: 'acc-test', severity: 'high', user_blocked: true });
  assert.equal(c.emails.length, 1);
});

for (const [name, error_code, operation] of [
  ['repeated project-opening failure', 'PROJECT_LOAD_FAILED', 'project-opening'],
  ['dealer-blocking ADI failure', 'ADI_OPTIMISATION_FAILED', 'adi-optimisation.plan-save'],
]) {
  test(`${name}: alerts immediately and aggregates repeats`, async () => {
    const c = client();
    const severity = clientFailureSeverity(operation, error_code, {});
    for (let i = 0; i < 4; i += 1) {
      await recordSystemIncident(c, { ...production, component: 'user_experience', operation, error_code, severity });
    }
    assert.equal(c.emails.length, 1);
    assert.equal(rows(c, 'IncidentOccurrence').length, 4);
    assert.equal(rows(c, 'SystemHealthIncident')[0].occurrence_count, 4);
  });
}

test('dealer-blocking report failure keeps its immediate email', async () => {
  const c = client();
  const report = classifyDocumentFailure({ kind: 'technical_report', stage: 'generation' });
  assert.equal(report.severity, 'high');
  await recordSystemIncident(c, { ...production, component: 'document_issuance', operation: 'document-issue',
    error_code: report.error_code, severity: report.severity, user_blocked: true });
  assert.equal(c.emails.length, 1);
});

test('writer validation rejection: quiet once, escalates on the third matching one', async () => {
  const c = client();
  const reject = () => recordProposalGenerationIncident(c, { ...production, error: 'Draft rejected',
    incidentContext: { failureType: 'draft_rejected', errorCode: 'DRAFT_REJECTED', violationCodes: ['invented_benefit'] } });
  await reject();
  await reject();
  assert.equal(c.emails.length, 0);
  assert.equal(rows(c, 'SystemHealthIncident')[0].user_blocked, false);
  await reject();
  assert.equal(c.emails.length, 1);
});

for (const [name, error_code] of [
  ['engineering integrity', 'ACCESS_ENFORCEMENT_INCOMPLETE'],
  ['data loss', 'SHARED_PERSISTENCE_UNCERTAIN'],
  ['security', 'AUTHENTICATION_CONTEXT_FAILED'],
]) {
  test(`${name} failure alerts on its first occurrence`, async () => {
    const c = client();
    await recordSystemIncident(c, { ...production, component: 'engineering', operation: name, error_code,
      severity: name === 'security' ? 'critical' : 'high' });
    assert.equal(c.emails.length, 1);
  });
}