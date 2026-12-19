import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  applyContextEdits, normaliseRemovedQuestionIds, removalsApplied, recordedIntentFromContext,
} from '../../base44/shared/designContext/designContextModel.js';
import {
  draftChanges, loadDraft, markRemoved, revertItem, setAnswer, setNote, setNoReason, summariseDraft,
} from '../components/projects/designContext/designContextEditModel.js';

const read = (path) => fs.readFileSync(path, 'utf8');
const item = (id, answer, status = 'answered') => ({
  question_id: id, question: `Q ${id}`, area: `Area ${id}`, status, answer: status === 'answered' ? answer : null,
  decision_fingerprint: `fp-${id}`, answered_at: '2026-01-01T00:00:00Z', answered_by: 'Dealer',
});
const RECORD = { context_items: [item('a', 'Alpha'), item('b', 'Bravo'), item('c', null, 'no_reason')], project_context: 'Family cinema' };

test('an unedited draft is not dirty and sends nothing', () => {
  const baseline = loadDraft(RECORD);
  const changes = draftChanges(baseline, loadDraft(RECORD));
  assert.equal(changes.dirty, false);
  assert.deepEqual(changes.incoming, []);
  assert.deepEqual(changes.removedIds, []);
});

test('a correction sends only that answer, and unrelated answers and the note are preserved by the merge', () => {
  const baseline = loadDraft(RECORD);
  const draft = setAnswer(baseline, 'a', 'Alpha corrected');
  const changes = draftChanges(baseline, draft);
  assert.deepEqual(changes.incoming.map((entry) => [entry.question_id, entry.answer]), [['a', 'Alpha corrected']]);
  const merged = applyContextEdits(RECORD.context_items, changes.incoming, changes.removedIds);
  assert.equal(merged.length, 3);
  assert.equal(merged.find((entry) => entry.question_id === 'a').answer, 'Alpha corrected');
  assert.equal(merged.find((entry) => entry.question_id === 'b').answer, 'Bravo');
  assert.equal(merged.find((entry) => entry.question_id === 'c').status, 'no_reason');
  assert.equal(changes.noteChanged, false);
});

test('a no-reason confirmation is recorded without an answer', () => {
  const baseline = loadDraft(RECORD);
  const changes = draftChanges(baseline, setNoReason(baseline, 'b'));
  assert.equal(changes.incoming[0].status, 'no_reason');
  assert.equal(changes.incoming[0].answer, null);
  const merged = applyContextEdits(RECORD.context_items, changes.incoming, []);
  assert.deepEqual(recordedIntentFromContext(merged), ['Area a: Alpha']);
});

test('removal deletes the item entirely and it no longer reaches document generation', () => {
  const baseline = loadDraft(RECORD);
  const changes = draftChanges(baseline, markRemoved(baseline, 'a'));
  assert.deepEqual(changes.removedIds, ['a']);
  const merged = applyContextEdits(RECORD.context_items, changes.incoming, changes.removedIds);
  assert.equal(merged.some((entry) => entry.question_id === 'a'), false);
  assert.equal(merged.length, 2);
  assert.equal(removalsApplied({ context_items: merged }, ['a']), true);
  assert.equal(removalsApplied(RECORD, ['a']), false, 'a record that still holds the answer is not a confirmed removal');
  assert.equal(recordedIntentFromContext(merged).some((line) => line.includes('Alpha')), false);
  // Undo before saving puts it back untouched.
  assert.equal(draftChanges(baseline, markRemoved(markRemoved(baseline, 'a'), 'a', false)).dirty, false);
});

test('removal of a no-reason confirmation and of every item leaves an empty, valid set', () => {
  const baseline = loadDraft(RECORD);
  let draft = baseline;
  ['a', 'b', 'c'].forEach((id) => { draft = markRemoved(draft, id); });
  const changes = draftChanges(baseline, draft);
  assert.deepEqual(changes.removedIds.sort(), ['a', 'b', 'c']);
  assert.deepEqual(applyContextEdits(RECORD.context_items, [], changes.removedIds), []);
});

test('design notes can be added, edited and removed independently of the answers', () => {
  const baseline = loadDraft(RECORD);
  assert.equal(draftChanges(baseline, setNote(baseline, 'Edited note')).noteChanged, true);
  const cleared = draftChanges(baseline, setNote(baseline, '   '));
  assert.equal(cleared.noteChanged, true);
  assert.deepEqual(cleared.incoming, []);
  const empty = loadDraft(null);
  assert.equal(draftChanges(empty, setNote(empty, 'First note')).savable, true);
  assert.equal(draftChanges(empty, empty).dirty, false);
});

test('an answer left empty cannot be saved, and reverting restores the saved wording', () => {
  const baseline = loadDraft(RECORD);
  const blank = setAnswer(baseline, 'a', '  ');
  const changes = draftChanges(baseline, blank);
  assert.deepEqual(changes.invalidIds, ['a']);
  assert.equal(changes.savable, false);
  assert.equal(draftChanges(baseline, revertItem(blank, baseline, 'a')).dirty, false);
});

