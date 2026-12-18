// BRIEF-02C acceptance: persistent footer, growing Installer's Comments, Edit Project
// without trial wording, collapsed Private Team Notes.
//
// These are structural tests against the real source (no browser). They prove the
// layout contract (which element scrolls, what stays fixed), the wiring and the
// protections; they cannot measure pixel heights. Scenarios A, B, C, D, I and J's
// "not obscured" aspects therefore also need the authenticated browser check listed
// in the report. Fixtures are fictional.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildProjectEditPayload } from '../src/components/projects/projectEditDiff.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const dialog = read('src/components/projects/NewProjectDialog.jsx');
const notes = read('src/components/projects/PrivateTeamNotes.jsx');
const field = read('src/components/projects/InstallerCommentsField.jsx');
const grow = read('src/components/projects/AutoGrowTextarea.jsx');
const editComments = read('src/components/projects/EditInstallerComments.jsx');
const clientBrief = read('src/components/projects/ClientBrief.jsx');

// The submit row and the scrolling body, as they appear in the form.
const form = dialog.slice(dialog.indexOf('<form onSubmit={handleSubmit}'), dialog.indexOf('</form>'));
const scrollStart = form.indexOf('overflow-y-auto');
const footerStart = form.indexOf('border-t border-[#DCDBD6]');

test('A. the dialogue is a fixed header, an independently scrolling body and a persistent footer', () => {
  const content = dialog.slice(dialog.indexOf('<DialogContent'), dialog.indexOf('<DialogHeader'));
  assert.match(content, /flex flex-col/);
  assert.match(content, /overflow-hidden/);
  assert.match(content, /max-h-\[90dvh\]/);
  assert.doesNotMatch(content, /overflow-y-auto/, 'the whole dialogue no longer scrolls');
  assert.ok(scrollStart > 0 && footerStart > scrollStart, 'footer follows the scroll body');
  // The footer is a sibling of the scroll body, not inside it, and not an overlay on it.
  const body = form.slice(scrollStart, footerStart);
  assert.doesNotMatch(body, /Create Project|Cancel/);
  assert.match(form.slice(footerStart), /shrink-0/);
  assert.doesNotMatch(form.slice(footerStart - 120, footerStart + 200), /\b(sticky|absolute|fixed)\b/, 'a flex footer cannot cover the final field');
});

test('B. the footer holds Cancel and Create Project with every existing disabled state and protection', () => {
  const footer = form.slice(footerStart);
  assert.match(footer, /Cancel/);
  assert.match(footer, /type="submit"/);
  assert.match(footer, /disabled=\{briefDirty \|\| !formData\.name \|\| createStatus === 'SUBMITTING' \|\| isSaving \|\| \(!isEditMode && \(!!briefCheck\.problem \|\| preparation\.busy\)\)\}/);
  assert.match(footer, /"Creating\.\.\."/);
  assert.match(footer, /"Create Project"/);
  // The buttons are still inside the form, so Enter and the submit protections are unchanged.
  assert.ok(dialog.indexOf('</form>') > dialog.indexOf('"Create Project"'));
  assert.match(dialog, /if \(creating\.current\) return;/);
  assert.match(dialog, /if\(briefDirty\)return;/);
});

test('J. validation messages and the edit error are shown beside the buttons, never below the fold', () => {
  const footer = form.slice(footerStart);
  assert.match(footer, /briefDirty&&<p/);
  assert.match(footer, /briefCheck\.problem/);
  assert.match(footer, /editError/);
  assert.match(footer, /role="alert"/);
  assert.doesNotMatch(form.slice(scrollStart, footerStart), /editError/);
});

test('J2. correspondence recovery and creation outcomes stay in their own scrolling area with their controls', () => {
  const panelBlock = dialog.slice(dialog.indexOf('<CreateProjectStatusPanel'), dialog.indexOf('<form onSubmit'));
  assert.match(panelBlock, /onRetryCorrespondence=\{retryCorrespondence\}/);
  const before = dialog.slice(dialog.indexOf('createStatus && createStatus !== \'SUBMITTING\''), dialog.indexOf('<CreateProjectStatusPanel'));
  assert.match(before, /min-h-0 flex-1 overflow-y-auto/);
});

