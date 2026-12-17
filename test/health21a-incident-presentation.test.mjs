import assert from 'node:assert';

// HEALTH-21A: incident history and the current occurrence stay separate; notification
// wording is honest; frequency controls, grouping and occurrence records are unchanged.
// All records below are fictional.

const { recordSystemIncident } = await import('../base44/shared/systemHealth/incidentRecorder.js');
const {
  summariseOccurrenceHistory, describeDiagnosticStatus, notificationHeading, readIncidentOccurrenceRows,
} = await import('../base44/shared/systemHealth/incidentPresentation.js');
const { buildAlertEmailHtml, buildEmailSubject } = await import('../base44/shared/systemHealth/incidentEmailBuilder.js');
const { determineNotificationAction, NOTIFICATION_ACTION } = await import('../base44/shared/systemHealth/notificationRules.js');

const HOUR = 3600000;
const DAY = 24 * HOUR;
const ACCOUNT = 'acct-fictional-1';
const NEW_PROJECT = 'proj-new-osprey';

// ── Minimal in-memory entity store with the SDK calls the recorder makes ──
function matches(record, query) {
  return Object.entries(query).every(([key, cond]) => {
    if (key === '$or') return cond.some((q) => matches(record, q));
    const value = record[key];
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && Object.keys(cond).some((k) => k.startsWith('$'))) {
      return Object.entries(cond).every(([op, arg]) => {
        if (op === '$in') return arg.includes(value ?? null);
        if (op === '$nin') return !arg.includes(value ?? null) && !(Array.isArray(value) && value.some((v) => arg.includes(v)));
        if (op === '$lt') return value != null && value < arg;
        throw new Error(`unsupported operator ${op}`);
      });
    }
    return (value ?? null) === (cond ?? null);
  });
}

function makeEntity(rows, seq) {
  const next = () => (seq.n++).toString(16).padStart(24, '0');
  return {
    rows,
    async create(data) { const record = { id: next(), ...data }; rows.push(record); return { ...record }; },
    async get(id) { const r = rows.find((x) => x.id === id); if (!r) throw new Error('not found'); return { ...r }; },
    async update(id, data) { Object.assign(rows.find((x) => x.id === id), data); },
    async filter(query, sort, limit = 50, _skip, fields) {
      let out = rows.filter((r) => matches(r, query || {}));
      const key = typeof sort === 'string' ? sort.replace(/^-/, '') : null;
      if (key) out = [...out].sort((a, b) => String(a[key] ?? '').localeCompare(String(b[key] ?? '')) * (sort.startsWith('-') ? -1 : 1));
      out = out.slice(0, limit);
      return out.map((r) => (fields ? Object.fromEntries(['id', ...fields].map((f) => [f, r[f]])) : { ...r }));
    },
    async updateMany(query, ops) {
      const hit = rows.filter((r) => matches(r, query));
      for (const r of hit) {
        for (const [k, v] of Object.entries(ops.$set || {})) r[k] = v;
        for (const [k, v] of Object.entries(ops.$inc || {})) r[k] = (r[k] || 0) + v;
        for (const [k, v] of Object.entries(ops.$addToSet || {})) { r[k] = r[k] || []; if (!r[k].includes(v)) r[k].push(v); }
      }
      return { updated: hit.length };
    },
  };
}

function makeWorld() {
  const seq = { n: 1 };
  const entities = Object.fromEntries(['IncidentOccurrence', 'SystemHealthIncident', 'Project', 'Account', 'ProjectVersion', 'SystemConfig']
    .map((name) => [name, makeEntity([], seq)]));
  entities.SystemConfig.rows.push({ id: 'cfg', system_health: { alerts_enabled: true, alert_recipients: ['admin@example.test'] } });
  entities.Account.rows.push({ id: ACCOUNT, name: 'Fictional Dealer' });
  entities.Project.rows.push({ id: NEW_PROJECT, name: 'Genesis AV', client_name: 'Osprey House', account_id: ACCOUNT });
  entities.ProjectVersion.rows.push({ id: 'ver-new', project_id: NEW_PROJECT, version_name: 'Original Design' });
  const emails = [];
  const client = {
    asServiceRole: { entities },
    integrations: { Core: { SendEmail: async (mail) => { emails.push(mail); } } },
  };
  return { client, entities, emails, seq };
}

