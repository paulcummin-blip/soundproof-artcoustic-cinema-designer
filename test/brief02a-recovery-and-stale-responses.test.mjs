// BRIEF-02A acceptance: scenarios A–S (A–K recovery, L–M retrieval and separation,
// N–Q delayed responses and manual corrections, R–S incomplete room).
//
// Covers the frontend/backend interaction around partial project creation
// (project created, correspondence not confirmed), bounded correspondence recovery,
// read-only retrieval, delayed ADI responses against manual corrections, and
// completion of a project created without a measured room.
//
// Every ADI "response" below is a FABRICATED fixture. These tests prove what the
// application does with a response (ordering, protection of manual input, discard
// of stale answers); they say nothing about the quality of the live model.
// They are additive to, and do not replace, test/brief02-intelligent-creation.test.mjs,
// test/client-brief-pilot.test.mjs, test/room-dimensions-integrity.test.mjs and
// test/create-professional-project-safeguards.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  completeCorrespondence,
  attemptRecovery,
  saveCorrespondenceForProject,
  readRecovery,
  recoveryStorageKey,
  RECOVERY_ATTEMPTS,
} from '../src/components/projects/create/correspondenceRecovery.js';
import { createPreparationRunner } from '../src/components/projects/create/preparationRunner.js';
import { markManual } from '../src/components/projects/create/briefPreparationMerge.js';
import { correspondenceFingerprint, normaliseCorrespondenceText } from '../shared/correspondenceFingerprint.js';
import {
  ensureInitialCorrespondence,
  storeCorrespondenceResponse,
  readCorrespondence,
} from '../base44/shared/projectCorrespondence.js';
import { resolveRoomDimsIntegrity, roomDimsIntegrityBlocksCalculation } from '../src/components/utils/roomDimensionsIntegrity.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const memoryStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _m: m,
  };
};
const httpError = (status, code) => Object.assign(new Error('http'), { response: { status, data: { code } } });
const noSleep = async () => {};
const TEXT = 'Hi Sam,\r\n\r\nWe would like a dedicated cinema.\r\n\r\nKind regards, Jo';
const KEY = recoveryStorageKey('u1', 'a1');
const created = (extra = {}) => ({ status: 'SUCCESS', project: { id: 'p1' }, ...extra });
const fake = (rows = []) => ({
  filter: async (q) => rows.filter((r) => Object.entries(q).every(([k, v]) => r[k] === v)),
  create: async (d) => { const row = { id: `c${rows.length + 1}`, ...d }; rows.push(row); return row; },
  rows,
});

// ───────────────────────── Correspondence storage recovery ─────────────────────────

test('A. a confirmed save (matching fingerprint) needs no recovery and leaves nothing behind', async () => {
  const storage = memoryStorage();
  const calls = [];
  const out = await completeCorrespondence({
    result: created({ correspondence_saved: true, correspondence_fingerprint: correspondenceFingerprint(TEXT) }),
    submitted: TEXT, storage, key: KEY, invoke: async (p) => { calls.push(p); return {}; },
  });
  assert.equal(out.status, 'SAVED');
  assert.equal(calls.length, 0);
  assert.equal(storage._m.size, 0);
});

test('B. correspondence_saved:false is recovered against the EXISTING project, and only by save_correspondence', async () => {
  const storage = memoryStorage();
  const calls = [];
  let recordedBeforeFirstCall = null;
  const out = await completeCorrespondence({
    result: created({ correspondence_saved: false }), submitted: TEXT, storage, key: KEY, sleep: noSleep,
    invoke: async (p) => {
      calls.push(p);
      if (calls.length === 1) recordedBeforeFirstCall = readRecovery(storage, KEY);
      return { saved: true, fingerprint: correspondenceFingerprint(TEXT) };
    },
  });
  assert.equal(out.status, 'SAVED');
  assert.deepEqual(calls.map((c) => c.action), ['save_correspondence']);
  assert.equal(calls[0].project_id, 'p1');
  assert.equal(calls[0].text, normaliseCorrespondenceText(TEXT));
  assert.equal(recordedBeforeFirstCall?.project_id, 'p1', 'the submitted text is recorded before any recovery call');
  assert.equal(readRecovery(storage, KEY), null, 'cleared only after the outcome is known');
});

