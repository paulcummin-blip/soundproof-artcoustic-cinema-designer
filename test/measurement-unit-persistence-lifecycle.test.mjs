// Full save -> stored Project -> reopen -> System Designer hydration lifecycle for
// the project measurement unit. The only stand-in is the stored-record backend
// (src/test/mocks/base44ClientMock.mjs: stateful Project + user profile). The
// preference store, the Edit dialog's save sequence, the version merge and the
// project hydration run for real, and `@/entities/Project` is NOT mocked here:
// the store must reach the Project through the SDK client.
// Run: node --import ./test/_mount-loader.mjs --test test/measurement-unit-persistence-lifecycle.test.mjs
import './_measurement-ui-globals.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  hydrateProjectMeasurementUnit, getProjectMeasurementUnit, setProjectMeasurementUnit,
  getLastUsedMeasurementUnit, loadUserDefaultMeasurementUnit,
} from '@/components/state/measurementPreferenceStore';
import { normaliseMeasurementUnit } from '@/components/utils/measurementUnits';
import { mergeProjectAndVersion } from '@/lib/versionAuthority';
import { serializeProject } from '@/components/utils/serializeProject';
import { computeEngineeringFingerprint } from '@/components/proposal/engineeringAuthority/engineeringFingerprint';
import { projectRecords, userUpdates, profile } from '../src/test/mocks/base44ClientMock.mjs';
import { projectUpdates } from '../src/test/mocks/projectEntityMock.mjs';

const GEOMETRY = { room_length: 7.075, room_width: 3.412, room_height: 2.951, roomDims: '{"widthM":3.412,"lengthM":7.075,"heightM":2.951}' };
const VERSION = { id: 'v1', project_id: 'x', version_number: 1, version_name: 'Original Design', design_state: { seatingPositions: [{ id: 'seat-r1-c1', x: 1.234, y: 4.321 }] } };

function seed(id, unit) {
  projectRecords.set(id, { id, name: id, active_version_id: 'v1', ...GEOMETRY, ...(unit ? { measurement_unit: unit } : {}) });
}

// The Edit Cinema Project "Save Changes" sequence (NewProjectDialog.handleSubmit,
// unit-only change): restore the opened unit, then save the explicit selection.
async function saveFromEditDialog(id, selected) {
  const listed = projectRecords.get(id);                 // what the Projects list shows
  const original = normaliseMeasurementUnit(listed.measurement_unit);
  if (selected === original) return null;
  hydrateProjectMeasurementUnit(id, original);
  return setProjectMeasurementUnit(id, selected);
}

// What Edit Cinema Project shows when (re)opened: the stored Project's value.
const dialogSelector = (id) => normaliseMeasurementUnit(projectRecords.get(id).measurement_unit);

// Opening the System Designer: stored Project + active version, merged and hydrated.
function openDesigner(id) {
  const merged = mergeProjectAndVersion(projectRecords.get(id), { ...VERSION, project_id: id });
  hydrateProjectMeasurementUnit(id, merged.measurement_unit);
  return merged;
}

const reset = async () => {
  window.localStorage.clear();
  projectRecords.clear();
  userUpdates.length = 0;
  projectUpdates.length = 0;
  profile.default_measurement_unit = undefined;
  await loadUserDefaultMeasurementUnit();
};