// A historical group: 3 projects (P1 x2, P2, P3), 2 occurrences with no project. 18 days old, last alert 30h ago.
function seedHistoricalGroup(world, { status = 'open', lastAlertAgoMs = 30 * HOUR } = {}) {
  const now = Date.now();
  const key = `DATA_REQUEST_FAILED::production::${ACCOUNT}`;
  const group = {
    id: 'g00000000000000000000001', incident_reference: 'INC-261129-FICTNA', notification_group_key: key,
    first_detected_at: new Date(now - 18 * DAY).toISOString(), last_detected_at: new Date(now - 30 * HOUR).toISOString(),
    component: 'user_experience', operation: 'data:Project.filter', error_code: 'DATA_REQUEST_FAILED',
    severity: 'high', highest_severity: 'high', project_id: 'proj-old-1', project_name: 'Old Project One',
    diagnostic_summary: 'First occurrence summary, project one.', occurrence_count: 6,
    affected_production_accounts: [ACCOUNT], incident_status: status, resolved_at: status === 'resolved' ? new Date(now - DAY).toISOString() : null,
    initial_notification_claimed: status !== 'resolved', recurrence_claimed: false, critical_notification_sent: false,
    last_alert_sent_at: new Date(now - lastAlertAgoMs).toISOString(), notifications_sent_count: 1,
  };
  world.entities.SystemHealthIncident.rows.push(group);
  const projects = ['proj-old-1', 'proj-old-1', 'proj-old-2', 'proj-old-3', null, null];
  projects.forEach((project_id, i) => world.entities.IncidentOccurrence.rows.push({
    id: `o${i}`.padEnd(24, '0'), incident_id: group.id, incident_reference: group.incident_reference, notification_group_key: key,
    project_id, timestamp: new Date(now - (17 - i) * DAY).toISOString(), diagnostic_summary: `historic ${i}`,
  }));
  return group;
}

const failure = (overrides = {}) => ({
  component: 'user_experience', operation: 'data:Project.filter', error_code: 'DATA_REQUEST_FAILED', http_status: 500,
  severity: 'high', account_id: ACCOUNT, runtime_environment: 'production',
  diagnostic_summary: 'Current occurrence message.', frontend_build_id: 'build-fictional-42', ...overrides,
});

const field = (html, key) => {
  const m = html.match(new RegExp(`<tr data-field="${key}">.*?<td[^>]*>[^<]*</td><td[^>]*>([^<]*)</td>`, 's'));
  assert.ok(m, `field ${key} present`);
  return m[1];
};

// ── 1. Pure history summary ──
function testHistorySummary() {
  const rows = [
    { id: 'a', project_id: 'P1', timestamp: '2026-11-29T10:00:00Z' },
    { id: 'b', project_id: 'P1', timestamp: '2026-12-01T10:00:00Z' },
    { id: 'c', project_id: 'P2', timestamp: '2026-12-02T10:00:00Z' },
    { id: 'd', project_id: null, timestamp: '2026-12-03T10:00:00Z' },
    { id: 'e', project_id: 'NEW', timestamp: '2026-12-17T19:00:00Z' },
  ];
  const h = summariseOccurrenceHistory({ rows, counter: 5, currentProjectId: 'NEW' });
  assert.strictEqual(h.total, 5);
  assert.strictEqual(h.affectedProjects, 3);
  assert.strictEqual(h.otherProjectsAffected, 2);
  assert.strictEqual(h.unattributed, 1);
  assert.strictEqual(h.currentProjectOccurrences, 1, 'new project owns one occurrence, not the group total');
  assert.strictEqual(h.firstOccurrenceAt, '2026-11-29T10:00:00Z');
  assert.strictEqual(h.latestOccurrenceAt, '2026-12-17T19:00:00Z');
  assert.strictEqual(h.latestOccurrenceId, 'e');

  // Counter larger than linked rows: the difference is unattributed, never given to a project.
  const gap = summariseOccurrenceHistory({ rows: rows.slice(0, 3), counter: 10, currentProjectId: 'P2' });
  assert.strictEqual(gap.total, 10);
  assert.strictEqual(gap.unattributed, 7);
  assert.strictEqual(gap.currentProjectOccurrences, 1);

  // No project on the current occurrence.
  assert.strictEqual(summariseOccurrenceHistory({ rows, counter: 5, currentProjectId: null }).currentProjectOccurrences, null);

  // Truncated reads do not claim exact attribution counts.
  const part = summariseOccurrenceHistory({ rows, counter: 5000, truncated: true, currentProjectId: 'P1' });
  assert.strictEqual(part.complete, false);
  assert.strictEqual(part.unattributed, null);
  console.log('  ✓ History summary (12 assertions)');
}