test('C. transient failures are retried within a fixed bound and then succeed', async () => {
  let n = 0;
  const out = await saveCorrespondenceForProject({
    projectId: 'p1', text: TEXT, sleep: noSleep,
    invoke: async () => { n += 1; if (n < 3) throw httpError(503); return { saved: true, fingerprint: correspondenceFingerprint(TEXT) }; },
  });
  assert.equal(out.status, 'SAVED');
  assert.equal(out.attempts, 3);
});

test('D. persistent failure is bounded, reports UNSAVED and keeps the submitted text', async () => {
  const storage = memoryStorage();
  let n = 0;
  const out = await completeCorrespondence({
    result: created({ correspondence_saved: false }), submitted: TEXT, storage, key: KEY, sleep: noSleep,
    invoke: async () => { n += 1; throw httpError(503); },
  });
  assert.equal(out.status, 'UNSAVED');
  assert.equal(n, RECOVERY_ATTEMPTS);
  const kept = readRecovery(storage, KEY);
  assert.equal(kept.text, normaliseCorrespondenceText(TEXT));
  assert.equal(kept.project_id, 'p1');
});

test('E. "Retry saving correspondence" completes the same project and then clears the record', async () => {
  const storage = memoryStorage();
  const down = await completeCorrespondence({
    result: created({ correspondence_saved: false }), submitted: TEXT, storage, key: KEY, sleep: noSleep,
    invoke: async () => { throw httpError(503); },
  });
  assert.equal(down.status, 'UNSAVED');
  const calls = [];
  const retried = await attemptRecovery({
    record: readRecovery(storage, KEY), storage, key: KEY, sleep: noSleep,
    invoke: async (p) => { calls.push(p); return { saved: true, fingerprint: correspondenceFingerprint(TEXT) }; },
  });
  assert.equal(retried.status, 'SAVED');
  assert.deepEqual(calls.map((c) => [c.action, c.project_id]), [['save_correspondence', 'p1']]);
  assert.equal(readRecovery(storage, KEY), null);
});

test('F. a "saved" answer for different text is a mismatch, never a confirmation', async () => {
  const storage = memoryStorage();
  const out = await completeCorrespondence({
    result: created({ correspondence_saved: false }), submitted: TEXT, storage, key: KEY, sleep: noSleep,
    invoke: async () => ({ saved: true, fingerprint: correspondenceFingerprint('Some other correspondence') }),
  });
  assert.equal(out.status, 'MISMATCH');
  // A creation response that claims "saved" with another text's fingerprint is also not trusted.
  const claimed = await completeCorrespondence({
    result: created({ correspondence_saved: true, correspondence_fingerprint: correspondenceFingerprint('x') }),
    submitted: TEXT, storage, key: KEY, sleep: noSleep,
    invoke: async () => ({ saved: true, fingerprint: correspondenceFingerprint(TEXT) }),
  });
  assert.equal(claimed.status, 'SAVED', 'verified by the recovery round trip, not by the unmatched claim');
});

test('G. the backend refuses different existing correspondence (409) and the browser reports it', async () => {
  const entity = fake();
  const base = { projectId: 'p1', accountId: 'a1', createdByName: 'Jo' };
  assert.equal((await storeCorrespondenceResponse(entity, { ...base, text: 'First text' })).http, 200);
  const other = await storeCorrespondenceResponse(entity, { ...base, text: 'A different text' });
  assert.equal(other.http, 409);
  assert.equal(other.body.code, 'CORRESPONDENCE_MISMATCH');
  assert.equal(entity.rows.length, 1);
  const out = await saveCorrespondenceForProject({
    projectId: 'p1', text: 'A different text', sleep: noSleep,
    invoke: async () => { throw httpError(409, 'CORRESPONDENCE_MISMATCH'); },
  });
  assert.equal(out.status, 'MISMATCH');
  assert.equal(out.attempts, 1);
});

test('H. a lost response is ambiguous: recovery retries and the backend never stores a second copy', async () => {
  const entity = fake();
  const args = { projectId: 'p1', accountId: 'a1', text: TEXT, createdByName: 'Jo' };
  let n = 0;
  const out = await saveCorrespondenceForProject({
    projectId: 'p1', text: TEXT, sleep: noSleep,
    invoke: async (p) => {
      n += 1;
      const res = await storeCorrespondenceResponse(entity, { ...args, text: p.text });
      if (n === 1) throw new Error('network response lost'); // the write landed, the answer did not
      return res.body;
    },
  });
  assert.equal(out.status, 'SAVED');
  assert.equal(entity.rows.length, 1);
  assert.equal(entity.rows[0].text, normaliseCorrespondenceText(TEXT));
});

