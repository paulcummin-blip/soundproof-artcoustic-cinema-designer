// ADI-INT-01.2 — the two settings scopes of Language & Region.
//
// These are standing interface and safety requirements, so a failure here is a
// regression defect: the British English master, the preference hierarchy and
// the designer's active context are never changed by this interface.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { MASTER, preferences } from '../base44/shared/international/policy.js';
import { languageLabel } from '../src/components/i18n/languageLabels.js';
import {
  confirmationMessage, createLoadGate, isProjectOverride, matchesProjectSearch,
  projectOptionLabel, saveLabel,
} from '../src/components/i18n/languagePreferenceModel.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const PAGE = 'src/pages/Language.jsx';
const UI = [
  PAGE,
  'src/components/i18n/LanguageHeader.jsx',
  'src/components/i18n/ProjectSwitcher.jsx',
  'src/components/i18n/UnsavedChangesDialog.jsx',
];

function table(...rows) {
  return {
    rows,
    create: async row => { rows.unshift(structuredClone(row)); return row; },
    filter: async (query, sort, limit) => rows
      .filter(row => Object.keys(query).every(key => query[key] === row[key]))
      .slice(0, limit),
  };
}

const PROJECTS = [
  { id: 'p1', account_id: 'a', name: 'Cable Smart', client_name: 'Leigh', project_reference: 'Cinema Room' },
  { id: 'p2', account_id: 'a', name: 'Genesis AV', client_name: 'Osprey House', project_reference: 'Cinema Room' },
  { id: 'p3', account_id: 'a', name: 'Rydal Mount', client_name: 'Daniel' },
  { id: 'x1', account_id: 'b', name: 'Another Dealer Cinema', client_name: 'Someone' },
];

function setup() {
  const entities = {
    Account: table({ id: 'a' }, { id: 'b' }),
    Project: table(...PROJECTS.map(project => ({ ...project }))),
    AdiLocalePreference: table(),
  };
  const access = { allowed: true, capabilities: { soundProof: true }, account: { id: 'a' } };
  const call = (options) => preferences({ entities, access, userId: 'u', action: 'read', ...options });
  return { entities, access, call };
}

// TEST 1
test('TEST 1 — my defaults can be changed and reopened', async () => {
  const { call } = setup();
  await call({ action: 'save', scope: 'user', settings: { workspace: 'fr-FR', region: 'fr-FR' } });
  const reopened = await call({ projectId: null });
  assert.equal(reopened.effective.workspace, 'fr-FR');
  assert.equal(reopened.effective.region, 'fr-FR');
  assert.deepEqual(reopened.layers.user, { workspace: 'fr-FR', region: 'fr-FR' });
});

// TEST 2
test('TEST 2 — a project with no overrides inherits its applicable defaults', async () => {
  const { call } = setup();
  await call({ action: 'save', scope: 'user', settings: { technical: 'fr-FR', proposal: 'fr-FR', speaker: 'fr-FR' } });
  const project = await call({ projectId: 'p1' });
  assert.deepEqual(project.layers.project, {});
  assert.equal(project.effective.proposal, 'fr-FR');
  assert.equal(project.project.name, 'Cable Smart');
  assert.equal(project.project.client_name, 'Leigh');
  assert.equal(project.project.project_reference, 'Cinema Room');
});

// TEST 3
test('TEST 3 — a project can override one document language and keep the rest inherited', async () => {
  const { call } = setup();
  await call({ action: 'save', scope: 'user', settings: { technical: 'fr-FR', speaker: 'fr-FR' } });
  await call({ action: 'save', scope: 'project', projectId: 'p1', settings: { proposal: 'de-DE' } });
  const project = await call({ projectId: 'p1' });
  assert.deepEqual(project.layers.project, { proposal: 'de-DE' });
  assert.equal(project.effective.proposal, 'de-DE');
  assert.equal(project.effective.technical, 'fr-FR');
  assert.equal(project.effective.speaker, 'fr-FR');
  assert.equal(isProjectOverride(project.layers.project, 'proposal'), true);
  assert.equal(isProjectOverride(project.layers.project, 'technical'), false);
});