// ── 2. Bounded paginated reader ──
async function testReader() {
  const rows = Array.from({ length: 450 }, (_, i) => ({ id: (1000 - i).toString().padStart(24, '0'), project_id: 'P', timestamp: 't' }));
  const entity = { async filter(query, _s, limit) { return rows.filter((r) => !query.id || r.id < query.id.$lt).slice(0, limit); } };
  const all = await readIncidentOccurrenceRows(entity, { incident_id: 'x' });
  assert.strictEqual(all.rows.length, 450);
  assert.strictEqual(all.truncated, false);
  const capped = await readIncidentOccurrenceRows(entity, { incident_id: 'x' }, { max: 200 });
  assert.strictEqual(capped.truncated, true, 'a capped read reports truncation');
  console.log('  ✓ Occurrence reader (3 assertions)');
}

// ── 3. Diagnostic clarity ──
function testDiagnosticClarity() {
  // An HTTP error / application error code alone is not a confirmed root cause.
  const d = describeDiagnosticStatus({ error_code: 'DATA_REQUEST_FAILED', http_status: 500, cause_classification: 'confirmed', workaround_available: true });
  assert.strictEqual(d.failure.state, 'confirmed');
  assert.strictEqual(d.rootCause.state, 'not_established', 'stored confirmed label is not shown as confirmed root cause');
  assert.strictEqual(d.recoveryAction.state, 'offered');
  assert.ok(/not proven/.test(d.recoveryAction.text), 'a Retry is offered, not proven');
  assert.strictEqual(d.recoveryDemonstrated.state, 'not_demonstrated');

  // A code whose evidence states the cause keeps its confirmed root cause.
  assert.strictEqual(describeDiagnosticStatus({ error_code: 'READINESS_GATE_FAILED', cause_classification: 'confirmed' }).rootCause.state, 'confirmed');
  assert.strictEqual(describeDiagnosticStatus({ error_code: 'OPERATION_STALLED', cause_classification: 'suspected' }).rootCause.state, 'suspected');
  assert.strictEqual(describeDiagnosticStatus({ error_code: 'ADI_OPTIMISATION_FAILED', cause_classification: 'unknown' }).rootCause.state, 'not_established');

  // Recovery is demonstrated only when attempted and successful.
  assert.strictEqual(describeDiagnosticStatus({ error_code: 'X', recovery_attempted: true, recovery_successful: true }).recoveryDemonstrated.state, 'demonstrated');
  assert.strictEqual(describeDiagnosticStatus({ error_code: 'X', recovery_attempted: false, recovery_successful: true }).recoveryDemonstrated.state, 'not_demonstrated');
  assert.strictEqual(describeDiagnosticStatus({ error_code: 'X', recovery_attempted: true, recovery_successful: false }).recoveryDemonstrated.state, 'attempted_failed');
  assert.strictEqual(describeDiagnosticStatus({ error_code: 'X', workaround_available: false }).recoveryAction.state, 'none');
  console.log('  ✓ Diagnostic clarity (10 assertions)');
}