test('the store reaches the Project through the SDK client, not the legacy entity shim', () => {
  const src = fs.readFileSync(new URL('../src/components/state/measurementPreferenceStore.js', import.meta.url), 'utf8');
  assert.ok(!/import\(\s*["']@\/entities\//.test(src), 'a dynamic import of the entity shim loses its named export');
  assert.ok(/base44\.entities\.Project\.update/.test(src));
});

test('mm: save, open System Designer, reopen Edit Cinema Project, close and reopen: mm throughout', async () => {
  await reset();
  seed('rydal', null); // legacy project: no stored unit
  assert.equal(dialogSelector('rydal'), 'm');

  const result = await saveFromEditDialog('rydal', 'mm');
  assert.deepEqual(result, { saved: true }, 'saved to the Project, not a local-only fallback');
  assert.equal(projectRecords.get('rydal').measurement_unit, 'mm', 'authoritative stored Project');
  assert.equal(window.localStorage.getItem('soundproof.measurementUnit.project.rydal'), null, 'no local workaround used');

  // Open System Designer (fresh hydration from the stored record).
  hydrateProjectMeasurementUnit('rydal', undefined); // simulate nothing carried over in memory
  assert.equal(getProjectMeasurementUnit('rydal'), 'm');
  openDesigner('rydal');
  assert.equal(getProjectMeasurementUnit('rydal'), 'mm');

  // Back to Projects, reopen Edit Cinema Project, close, reopen.
  assert.equal(dialogSelector('rydal'), 'mm');
  assert.equal(dialogSelector('rydal'), 'mm');
  // Reopen the designer once more (version switch / reload): still mm.
  openDesigner('rydal');
  assert.equal(getProjectMeasurementUnit('rydal'), 'mm');
});

test('cm: change, repeat the lifecycle; the user default follows the latest deliberate selection', async () => {
  await reset();
  seed('rydal', 'mm');
  assert.deepEqual(await saveFromEditDialog('rydal', 'cm'), { saved: true });
  assert.equal(projectRecords.get('rydal').measurement_unit, 'cm');
  hydrateProjectMeasurementUnit('rydal', undefined);
  openDesigner('rydal');
  assert.equal(getProjectMeasurementUnit('rydal'), 'cm');
  assert.equal(dialogSelector('rydal'), 'cm');
  assert.equal(getLastUsedMeasurementUnit(), 'cm');
  assert.equal(profile.default_measurement_unit, 'cm');
});

test('new projects inherit the latest selection; previous projects keep their own; opening an old project never rewrites the default', async () => {
  await reset();
  seed('rydal', 'mm');
  seed('older', null);
  seed('other', 'm');
  await saveFromEditDialog('rydal', 'cm');
  assert.equal(getLastUsedMeasurementUnit(), 'cm', 'a NEW project starts in cm');

  // Existing projects retain their own preference and nothing rewrote them.
  assert.equal(projectRecords.get('older').measurement_unit, undefined);
  assert.equal(projectRecords.get('other').measurement_unit, 'm');
  openDesigner('older');
  openDesigner('other');
  assert.equal(getProjectMeasurementUnit('older'), 'm');
  assert.equal(getProjectMeasurementUnit('other'), 'm');
  assert.equal(getLastUsedMeasurementUnit(), 'cm', 'opening older projects does not change the default');
  assert.equal(profile.default_measurement_unit, 'cm');
  assert.equal(userUpdates.length, 1);
  assert.deepEqual(projectUpdates.map((u) => [u.id, u.data]), [['rydal', { measurement_unit: 'cm' }]], 'only the edited project was written, with the unit alone');

  // A new session reads the default back from the profile.
  await loadUserDefaultMeasurementUnit();
  assert.equal(getLastUsedMeasurementUnit(), 'cm');
});

test('a choice that was kept only locally is retried, not skipped as unchanged', async () => {
  await reset();
  seed('retry', null);
  window.localStorage.setItem('soundproof.measurementUnit.project.retry', 'mm');
  hydrateProjectMeasurementUnit('retry', undefined); // shows mm from the fallback
  assert.equal(getProjectMeasurementUnit('retry'), 'mm');
  assert.deepEqual(await setProjectMeasurementUnit('retry', 'mm'), { saved: true });
  assert.equal(projectRecords.get('retry').measurement_unit, 'mm');
  assert.equal(window.localStorage.getItem('soundproof.measurementUnit.project.retry'), null);
});

test('canonical geometry and engineering fingerprints are unchanged by the unit', async () => {
  await reset();
  seed('fp', null);
  const geometryBefore = JSON.stringify({ ...GEOMETRY });
  const designBefore = { ...VERSION.design_state, ...GEOMETRY };
  const fpBefore = computeEngineeringFingerprint(designBefore);
  const serialBefore = JSON.stringify(serializeProject({ ...designBefore, id: 'fp', name: 'fp' }));

  for (const unit of ['mm', 'cm', 'm']) await saveFromEditDialog('fp', unit);
  const stored = projectRecords.get('fp');
  for (const key of ['room_length', 'room_width', 'room_height', 'roomDims']) {
    assert.equal(stored[key], GEOMETRY[key], `${key} (1 mm resolution kept)`);
  }
  assert.equal(JSON.stringify({ ...GEOMETRY }), geometryBefore);
  const merged = openDesigner('fp');
  assert.equal(merged.room_length, GEOMETRY.room_length);

  const designAfter = { ...VERSION.design_state, ...GEOMETRY };
  assert.equal(computeEngineeringFingerprint(designAfter), fpBefore);
  const serialAfter = JSON.stringify(serializeProject({ ...designAfter, measurement_unit: stored.measurement_unit, id: 'fp', name: 'fp' }));
  assert.equal(serialAfter, serialBefore, 'autosave serialisation never carries the unit');
  assert.ok(!serialAfter.includes('measurement_unit'));
});