// TEST 4
test('TEST 4 — changing personal defaults updates inherited values and preserves overrides', async () => {
  const { call } = setup();
  await call({ action: 'save', scope: 'user', settings: { technical: 'fr-FR', speaker: 'fr-FR' } });
  await call({ action: 'save', scope: 'project', projectId: 'p1', settings: { proposal: 'de-DE' } });
  await call({ action: 'save', scope: 'user', settings: { technical: 'it-IT', speaker: 'it-IT' } });
  const project = await call({ projectId: 'p1' });
  assert.equal(project.effective.proposal, 'de-DE');
  assert.equal(project.effective.technical, 'it-IT');
  assert.deepEqual(project.layers.project, { proposal: 'de-DE' });
});

// TEST 5
test('TEST 5 — switching project shows that project identity and its saved preferences', async () => {
  const { call } = setup();
  await call({ action: 'save', scope: 'project', projectId: 'p1', settings: { proposal: 'de-DE' } });
  const project = await call({ projectId: 'p2' });
  assert.equal(project.project.name, 'Genesis AV');
  assert.equal(project.project.client_name, 'Osprey House');
  assert.deepEqual(project.layers.project, {});
});

// TEST 6
test('TEST 6 — a change to one project cannot affect another', async () => {
  const { call } = setup();
  await call({ action: 'save', scope: 'project', projectId: 'p2', settings: { speaker: 'it-IT' } });
  assert.deepEqual((await call({ projectId: 'p1' })).layers.project, {});
  assert.deepEqual((await call({ projectId: 'p3' })).layers.project, {});
  assert.deepEqual((await call({ projectId: 'p2' })).layers.project, { speaker: 'it-IT' });
});

// TEST 7
test('TEST 7 — restore defaults removes only the selected project overrides', async () => {
  const { call } = setup();
  await call({ action: 'save', scope: 'user', settings: { proposal: 'fr-FR' } });
  await call({ action: 'save', scope: 'project', projectId: 'p1', settings: { proposal: 'de-DE', speaker: 'it-IT' } });
  await call({ action: 'save', scope: 'project', projectId: 'p2', settings: { proposal: 'es-ES' } });
  const restored = await call({ action: 'save', scope: 'project', projectId: 'p1', settings: {} });
  assert.deepEqual(restored.layers.project, {});
  assert.equal(restored.effective.proposal, 'fr-FR');
  assert.deepEqual((await call({ projectId: 'p2' })).layers.project, { proposal: 'es-ES' });
  assert.deepEqual((await call({ projectId: null })).layers.user, { proposal: 'fr-FR' });
});

// TEST 8
test('TEST 8 — unsaved changes are protected on every exit', () => {
  const page = read(PAGE);
  assert.ok(page.includes('UnsavedChangesDialog'));
  assert.ok(page.includes("window.addEventListener('beforeunload'"));
  const dialog = read('src/components/i18n/UnsavedChangesDialog.jsx');
  for (const label of ['Save changes', 'Discard changes', 'Cancel']) assert.ok(dialog.includes(label), label);
  for (const exit of ["{type:'scope'", "{type:'project'", "{type:'leave'"]) assert.ok(page.includes(exit), exit);
});

// TEST 9
test('TEST 9 — a delayed response cannot overwrite a newer project', () => {
  const gate = createLoadGate();
  const first = gate.begin('p1');
  const second = gate.begin('p2');
  assert.equal(gate.accept(first), false);
  assert.equal(gate.accept(second), true);
  const none = gate.begin(null);
  assert.equal(gate.accept(second), false);
  assert.equal(gate.accept(none), true);
  assert.equal(gate.accept(null), false);
});

// TEST 10
test('TEST 10 — project selection never changes the designer context', () => {
  const page = read(PAGE);
  for (const forbidden of ['setActiveProjectId', 'useProjectActions', 'active_version_id', 'Project.update', 'deleteMany']) {
    assert.equal(page.includes(forbidden), false, forbidden);
  }
  const catalogue = read('src/components/projects/projectCatalogue.js');
  for (const write of ['.update(', '.create(', '.delete(']) assert.equal(catalogue.includes(write), false, write);
  assert.ok(catalogue.includes('base44.entities.Project.list'));
  assert.ok(catalogue.includes('base44.entities.Project.filter'));
});

// TEST 11
test('TEST 11 — the page works with no project open', async () => {
  const { call } = setup();
  const result = await call({ projectId: undefined });
  assert.equal(result.project, null);
  assert.deepEqual(result.editable, ['user']);
  const page = read(PAGE);
  assert.ok(page.includes("const tabs=['user','project'"));
  assert.ok(page.includes('Choose a project'));
  assert.ok(page.includes('Select a project to manage its document languages.'));
  assert.ok(page.includes('My defaults'));
});