test('I. a project the user can no longer reach is not retried and does not hold the dialog hostage', async () => {
  const storage = memoryStorage();
  let n = 0;
  const out = await completeCorrespondence({
    result: created({ correspondence_saved: false }), submitted: TEXT, storage, key: KEY, sleep: noSleep,
    invoke: async () => { n += 1; throw httpError(403, 'NO_ACCESS'); },
  });
  assert.equal(out.status, 'REFUSED');
  assert.equal(n, 1);
  assert.equal(readRecovery(storage, KEY), null);
});

test('J. ordinary creation without correspondence is untouched: no call, no stored record, no status', async () => {
  const storage = memoryStorage();
  let n = 0;
  const out = await completeCorrespondence({ result: created(), submitted: '   ', storage, key: KEY, invoke: async () => { n += 1; } });
  assert.equal(out.status, 'NONE');
  assert.equal(n, 0);
  assert.equal(storage._m.size, 0);
});

test('K. recovery cannot create a project, spend a credit or regenerate the brief', () => {
  const recovery = read('src/components/projects/create/correspondenceRecovery.js');
  assert.doesNotMatch(recovery, /createProfessionalProject|'interpret'|reconcileProjectCreation|InvokeLLM/);
  assert.match(recovery, /action: 'save_correspondence'/);
  const dialog = read('src/components/projects/NewProjectDialog.jsx');
  const retry = (dialog.match(/const retryCorrespondence = async \(\) => \{[\s\S]*?\n  \};/) || [''])[0];
  assert.ok(retry.length > 0);
  assert.match(retry, /attemptRecovery/);
  assert.doesNotMatch(retry, /createProfessionalProject|handleSubmit|prepare\(/);
  // The panel states the agreed wording and offers the agreed action.
  const panel = read('src/components/projects/CreateProjectStatusPanel.jsx');
  assert.match(panel, /Your project has been created, but the original correspondence could not be saved\./);
  assert.match(panel, /Retry saving correspondence/);
});

// ───────────────────────── Retrieval and separate stores ─────────────────────────

test('L. saved correspondence is retrieved read-only, with paragraphs intact and no AI call', async () => {
  const entity = fake();
  await ensureInitialCorrespondence(entity, { projectId: 'p1', accountId: 'a1', text: TEXT });
  await ensureInitialCorrespondence(entity, { projectId: 'p2', accountId: 'a1', text: 'Other project' });
  const records = await readCorrespondence(entity, { projectId: 'p1', accountId: 'a1' });
  assert.equal(records.length, 1);
  assert.match(records[0].text, /^Hi Sam,\n\nWe would like a dedicated cinema\.\n\nKind regards, Jo$/);
  assert.deepEqual(await readCorrespondence(entity, { projectId: 'p1', accountId: 'other-account' }), []);

  const ui = read('src/components/projects/OriginalCorrespondence.jsx');
  assert.match(ui, /action: 'read_correspondence'/);
  assert.match(ui, /whitespace-pre-wrap/);
  assert.match(ui, /Original Correspondence/);
  assert.match(ui, /onToggle/, 'loaded only when the dealer opens it');
  assert.doesNotMatch(ui, /'interpret'|InvokeLLM|save_correspondence|action: 'save/);
  const backend = read('base44/functions/manageClientBrief/entry.ts');
  const branch = backend.slice(backend.indexOf("if(body.action==='read_correspondence')"), backend.indexOf("if(body.action==='save_correspondence')"));
  assert.doesNotMatch(branch, /InvokeLLM|\.create\(|\.update|updateMany|\.delete/);
  // access checks (project, account, shared editing) run before this branch
  assert.ok(backend.indexOf('resolveAccountAccess') < backend.indexOf("body.action==='read_correspondence'"));
  assert.ok(backend.indexOf("return fail(403,'NO_ACCESS')") < backend.indexOf("body.action==='read_correspondence'"));
});

test('M. Original Correspondence, Installer\'s Comments, the Client Brief and Private Team Notes stay separate', () => {
  const backend = read('base44/functions/manageClientBrief/entry.ts');
  assert.match(backend, /installer_comments:typeof project\?\.installer_comments==='string'/);
  // BRIEF-02C: the read-only SavedInstallerComments became the editable EditInstallerComments
  // (same read action, same separation); the same assertions apply to it and its field.
  const comments = read('src/components/projects/EditInstallerComments.jsx') + read('src/components/projects/InstallerCommentsField.jsx');
  assert.match(comments, /installer_comments/);
  assert.match(comments, /Installer's Comments/);
  assert.doesNotMatch(comments, /\bnotes\b|approved_client_brief/);
  const dialog = read('src/components/projects/NewProjectDialog.jsx');
  assert.match(dialog, /<EditInstallerComments /);
  assert.match(dialog, /<OriginalCorrespondence /);
  // ADI preparation is never sent the private team notes.
  const runner = read('src/components/projects/create/preparationRunner.js');
  assert.doesNotMatch(runner, /\bnotes\b/);
  assert.match(runner, /action: 'interpret'/);
});

// ───────────────────────── Delayed ADI responses ─────────────────────────

const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const dims = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { metres: v, quote: `${k} ${v}`, kind: 'finished_internal' }]));

function harness(initial) {
  const state = {
    summary: { project: 'Mine' },
    form: { name: '', client_name: '', project_reference: '', room_length: '', room_width: '', room_height: '', ...initial?.form },
    sources: {},
    evidence: {},
    installer_comments: 'Installer wording',
    notes: 'private',
    ...initial,
  };
  const writes = [];
  const gate = deferred();
  const runner = createPreparationRunner({
    invoke: async () => gate.promise,
    getLatest: () => ({ summary: state.summary, form: state.form, sources: state.sources }),
    sinks: {
      summary: (fn) => { writes.push('summary'); state.summary = fn(state.summary); },
      formPatch: (p) => { writes.push('form'); state.form = { ...state.form, ...p }; },
      sources: (s) => { writes.push('sources'); state.sources = s; },
      evidence: (fn) => { writes.push('evidence'); state.evidence = fn(state.evidence); },
    },
  });
  return { state, writes, gate, runner };
}
const response = (over = {}) => ({
  additions: { project: 'ADI project line', priorities: 'ADI priorities' },
  identity: { project_name: 'ADI Name', client_name: 'ADI Client', project_reference: 'ADI-1' },
  dimensions: dims({ length: 6.2, width: 4.5, height: 2.7 }),
  ...over,
});

test('N. a dimension typed while ADI was reading survives the late answer', async () => {
  const h = harness();
  const pending = h.runner.prepare('email');
  h.state.form = { ...h.state.form, room_length: '6.5' };
  h.state.sources = markManual(h.state.sources, 'length');
  h.gate.resolve(response());
  const out = await pending;
  assert.equal(out.status, 'DONE');
  assert.equal(h.state.form.room_length, '6.5');
  assert.equal(h.state.sources.length, 'manual');
  assert.equal(h.state.form.room_width, '4.5');
  assert.equal(h.state.form.room_height, '2.7');
});

test('O. a superseded, cancelled or reopened-dialog answer is discarded without touching the form', async () => {
  const older = harness();
  const first = older.runner.prepare('first');
  const second = older.runner.prepare('second');
  older.gate.resolve(response());
  assert.equal((await first).status, 'STALE');
  assert.equal((await second).status, 'DONE');

  const closed = harness();
  const inFlight = closed.runner.prepare('email');
  closed.runner.cancel(); // dialog closed, another project opened, or the dialog reopened
  closed.gate.resolve(response());
  assert.equal((await inFlight).status, 'STALE');
  assert.deepEqual(closed.writes, [], 'no summary, form, source or evidence write at all');
  assert.equal(closed.state.form.name, '');
  assert.equal(closed.state.form.room_length, '');

  const failed = harness();
  const bad = failed.runner.prepare('email');
  failed.runner.cancel();
  failed.gate.resolve(null);
  assert.equal((await bad).status, 'STALE', 'a late failure of a cancelled request is not shown as an error either');
});

test('P. typed names, summary edits and installer comments are protected from a late answer', async () => {
  const h = harness({ form: { name: '' } });
  const pending = h.runner.prepare('email');
  h.state.form = { ...h.state.form, name: 'Typed project name', client_name: 'Typed client' };
  h.state.summary = { project: 'Mine, edited while waiting' };
  h.gate.resolve(response());
  await pending;
  assert.equal(h.state.form.name, 'Typed project name');
  assert.equal(h.state.form.client_name, 'Typed client');
  assert.equal(h.state.form.project_reference, 'ADI-1', 'only a blank identity field is filled');
  assert.ok(h.state.summary.project.startsWith('Mine, edited while waiting'), 'ADI wording is added after, never over, the installer\'s edit');
  assert.equal(h.state.installer_comments, 'Installer wording');
  assert.equal(h.state.notes, 'private');
  const runner = read('src/components/projects/create/preparationRunner.js');
  assert.doesNotMatch(runner, /installer_comments|\bnotes\b/);
});

test('Q. the dialog ends an outstanding request when the creation session changes', () => {
  const dialog = read('src/components/projects/NewProjectDialog.jsx');
  const effect = dialog.slice(dialog.indexOf('setBriefDirty(false);setCorrespondence'), dialog.indexOf('setBriefDirty(false);setCorrespondence') + 400);
  assert.match(effect, /preparation\.cancel\(\)/);
  const hook = read('src/components/projects/create/useBriefPreparation.js');
  assert.match(hook, /runnerRef\.current\.cancel\(\)/);
  assert.match(hook, /outcome\.status === 'STALE' \|\| !alive\.current/);
});

// ───────────────────────── Incomplete room ─────────────────────────

test('R. a project created without a measured room asks for dimensions, keeps what is known and invents nothing', () => {
  const partial = { id: 'p1', room_dimensions_pending: true, room_length: 6.2, room_width: undefined, room_height: undefined, room_dimensions_edited: false };
  const verdict = resolveRoomDimsIntegrity(partial);
  assert.deepEqual([...verdict.missingFields].sort(), ['height', 'width']);
  assert.equal(roomDimsIntegrityBlocksCalculation(verdict), true);

  const panel = read('src/components/state/RoomDimensionsRequired.jsx');
  assert.match(panel, /Room dimensions needed/);
  assert.match(panel, /Enter the finished internal dimensions of the room to begin your cinema design\./);
  assert.match(panel, /Save and open design/);
  assert.match(panel, /valid\(p\?\.\[k\]\) \? Number\(p\[k\]\) : null/, 'known values preserved, unknown stay blank');
  assert.doesNotMatch(panel, /4\.5|6\.0|2\.4/, 'no starting room is ever offered');

  const hydrator = read('src/components/state/ProjectDesignHydrator.jsx');
  const guard = hydrator.indexOf('room_dimensions_pending === true && unknownDimension');
  assert.ok(guard > 0);
  assert.ok(guard < hydrator.indexOf('hydrateProjectIntoAppState(merged'), 'the guard runs before any design hydration');
  assert.ok(guard < hydrator.indexOf('completeDesignHydration(projectId, {'));
});

test('S. completing the missing measurements opens the ordinary designer', () => {
  const panel = read('src/components/state/RoomDimensionsRequired.jsx');
  assert.match(panel, /room_dimensions_pending: false/);
  assert.match(panel, /room_dimensions_edited: true/);
  assert.match(panel, /invalidateProjectRead\(projectId\)/);
  assert.match(panel, /roomDimensionsPending: false/);
  assert.match(panel, /disabled=\{!complete \|\| saving\}/, 'cannot be saved until all three are valid');
  const gate = read('src/components/state/ProjectGate.jsx');
  const pendingBranch = gate.indexOf('roomDimensionsPending === true');
  const hydratorMount = gate.indexOf('<ProjectDesignHydrator');
  assert.ok(pendingBranch > 0 && pendingBranch < hydratorMount, 'the hydrator only mounts once the dimensions are known');
  const completed = { id: 'p1', room_dimensions_pending: false, room_dimensions_edited: true, room_length: 6.2, room_width: 4.5, room_height: 2.7 };
  assert.equal(roomDimsIntegrityBlocksCalculation(resolveRoomDimsIntegrity(completed)), false);
});