// ── 4. Notification wording ──
function testWording() {
  assert.strictEqual(notificationHeading('send_reminder'), 'Recurring incident — new occurrence detected');
  assert.strictEqual(notificationHeading('send_initial'), 'New incident');
  assert.strictEqual(notificationHeading('send_recurrence'), 'Recurrence following resolution');
  const html = buildAlertEmailHtml({ reference: 'INC-X', component: 'c', operation: 'o', severity: 'high', diagnosticSummary: 's', identity: {}, environment: 'production', action: 'send_reminder', occurrenceCount: 3 });
  assert.ok(!/24-hour reminder/i.test(html), 'misleading 24-hour reminder heading removed');
  assert.ok(html.includes('Recurring incident — new occurrence detected'));
  // Without history the email says it is unavailable rather than inventing counts.
  assert.strictEqual(field(html, 'affected_projects'), 'Not available');
  assert.ok(buildEmailSubject({ environment: 'production', severity: 'high', action: 'send_reminder', error_code: 'DATA_REQUEST_FAILED' }).includes('recurring incident'));
  console.log('  ✓ Notification wording (7 assertions)');
}

// ── 5. Historical group + new occurrence on a newly created project (end to end) ──
async function testNewProjectOnHistoricalGroup() {
  const world = makeWorld();
  const group = seedHistoricalGroup(world);
  const historicRows = JSON.stringify(world.entities.IncidentOccurrence.rows);
  const firstDetected = group.first_detected_at;

  const result = await recordSystemIncident(world.client, failure({ project_id: NEW_PROJECT, version_id: 'ver-new' }));

  // Grouping unchanged: same group reused, no second group.
  assert.strictEqual(world.entities.SystemHealthIncident.rows.length, 1, 'no new incident group');
  assert.strictEqual(result.created, false);
  assert.strictEqual(group.occurrence_count, 7, 'counter incremented once');
  // Historical evidence untouched; one new occurrence appended.
  assert.strictEqual(group.first_detected_at, firstDetected);
  assert.strictEqual(group.project_id, 'proj-old-1', 'first-occurrence project preserved on the group');
  assert.strictEqual(group.diagnostic_summary, 'First occurrence summary, project one.');
  const rows = world.entities.IncidentOccurrence.rows;
  assert.strictEqual(rows.length, 7);
  assert.strictEqual(JSON.stringify(rows.slice(0, 6)), historicRows, 'historical occurrence records not rewritten');
  assert.strictEqual(rows[6].project_id, NEW_PROJECT);
  assert.strictEqual(rows[6].incident_id, group.id);
  assert.strictEqual(rows[6].frontend_build_id, 'build-fictional-42');

  // One email, correctly worded, history and current separate.
  assert.strictEqual(world.emails.length, 1, 'existing frequency control: one email');
  const mail = world.emails[0];
  assert.ok(mail.subject.includes('(recurring incident, new occurrence)'));
  assert.ok(!/reminder/i.test(mail.subject + mail.html), 'no reminder wording anywhere');
  assert.strictEqual(field(mail.html, 'incident_reference'), 'INC-261129-FICTNA');
  assert.ok(mail.html.includes('Recurring incident — new occurrence detected'));
  // History (cumulative).
  assert.strictEqual(field(mail.html, 'total_occurrences'), '7');
  assert.strictEqual(field(mail.html, 'affected_projects'), '4', 'three older projects plus the new one');
  assert.strictEqual(field(mail.html, 'unattributed_occurrences'), '2');
  assert.ok(field(mail.html, 'first_detected').startsWith(firstDetected.slice(0, 10)), 'first detected is the old group date');
  // Current occurrence (new project only).
  assert.ok(field(mail.html, 'project').startsWith('Genesis AV (Osprey House)'));
  assert.ok(field(mail.html, 'project').includes(NEW_PROJECT));
  assert.ok(field(mail.html, 'version').startsWith('Original Design'));
  assert.strictEqual(field(mail.html, 'project_occurrences'), '1 of 7 in this incident', 'new project is not credited with the group total');
  assert.strictEqual(field(mail.html, 'frontend_build'), 'build-fictional-42');
  assert.strictEqual(field(mail.html, 'backend_release'), 'Not recorded');
  assert.strictEqual(field(mail.html, 'acting_user'), 'Not recorded (occurrence records hold no user)');
  assert.ok(mail.html.includes('Current occurrence message.'));
  assert.ok(!mail.html.includes('First occurrence summary, project one.'), "group's first-occurrence text is not shown as current");
  // Diagnostics: failure confirmed, root cause not, recovery not demonstrated.
  assert.ok(field(mail.html, 'root_cause').startsWith('Not established'));
  assert.ok(field(mail.html, 'recovery_demonstrated').startsWith('Not demonstrated'));
  console.log('  ✓ New project on historical group (27 assertions)');
}

