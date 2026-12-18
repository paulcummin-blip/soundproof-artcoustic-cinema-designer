// BRIEF-02C.1 acceptance: Installer's Comments loading failure and Edit Project partial
// save outcomes. Fictional fixtures; failures are simulated in isolation (no live
// project, credit, AI request or document is touched).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runEditSave, classifyWriteError } from '../src/components/projects/editSaveSequence.js';
import { decideInstallerCommentsWrite } from '../base44/shared/projectCorrespondence.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const answered = (status, code) => Object.assign(new Error('request failed'), { response: { status, data: code ? { code } : {} } });
const noAnswer = () => new Error('Network Error');

// Counting steps: each records how often it ran.
function steps({ comments, project, unit } = {}) {
  const calls = { comments: 0, project: 0, unit: 0 };
  const wrap = (name, behaviour) => (behaviour === undefined ? null : async () => {
    calls[name] += 1;
    if (behaviour instanceof Error) throw behaviour;
    return behaviour;
  });
  return { calls, run: () => runEditSave({ comments: wrap('comments', comments), project: wrap('project', project), unit: wrap('unit', unit) }) };
}
const record = { id: 'p-fictional', name: 'Birchwood Cinema' };

// ───────────────────────── A–G: save outcomes ─────────────────────────

test('A. comments refused before anything else: nothing else is attempted and the message is accurate', async () => {
  for (const [err, kind] of [[answered(403, 'NO_ACCESS'), 'refused'], [answered(400, 'INVALID'), 'refused']]) {
    const s = steps({ comments: err, project: record, unit: { saved: true } });
    const r = await s.run();
    assert.equal(r.ok, false);
    assert.deepEqual(r.confirmed, { comments: false, project: false, unit: false });
    assert.deepEqual(s.calls, { comments: 1, project: 0, unit: 0 });
    assert.equal(r.message, "Installer's Comments could not be saved. Your other changes were not saved. Please try again.");
    assert.equal(classifyWriteError(err), kind);
  }
});