test('removed ids are cleaned and an empty context is still reachable', () => {
  assert.deepEqual(normaliseRemovedQuestionIds([' a ', 'a', '', null, 7, 'b']), ['a', 'b']);
  assert.deepEqual(normaliseRemovedQuestionIds('a'), []);
  assert.equal(summariseDraft(loadDraft(null)), 'Nothing saved');
  assert.equal(summariseDraft(loadDraft(RECORD)), '3 answers \u00b7 design note');
});

test('editing one version never changes another: every write names exactly one version', () => {
  const v1 = loadDraft({ context_items: [item('a', 'Version one')], project_context: 'Note one' });
  const v2 = loadDraft({ context_items: [item('a', 'Version two')], project_context: 'Note two' });
  const changes = draftChanges(v1, markRemoved(v1, 'a'));
  const mergedV1 = applyContextEdits([item('a', 'Version one')], changes.incoming, changes.removedIds);
  assert.equal(mergedV1.length, 0);
  assert.equal(v2.items[0].answer, 'Version two', 'the other version draft is untouched');
  const hook = read('src/components/projects/designContext/useVersionDesignContext.js');
  assert.match(hook, /project_id: projectId, version_id: versionId, read_only: true/);
  assert.match(hook, /projectId, versionId,/);
  const save = read('base44/functions/saveDesignContext/entry.ts');
  assert.match(save, /readContextRecord\(entities, project_id, version_id/);
  assert.match(save, /updateMany\(\{ id: existing\.id, account_id: accountId,\s*project_id, version_id/);
});

test('the save function deletes explicitly, verifies the deletion and preserves the note when none is sent', () => {
  const save = read('base44/functions/saveDesignContext/entry.ts');
  assert.match(save, /removed_question_ids/);
  assert.match(save, /applyContextEdits\(existingItems, incomingItems, removedIds\)/);
  assert.match(save, /!removalsApplied\(confirmed, removedIds\)/);
  assert.match(save, /hasOwnProperty\.call\(body \|\| \{\}, 'project_context'\)/);
  const client = read('src/components/adi/designContext/saveAndVerifyDesignContext.js');
  assert.match(client, /removed_question_ids/);
  assert.match(client, /removedQuestionIds\.some/);
});

test('Design Context sits directly below Installer\'s Comments, collapsed, with no AI or discovery', () => {
  const dialog = read('src/components/projects/NewProjectDialog.jsx');
  const comments = dialog.indexOf('<EditInstallerComments');
  const section = dialog.indexOf('<DesignContextSection');
  const correspondence = dialog.indexOf('<OriginalCorrespondence');
  assert.ok(comments > 0 && comments < section && section < correspondence);
  const sectionSource = read('src/components/projects/designContext/DesignContextSection.jsx');
  assert.match(sectionSource, /<details/);
  assert.doesNotMatch(sectionSource, /<details[^>]*\bopen\b(?!=)/, 'collapsed by default');
  for (const file of ['DesignContextSection.jsx', 'useVersionDesignContext.js', 'DesignContextItemRow.jsx', 'DesignNoteField.jsx']) {
    const source = read(`src/components/projects/designContext/${file}`);
    assert.doesNotMatch(source, /InvokeLLM|generateProposal|generateReportDesignIntent|publishEngineering/, file);
  }
  const hook = read('src/components/projects/designContext/useVersionDesignContext.js');
  assert.match(hook, /enabled \|\| !projectId|!enabled \|\| !projectId/, 'nothing is read until the section is opened');
  assert.match(hook, /read_only: true/);
  // Private Team Notes and the other sources stay separate components.
  assert.match(dialog, /<PrivateTeamNotes/);
  assert.match(dialog, /<ProjectBrief /);
});

test('Technical Report creation still reads context read-only, and proposals carry the saved note', () => {
  const resolve = read('src/components/adi/designContext/resolveSavedDesignContext.js');
  assert.match(resolve, /read_only: true/);
  assert.doesNotMatch(resolve, /saveDesignContext/);
  const proposal = read('base44/functions/generateProposal/entry.ts');
  assert.match(proposal, /project_context: \$\{designNote\}/);
  const intent = read('base44/shared/reportDesignIntent/buildReportDesignIntentAttempt.js');
  assert.match(intent, /readContextRecord/);
});

test('Private Team Notes never reach context writing', () => {
  for (const file of ['base44/functions/saveDesignContext/entry.ts', 'base44/shared/designContext/designContextModel.js',
    'src/components/projects/designContext/designContextEditModel.js']) {
    assert.doesNotMatch(read(file), /\bnotes\b\s*[:=]\s*project|project\.notes|formData\.notes/, file);
  }
});