// ── 6. Frequency control: a second occurrence inside 24 hours sends nothing ──
async function testFrequencyControl() {
  const world = makeWorld();
  const group = seedHistoricalGroup(world, { lastAlertAgoMs: 2 * HOUR });
  await recordSystemIncident(world.client, failure({ project_id: NEW_PROJECT }));
  assert.strictEqual(world.emails.length, 0, 'within 24h of the last alert: recorded, not emailed');
  assert.strictEqual(group.occurrence_count, 7, 'still counted');
  assert.strictEqual(world.entities.IncidentOccurrence.rows.length, 7, 'still recorded');
  assert.strictEqual(determineNotificationAction({ initial_notification_claimed: true, highest_severity: 'high', incident_status: 'open', affected_production_accounts: [ACCOUNT], last_alert_sent_at: new Date(Date.now() - 25 * HOUR).toISOString() }, { severity: 'high', runtime_environment: 'production', account_id: ACCOUNT }),
    NOTIFICATION_ACTION.REMINDER, 'rule itself unchanged: 24h gap still triggers the recurring-incident notification');
  console.log('  ✓ Frequency control (4 assertions)');
}

// ── 7. Occurrences without project attribution ──
async function testUnattributed() {
  const world = makeWorld();
  const group = seedHistoricalGroup(world);
  await recordSystemIncident(world.client, failure({ project_id: null }));
  const html = world.emails[0].html;
  assert.strictEqual(field(html, 'project_occurrences'), 'Not applicable (no project attributed)');
  assert.strictEqual(field(html, 'project'), 'No project attributed to this occurrence');
  assert.strictEqual(field(html, 'unattributed_occurrences'), '3', 'two historic plus this one');
  assert.strictEqual(field(html, 'affected_projects'), '3', 'a missing project never counts as a project');
  assert.strictEqual(group.occurrence_count, 7);
  console.log('  ✓ Occurrences without project attribution (5 assertions)');
}

// ── 8. Recurrence following resolution ──
async function testRecurrenceAfterResolution() {
  const world = makeWorld();
  const group = seedHistoricalGroup(world, { status: 'resolved' });
  await recordSystemIncident(world.client, failure({ project_id: NEW_PROJECT }));
  assert.strictEqual(world.entities.SystemHealthIncident.rows.length, 1, 'resolved group reused, not duplicated');
  assert.strictEqual(group.incident_status, 'open', 'reopened by the existing recurrence rule');
  assert.strictEqual(world.emails.length, 1);
  assert.ok(world.emails[0].html.includes('Recurrence following resolution'));
  assert.ok(!world.emails[0].html.includes('Recurring incident — new occurrence detected'));
  assert.strictEqual(field(world.emails[0].html, 'total_occurrences'), '7');
  assert.strictEqual(field(world.emails[0].html, 'project_occurrences'), '1 of 7 in this incident');
  console.log('  ✓ Recurrence following resolution (6 assertions)');
}

// ── 9. A genuinely new incident ──
async function testNewIncident() {
  const world = makeWorld();
  await recordSystemIncident(world.client, failure({ project_id: NEW_PROJECT, error_code: 'RENDER_FAILED', http_status: null }));
  assert.strictEqual(world.entities.SystemHealthIncident.rows.length, 1);
  const html = world.emails[0].html;
  assert.ok(html.includes('New incident'));
  assert.strictEqual(field(html, 'total_occurrences'), '1');
  assert.strictEqual(field(html, 'project_occurrences'), '1 of 1 in this incident');
  assert.strictEqual(field(html, 'affected_projects'), '1');
  console.log('  ✓ New incident (5 assertions)');
}

console.log('\nHEALTH-21A incident presentation tests\n');
testHistorySummary();
await testReader();
testDiagnosticClarity();
testWording();
await testNewProjectOnHistoricalGroup();
await testFrequencyControl();
await testUnattributed();
await testRecurrenceAfterResolution();
await testNewIncident();
console.log('\n✅ All tests passed\n');