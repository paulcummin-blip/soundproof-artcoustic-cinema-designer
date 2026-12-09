// Regression: the user's default measurement unit (for NEW projects) is separate
// from every project's own saved unit.
// Run: node --import ./test/_mount-loader.mjs --test test/measurement-unit-user-default.test.mjs
import './_measurement-ui-globals.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  hydrateProjectMeasurementUnit, getProjectMeasurementUnit, setProjectMeasurementUnit,
  getLastUsedMeasurementUnit, loadUserDefaultMeasurementUnit,
  rememberMeasurementUnitForNewProjects,
} from '@/components/state/measurementPreferenceStore';
import { projectUpdates } from '../src/test/mocks/projectEntityMock.mjs';
import { userUpdates, profile } from '../src/test/mocks/base44ClientMock.mjs';

const reset = () => {
  window.localStorage.clear();
  profile.default_measurement_unit = undefined;
  userUpdates.length = 0;
  projectUpdates.length = 0;
};

test('a user with no saved preference defaults to metres', async () => {
  reset();
  await loadUserDefaultMeasurementUnit();
  assert.equal(getLastUsedMeasurementUnit(), 'm');
});

test('the default comes from the user profile, not from this device', async () => {
  reset();
  profile.default_measurement_unit = 'mm';
  await loadUserDefaultMeasurementUnit(); // e.g. a different browser after sign-in
  assert.equal(getLastUsedMeasurementUnit(), 'mm');
});

test('a deliberate selection saves the profile default; repeating it writes nothing more', async () => {
  reset();
  await loadUserDefaultMeasurementUnit();
  await rememberMeasurementUnitForNewProjects('cm');
  assert.deepEqual(userUpdates, [{ default_measurement_unit: 'cm' }]);
  assert.equal(getLastUsedMeasurementUnit(), 'cm');
  await rememberMeasurementUnitForNewProjects('cm');
  assert.equal(userUpdates.length, 1);
  // Survives sign-out / new session: read back from the profile.
  await loadUserDefaultMeasurementUnit();
  assert.equal(getLastUsedMeasurementUnit(), 'cm');
});

test('opening or hydrating a project never changes the user default', async () => {
  reset();
  profile.default_measurement_unit = 'cm';
  await loadUserDefaultMeasurementUnit();
  hydrateProjectMeasurementUnit('old-mm', 'mm');
  hydrateProjectMeasurementUnit('legacy', undefined);
  assert.equal(getLastUsedMeasurementUnit(), 'cm');
  assert.equal(userUpdates.length, 0);
  assert.equal(projectUpdates.length, 0);
});

test('changing the default does not alter previously saved project preferences', async () => {
  reset();
  await loadUserDefaultMeasurementUnit();
  hydrateProjectMeasurementUnit('rydal', 'mm');
  hydrateProjectMeasurementUnit('legacy', undefined);
  await rememberMeasurementUnitForNewProjects('cm'); // user picks cm for a NEW project
  assert.equal(getLastUsedMeasurementUnit(), 'cm');
  assert.equal(getProjectMeasurementUnit('rydal'), 'mm');
  assert.equal(getProjectMeasurementUnit('legacy'), 'm');
  assert.equal(projectUpdates.length, 0, 'no existing project was written');
  // Re-hydrating (version switch / reopen) still restores each project's own unit.
  hydrateProjectMeasurementUnit('rydal', 'mm');
  assert.equal(getProjectMeasurementUnit('rydal'), 'mm');
});

test('changing one project\'s unit updates the default and that project only', async () => {
  reset();
  await loadUserDefaultMeasurementUnit();
  hydrateProjectMeasurementUnit('a', 'm');
  hydrateProjectMeasurementUnit('b', 'cm');
  await setProjectMeasurementUnit('a', 'mm');
  assert.equal(getProjectMeasurementUnit('a'), 'mm');
  assert.equal(getProjectMeasurementUnit('b'), 'cm');
  assert.deepEqual(projectUpdates.map((u) => [u.id, u.data]), [['a', { measurement_unit: 'mm' }]]);
  assert.equal(getLastUsedMeasurementUnit(), 'mm');
  assert.deepEqual(userUpdates, [{ default_measurement_unit: 'mm' }]);
});

test('a late profile read does not override a selection made meanwhile', async () => {
  reset();
  profile.default_measurement_unit = 'm';
  const loading = loadUserDefaultMeasurementUnit();
  await rememberMeasurementUnitForNewProjects('cm');
  await loading;
  assert.equal(getLastUsedMeasurementUnit(), 'cm');
});