// TEST 12
test('TEST 12 — an unauthorised project cannot be read or changed', async () => {
  const { call, entities } = setup();
  const foreign = await call({ projectId: 'x1' });
  assert.equal(foreign.project, null);
  assert.equal(foreign.editable.includes('project'), false);
  await assert.rejects(call({ action: 'save', scope: 'project', projectId: 'x1', settings: { proposal: 'fr-FR' } }));
  assert.equal(entities.AdiLocalePreference.rows.length, 0);
});

// TEST 13
test('TEST 13 — identity, scope and override indicators are present and responsive', () => {
  const header = read('src/components/i18n/LanguageHeader.jsx');
  for (const text of ['Project language settings', 'Client', 'Reference', 'Applies to', 'All design versions']) {
    assert.ok(header.includes(text), text);
  }
  assert.ok(header.includes('sm:text-4xl'));
  const page = read(PAGE);
  for (const text of ['Project override', 'Inherited', 'sm:grid-cols-[1fr_1.4fr]', 'role="tablist"', 'aria-selected']) {
    assert.ok(page.includes(text), text);
  }
  assert.ok(page.includes('border-[#213428] bg-[#213428] text-white'));
});

// TEST 14
test('TEST 14 — English stays the visible label for the British English master', () => {
  assert.equal(MASTER, 'en-GB');
  assert.equal(languageLabel('en-GB', ['en-GB', 'fr-FR']), 'English');
  const page = read(PAGE);
  assert.ok(page.includes("default:'English'"));
  assert.equal(page.includes('English (United Kingdom)'), false);
  assert.equal(page.includes('British English'), false);
});

test('the selector identifies a project by name, client and reference', () => {
  assert.equal(projectOptionLabel(PROJECTS[0]), 'Cable Smart · Leigh · Cinema Room');
  assert.equal(projectOptionLabel(PROJECTS[2]), 'Rydal Mount · Daniel');
  assert.equal(projectOptionLabel(PROJECTS[0], 'p1'), 'Cable Smart · Leigh · Cinema Room · Open in Designer');
  assert.equal(projectOptionLabel(PROJECTS[0], 'p2'), 'Cable Smart · Leigh · Cinema Room');
  assert.equal(projectOptionLabel(null), '');
});

test('the selector searches by project name, client and reference', () => {
  assert.equal(matchesProjectSearch(PROJECTS[0], 'cable'), true);
  assert.equal(matchesProjectSearch(PROJECTS[0], 'LEIGH'), true);
  assert.equal(matchesProjectSearch(PROJECTS[0], 'cinema room'), true);
  assert.equal(matchesProjectSearch(PROJECTS[0], 'osprey'), false);
  assert.equal(matchesProjectSearch(PROJECTS[0], '   '), true);
});

test('the primary action and the confirmation name the scope they belong to', () => {
  assert.equal(saveLabel('user'), 'Save my defaults');
  assert.equal(saveLabel('project'), 'Save project settings');
  assert.equal(saveLabel('account'), 'Save account defaults');
  assert.equal(saveLabel('account', { accountType: 'distributor' }), 'Save distributor defaults');
  assert.equal(confirmationMessage('user'), 'Your defaults have been saved.');
  assert.equal(confirmationMessage('project', 'Cable Smart'), 'Language settings saved for Cable Smart.');
});

test('a save is bound to the identity it was made for', () => {
  const page = read(PAGE);
  assert.ok(page.includes('const binding={scope,projectId:selected||null}'));
  assert.ok(page.includes('selectedRef.current||null)!==binding.projectId'));
  assert.ok(page.includes("scope==='project'&&(!selected||!canSaveProject)"));
});

test('the scope tabs are labelled as the two settings scopes', () => {
  const page = read(PAGE);
  assert.ok(page.includes("user:'My defaults'"));
  assert.ok(page.includes("project:'Project settings'"));
  assert.equal(page.includes("user:'My preferences'"), false);
  assert.equal(page.includes("project:'This project'"), false);
});

test('the interface is one header, not a second banner', () => {
  const page = read(PAGE);
  const header = read('src/components/i18n/LanguageHeader.jsx');
  assert.equal(page.split('bg-[#213428] px-6').length, 1);
  assert.ok(header.includes('bg-[#213428]'));
  assert.ok(UI.every(path => read(path).includes('213428')));
});