test('A2. comments changed by someone else are never overwritten and the dealer is told why', async () => {
  const s = steps({ comments: answered(409, 'STALE'), project: record });
  const r = await s.run();
  assert.equal(s.calls.project, 0);
  assert.match(r.message, /were changed by someone else/);
  assert.match(r.message, /Your text is still in the form/);
  assert.doesNotMatch(r.message, /^(Installer's Comments|Project details)( and project details)? saved\./, 'does not claim anything was saved');
});

test('A3. an uncertain comments outcome is never reported as a confirmed failure or success', async () => {
  for (const err of [noAnswer(), answered(500), answered(503, 'BRIEF_UNAVAILABLE'), answered(408)]) {
    const s = steps({ comments: err, project: record });
    const r = await s.run();
    assert.equal(r.confirmed.comments, false);
    assert.equal(s.calls.project, 0);
    assert.equal(r.message, "We could not confirm whether Installer's Comments were saved. Your other changes were not saved. Please try again.");
    assert.doesNotMatch(r.message, /could not be saved/);
  }
});

test('B. comments saved, project update refused: the dealer is told comments ARE saved and the rest is outstanding', async () => {
  const s = steps({ comments: { ok: true }, project: answered(403, 'NO_ACCESS'), unit: { saved: true } });
  const r = await s.run();
  assert.equal(r.ok, false);
  assert.deepEqual(r.confirmed, { comments: true, project: false, unit: false });
  assert.equal(s.calls.unit, 0);
  assert.equal(r.message, "Installer's Comments saved. Your other project changes could not be saved. The measurement unit change was not saved either. Please try again.");
  assert.doesNotMatch(r.message, /[Nn]othing/);
  const plain = await steps({ comments: { ok: true }, project: answered(400) }).run();
  assert.equal(plain.message, "Installer's Comments saved. Your other project changes could not be saved. Please try again.");
});

test('B2. comments saved, project update uncertain: not reported as failed', async () => {
  const r = await steps({ comments: {}, project: noAnswer() }).run();
  assert.equal(r.confirmed.comments, true);
  assert.equal(r.confirmed.project, false);
  assert.equal(r.message, "Installer's Comments saved. We could not confirm whether your other project changes were saved. Please try again.");
});

test('B3. a project update refused with no comments change says only that', async () => {
  const r = await steps({ project: answered(403) }).run();
  assert.equal(r.message, 'Your project changes could not be saved. Please try again.');
});

test('C. project details saved, measurement preference not saved: the saved work is reported and the record propagated', async () => {
  for (const unit of [{ saved: false, localOnly: true }, new Error('hydrate failed')]) {
    const s = steps({ project: record, unit });
    const r = await s.run();
    assert.equal(r.ok, false);
    assert.deepEqual(r.confirmed, { comments: false, project: true, unit: false });
    assert.equal(r.updated, record, 'the confirmed record is returned so surfaces refresh');
    assert.match(r.message, /^Project details saved\. The measurement unit could not be saved to the project/);
    assert.match(r.message, /applies on this device only/);
  }
  const all = await steps({ comments: {}, project: record, unit: { saved: false } }).run();
  assert.match(all.message, /^Installer's Comments and project details saved\. /);
});

test('D. a save that committed with a lost response: the retry is answered as saved without a second write', () => {
  // Retry sends the same text with the baseline the edit started from. The server already holds it.
  assert.equal(decideInstallerCommentsWrite({ current: 'Prefer a front-pair bass layout.', expected: 'Original view.', text: 'Prefer a front-pair bass layout.' }), 'ALREADY_SAVED');
  // Whitespace-only differences do not matter (the server stores the trimmed text).
  assert.equal(decideInstallerCommentsWrite({ current: 'Same text', expected: 'Old', text: '  Same text \n' }), 'ALREADY_SAVED');
  assert.equal(classifyWriteError(noAnswer()), 'uncertain');
});

test('D2. a retry never overwrites a newer change by another user', () => {
  assert.equal(decideInstallerCommentsWrite({ current: 'Colleague rewrote this.', expected: 'Original view.', text: 'My revision.' }), 'STALE');
  assert.equal(decideInstallerCommentsWrite({ current: 'Original view.', expected: 'Original view.', text: 'My revision.' }), 'WRITE');
  assert.equal(decideInstallerCommentsWrite({ current: undefined, expected: '', text: 'First comments.' }), 'WRITE');
  assert.equal(decideInstallerCommentsWrite({ current: null, expected: '', text: '' }), 'ALREADY_SAVED');
  // A caller that sends no baseline keeps the earlier behaviour.
  assert.equal(decideInstallerCommentsWrite({ current: 'Anything', text: 'x' }), 'WRITE');
});

test('E. a retry after a partial save repeats only the outstanding write', async () => {
  let projectAttempt = 0;
  const calls = { comments: 0, project: 0 };
  // Mirrors the dialog: after the first run confirmed the comments, the next run is given no comments step.
  const first = await runEditSave({
    comments: async () => { calls.comments += 1; },
    project: async () => { calls.project += 1; projectAttempt += 1; throw answered(403); },
  });
  assert.equal(first.confirmed.comments, true);
  const confirmedText = 'Recommend two front subwoofers.';
  const dialog = read('src/components/projects/NewProjectDialog.jsx');
  assert.match(dialog, /const commentsBaseline = commentsConfirmed \?\? commentsEdit\.saved;/);
  assert.match(dialog, /if \(result\.confirmed\.comments\) setCommentsConfirmed\(commentsDraft\.trim\(\)\);/);
  // With the confirmed text as the baseline the draft equals it, so no comments step is built.
  const commentsChanged = confirmedText.trim() !== (confirmedText ?? '').trim();
  assert.equal(commentsChanged, false);
  const second = await runEditSave({ comments: commentsChanged ? async () => { calls.comments += 1; } : null, project: async () => { calls.project += 1; return record; } });
  assert.equal(second.ok, true);
  assert.deepEqual(calls, { comments: 1, project: 2 });
  assert.equal(projectAttempt, 1);
  // Confirmed project details become the baseline too, so a later unit retry does not resend them.
  assert.match(dialog, /if \(result\.confirmed\.project\) setOriginalFormData\(savingForm\);/);
  assert.match(dialog, /if \(result\.confirmed\.unit\) setOriginalUnit\(unit\);/);
});

test('F. only Installer\'s Comments changed: no project or unit write, no record propagated', async () => {
  const s = steps({ comments: { ok: true } });
  const r = await s.run();
  assert.equal(r.ok, true);
  assert.deepEqual(s.calls, { comments: 1, project: 0, unit: 0 });
  assert.equal(r.updated, null);
  assert.equal(r.message, null);
});

test('G. an unrelated project change with unchanged comments writes no comments', async () => {
  const s = steps({ project: record });
  const r = await s.run();
  assert.equal(r.ok, true);
  assert.deepEqual(s.calls, { comments: 0, project: 1, unit: 0 });
  assert.equal(r.updated, record);
  // The dialog builds no comments step unless the text differs from the confirmed or loaded baseline,
  // and never when the saved text could not be read.
  const dialog = read('src/components/projects/NewProjectDialog.jsx');
  assert.match(dialog, /const commentsChanged = commentsEdit\.loaded && commentsEdit\.draft\.trim\(\) !== commentsBaseline\.trim\(\);/);
  assert.match(dialog, /comments: commentsChanged \? \(\) => invokeBrief\(/);
});

test('H. every write confirmed: everything is saved and the dialogue may close', async () => {
  const r = await steps({ comments: {}, project: record, unit: { saved: true } }).run();
  assert.equal(r.ok, true);
  assert.deepEqual(r.confirmed, { comments: true, project: true, unit: true });
  const dialog = read('src/components/projects/NewProjectDialog.jsx');
  const failBranch = dialog.slice(dialog.indexOf('if (!result.ok) {'), dialog.indexOf('onOpenChange(false);', dialog.indexOf('if (!result.ok) {')));
  assert.match(failBranch, /setEditError\(result\.message\)/);
  assert.match(failBranch, /return;/, 'the dialogue stays open with every unsaved value');
  assert.doesNotMatch(failBranch, /setFormData|setCommentsEdit|setCommentsConfirmed\(null\)|onOpenChange/, 'no form value is cleared');
});

test('classifyWriteError: definite refusals, stale text and uncertain outcomes', () => {
  for (const s of [400, 401, 403, 404, 422, 429]) assert.equal(classifyWriteError(answered(s)), 'refused', String(s));
  for (const s of [408, 500, 502, 503, 504]) assert.equal(classifyWriteError(answered(s)), 'uncertain', String(s));
  assert.equal(classifyWriteError(answered(409, 'STALE')), 'stale');
  assert.equal(classifyWriteError(answered(409, 'OTHER')), 'refused');
  assert.equal(classifyWriteError(noAnswer()), 'uncertain');
  assert.equal(classifyWriteError(undefined), 'uncertain');
});

// ───────────────────────── Loading failure ─────────────────────────

test('L. Installer\'s Comments loading, empty and failed are three different states', () => {
  const comp = read('src/components/projects/EditInstallerComments.jsx');
  const status = read('src/components/projects/InstallerCommentsLoadState.jsx');
  assert.match(comp, /status: 'loading'/);
  assert.match(comp, /status: 'loaded'/);
  assert.match(comp, /status: 'failed'/);
  // A failed read and a response without the comments field are failures, never "no comments".
  assert.match(comp, /\.catch\(\(\) => \{\s*if \(live\) setState\(\{ status: 'failed'/);
  assert.match(comp, /text === null \? \{ status: 'failed'/);
  // An existing project with no comments loads as an empty string and shows the empty field.
  assert.match(comp, /typeof res\.data\.installer_comments === 'string' \? res\.data\.installer_comments : null/);
  // The editable field is rendered only when loaded.
  assert.match(comp, /if \(state\.status !== 'loaded'\) \{\s*return <InstallerCommentsLoadState/);
  assert.match(status, /Installer's Comments could not be loaded\./);
  assert.match(status, />\s*Retry\s*</);
  assert.match(status, /type="button"/, 'Retry never submits the project form');
  assert.match(status, /Loading Installer's Comments/);
  assert.doesNotMatch(status, /InstallerCommentsField|<textarea|Textarea/i, 'no empty field while unverified');
});

test('L2. a failed read offers Retry through the same access-checked read, with no extra read otherwise and no AI', () => {
  const comp = read('src/components/projects/EditInstallerComments.jsx');
  assert.equal((comp.match(/functions\.invoke\(/g) || []).length, 1, 'one read call site');
  assert.match(comp, /action: 'read'/);
  assert.match(comp, /\[projectId, versionId, attempt\]/, 'refetches only when the project changes or Retry is pressed');
  assert.match(comp, /onRetry=\{retry\}/);
  for (const f of ['EditInstallerComments.jsx', 'InstallerCommentsLoadState.jsx', 'editSaveSequence.js']) {
    const src = read(`src/components/projects/${f}`);
    assert.doesNotMatch(src, /InvokeLLM|integrations|interpret|\bnotes\b/);
  }
});

test('L3. a failed read leaves the saved comments untouched and other changes still saveable', () => {
  const comp = read('src/components/projects/EditInstallerComments.jsx');
  // Reported to the dialog as not loaded: the dialog builds no comments write for it.
  assert.match(comp, /loaded: state\.status === 'loaded', failed: state\.status === 'failed'/);
  const dialog = read('src/components/projects/NewProjectDialog.jsx');
  assert.match(dialog, /commentsEdit\.loaded && commentsEdit\.draft/);
  assert.match(read('src/components/projects/InstallerCommentsLoadState.jsx'), /Your other project details can still be saved\./);
  // The Retry's re-read replaces the state only with what the server returns; it never writes.
  assert.doesNotMatch(comp, /save_installer_comments/);
});

test('S. the save action compares with the text the edit started from before writing', () => {
  const backend = read('base44/functions/manageClientBrief/entry.ts');
  const block = backend.slice(backend.indexOf("body.action==='save_installer_comments'"), backend.indexOf('const current=currentBrief(project)'));
  assert.match(block, /decideInstallerCommentsWrite\(\{current:project\.installer_comments,expected:body\.expected_installer_comments,text\}\)/);
  assert.ok(block.indexOf("decision==='STALE'") < block.indexOf('updateMany'));
  assert.ok(block.indexOf("decision==='ALREADY_SAVED'") < block.indexOf('updateMany'));
  assert.match(block, /fail\(409,'STALE'\)/);
  // The dialog names the baseline it started from.
  assert.match(read('src/components/projects/NewProjectDialog.jsx'), /expected_installer_comments: commentsBaseline,/);
});

test('P. protections: no new persistence, no extra button, Original Correspondence and Private Team Notes untouched', () => {
  const dialog = read('src/components/projects/NewProjectDialog.jsx');
  assert.equal((dialog.match(/type="submit"/g) || []).length, 1, 'one Save Changes / Create Project button');
  assert.doesNotMatch(read('src/components/projects/editSaveSequence.js'), /entities|base44|fetch\(|localStorage|sessionStorage/);
  assert.doesNotMatch(dialog.slice(dialog.indexOf('runEditSave({'), dialog.indexOf('if (!result.ok)')), /\bnotes\b|approved_client_brief|original_correspondence/);
  assert.match(dialog, /<OriginalCorrespondence /);
});