test('C/D. Installer\'s Comments grows with its content, keeps paragraphs and its limit, and is never rewritten', () => {
  assert.match(grow, /el\.style\.height = 'auto'/);
  assert.match(grow, /el\.scrollHeight/);
  assert.match(grow, /overflow-hidden/);
  assert.match(grow, /addEventListener\('resize'/);
  assert.match(grow, /useIsoLayoutEffect\(fit, \[value\]\)/);
  assert.doesNotMatch(grow, /replace\(|trim\(|split\(/, 'the text is passed through untouched');
  assert.match(field, /rows=\{6\}/);
  assert.match(field, /INSTALLER_COMMENTS_MAX = 5000/);
  assert.match(field, /maxLength=\{INSTALLER_COMMENTS_MAX\}/);
  assert.match(field, /Explain your design recommendations, priorities or any changes you would make to the client's original request\./);
  assert.doesNotMatch(field, /InvokeLLM|interpret|base44/, 'nothing reinterprets the comments');
  // Backend limit is the same 5000.
  assert.match(read('base44/shared/projectCorrespondence.js'), /INSTALLER_COMMENTS_LIMIT = 5000/);
  // Creation and editing use the same field.
  assert.match(dialog, /<InstallerCommentsField value=\{installerComments\} onChange=\{setInstallerComments\} \/>/);
  assert.match(editComments, /<InstallerCommentsField/);
});

test('E. an existing project shows Client Brief, Installer\'s Comments, Original Correspondence then Private Team Notes, with no trial wording', () => {
  const edit = dialog.slice(dialog.indexOf('isEditMode ? ('), dialog.indexOf(') : (', dialog.indexOf('isEditMode ? (')));
  const order = ['<ProjectBrief ', '<EditInstallerComments ', '<OriginalCorrespondence '].map((s) => edit.indexOf(s));
  assert.ok(order.every((i) => i >= 0) && order[0] < order[1] && order[1] < order[2]);
  assert.ok(form.indexOf('<PrivateTeamNotes') > form.indexOf('<OriginalCorrespondence '));
  assert.doesNotMatch(edit, /<details/, 'the saved brief is no longer hidden behind an "optional" disclosure');
  for (const src of [dialog, clientBrief, field, notes, editComments, read('src/components/projects/OriginalCorrespondence.jsx')]) {
    assert.doesNotMatch(src, /Internal trial|fictional notes|Understand brief|trial|experimental/i);
  }
  // Original Correspondence stays a collapsed, read-only disclosure loaded on demand by the existing read action.
  const oc = read('src/components/projects/OriginalCorrespondence.jsx');
  assert.match(oc, /<details/);
  assert.doesNotMatch(oc, /<details[^>]*\bopen\b/);
  assert.match(oc, /action: 'read_correspondence'/);
  assert.match(oc, /state\.status === 'idle'/);
  assert.doesNotMatch(oc, /interpret|save_/);
});

test('E2. opening or editing a saved project makes no ADI request and shows no redundant preparation action', () => {
  // The edit path never imports or calls the preparation runner.
  const edit = dialog.slice(dialog.indexOf('isEditMode ? ('), dialog.indexOf(') : (', dialog.indexOf('isEditMode ? (')));
  assert.match(edit, /hidePrepareWhenSaved/);
  assert.doesNotMatch(edit, /preparation|ProjectBriefSection/);
  assert.match(clientBrief, /!\(hidePrepareWhenSaved&&filled\.length\)/);
  // Reading a saved project issues only 'read' / 'read_correspondence'; 'interpret' is reachable only from an explicit button.
  assert.doesNotMatch(editComments, /interpret/);
  const interpretCalls = clientBrief.match(/action:'interpret'/g) || [];
  assert.equal(interpretCalls.length, 1);
  assert.match(clientBrief, /onClick=\{understand\}/);
  assert.match(clientBrief, /Create Brief with ADI/);
});

test('H. a project without a prepared brief keeps its preparation and manual options', () => {
  assert.match(clientBrief, /Write a summary yourself/);
  assert.match(clientBrief, /Quick preferences/);
  assert.match(clientBrief, /pilot&&!readOnly&&!\(hidePrepareWhenSaved&&filled\.length\)/);
  // Other users of the editor (proposal wizard and editor) are unchanged: the flag defaults to off.
  assert.match(clientBrief, /hidePrepareWhenSaved=false/);
});

test('F. Private Team Notes is closed by default, marks that notes exist, and never shows them collapsed', () => {
  assert.match(notes, /<details/);
  assert.doesNotMatch(notes, /<details[^>]*\bopen\b/);
  assert.match(notes, /Notes added/);
  assert.match(notes, /hasNotes/);
  // The marker never prints the notes themselves.
  const summary = notes.slice(notes.indexOf('<summary'), notes.indexOf('</summary>'));
  assert.doesNotMatch(summary, /\{value\}/);
  // Used in creation and editing: one shared form field, placed after Status / Dolby / SPL.
  assert.equal((dialog.match(/<PrivateTeamNotes/g) || []).length, 1);
  assert.ok(form.indexOf('<PrivateTeamNotes') > form.indexOf('Target SPL'));
  assert.match(dialog, /onChange=\{\(notes\) => setFormData\(\(f\) => \(\{\.\.\.f, notes\}\)\)\}/);
});

test('G. saving unrelated edits never sends, clears or changes the notes', () => {
  const original = { name: 'Willow', client_name: 'A. Client', project_reference: '', project_status: 'prospective',
    room_length: '6.2', room_width: '4.5', room_height: '2.7', dolby_config: '7.1.4', target_spl: 105, amplifier_power: '', notes: 'Margin target 30%. Private.' };
  const edited = { ...original, client_name: 'A. Client Jr' };
  const { payload, hasChanges } = buildProjectEditPayload(original, edited);
  assert.equal(hasChanges, true);
  assert.deepEqual(Object.keys(payload), ['client_name']);
  assert.equal('notes' in payload, false);
  // Collapsing/expanding is purely presentational: the value is the form's, the disclosure holds no state of its own.
  assert.doesNotMatch(notes, /useState|useEffect|onToggle/);
  // Notes that were never touched and never loaded (empty both sides) are not written either.
  assert.equal(buildProjectEditPayload({ ...original, notes: '' }, { ...original, notes: '', client_name: 'X' }).payload.notes, undefined);
});

test('G2. private notes remain outside ADI preparation, writing and installer comments', () => {
  assert.doesNotMatch(read('src/components/projects/create/preparationRunner.js'), /\bnotes\b/);
  assert.doesNotMatch(read('src/components/projects/create/useBriefPreparation.js'), /form\.notes|\.notes\b/);
  assert.doesNotMatch(field + editComments, /\bnotes\b/);
  assert.match(notes, /Never used by ADI, proposals or client documents/);
  // No new permission, confirmation or consent interface was introduced. Judged on the
  // component's executable code (comments removed), not its documentation: it may import
  // only React, one icon and the plain Textarea, and opens nothing of its own.
  const code = notes.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const imports = [...code.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ['@/components/ui/textarea', 'lucide-react', 'react']);
  assert.doesNotMatch(code, /\bconfirm\s*\(|\balert\s*\(|\bprompt\s*\(|window\./);
  assert.doesNotMatch(code, /<(Dialog|AlertDialog|Popover|Modal|Sheet|Drawer)\b/);
  assert.doesNotMatch(code, /\bon(Submit|Click)=/, 'no confirm or accept control exists');
  assert.doesNotMatch(code, /<(Button|input type="checkbox")/, 'no consent control exists');
});

test('I. smaller laptops and phones: the body scrolls within the viewport and the footer respects the safe area', () => {
  assert.match(dialog, /max-h-\[90dvh\]/);
  assert.match(form, /env\(safe-area-inset-bottom\)/);
  assert.match(dialog, /pr-12/, 'the title clears the close button');
  // Two-column rows collapse to one on narrow screens (existing md: breakpoints retained).
  assert.match(form, /grid-cols-1 md:grid-cols-2/);
  assert.match(form, /grid-cols-1 md:grid-cols-3/);
});

test('K. creation, credit, duplicate-prevention and recovery safeguards are unchanged', () => {
  assert.match(dialog, /invoke\('createProfessionalProject', payload\)/);
  assert.match(dialog, /payload = pending \|\| \{ \.\.\.createPayload, request_id: crypto\.randomUUID\(\) \}/);
  assert.match(dialog, /sessionStorage\.setItem\(operationKey/);
  assert.match(dialog, /completeCorrespondence\(\{/);
  assert.match(dialog, /status === 'OUT_OF_CAPACITY'/);
  assert.match(dialog, /\.\.\.\(installerComments\.trim\(\) \? \{installer_comments:installerComments\.trim\(\)\} : \{\}\)/);
  assert.match(dialog, /\.\.\.\(correspondence\.trim\(\) \? \{original_correspondence:correspondence\.trim\(\)\} : \{\}\)/);
  // No second Save Brief action was added to creation.
  assert.doesNotMatch(read('src/components/projects/create/ProjectBriefSection.jsx'), /Save Brief/);
  assert.equal((dialog.match(/Save Brief/g) || []).length, 0);
  // No standard starting room.
  assert.doesNotMatch(dialog, /\b4\.5\b|\b6\.0\b|\b2\.4\b/);
});

test('K2. editing Installer\'s Comments uses the existing access-checked action, before any other write, and fails closed', () => {
  assert.match(dialog, /action: 'save_installer_comments'/);
  // BRIEF-02C.1: the same writes now run through one ordered sequence, comments first.
  const sequence = read('src/components/projects/editSaveSequence.js');
  assert.ok(sequence.indexOf('if (comments)') > 0 && sequence.indexOf('if (comments)') < sequence.indexOf('if (project)'));
  assert.ok(sequence.indexOf('if (project)') < sequence.indexOf('if (unit)'));
  assert.match(sequence, /Your other changes were not saved\./);
  assert.match(dialog, /commentsEdit\.loaded && commentsEdit\.draft\.trim\(\) !== commentsBaseline\.trim\(\)/);
  // The field only appears once the saved text has loaded, so existing comments can never be replaced blind.
  assert.match(editComments, /if \(state\.status !== 'loaded'\) \{/);
  assert.match(editComments, /action: 'read'/);
  const backend = read('base44/functions/manageClientBrief/entry.ts');
  assert.ok(backend.indexOf("body.action==='save_installer_comments'") > backend.indexOf('project.account_id!==account'));
});