// Renders the REAL Create / Edit Cinema Project dialog body (portal removed).
// SSR shows initial state only: effects (edit-mode population) do not run here.
// Run: node --import ./test/_ui-render-loader.mjs --test test/measurement-unit-project-dialog.test.mjs
import './_measurement-ui-globals.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import NewProjectDialog from '@/components/projects/NewProjectDialog';
import { rememberMeasurementUnitForNewProjects } from '@/components/state/measurementPreferenceStore';

const render = (props = {}) => renderToStaticMarkup(
  React.createElement(NewProjectDialog, { open: true, onOpenChange() {}, ...props }));

for (const unit of ['mm', 'cm', 'm']) {
  test(`Create New Cinema Project: selector above the dimension inputs, seeded with the last used unit (${unit})`, () => {
    rememberMeasurementUnitForNewProjects(unit);
    const html = render();
    assert.ok(html.includes('Create New Cinema Project'));
    for (const u of ['mm', 'cm', 'm']) assert.ok(html.includes(`>${u}</button>`), `selector ${u}`);
    assert.ok(new RegExp(`aria-checked="true"[^>]*>${unit}</button>`).test(html), 'seeded unit checked');
    for (const name of ['Length', 'Width', 'Height']) assert.ok(html.includes(`Room ${name} (${unit})`), `${name}`);
    const radio = html.indexOf('role="radiogroup"');
    assert.ok(radio > 0 && radio < html.indexOf('Room Length'), 'selector precedes Room Length');
    assert.ok(html.indexOf('Room Dimensions') < radio, 'selector sits under the Room Dimensions heading');
  });
}

test('Edit Cinema Project renders the same selector', () => {
  rememberMeasurementUnitForNewProjects('m');
  const html = render({ editProject: { id: 'p1', name: 'Rydal Mount', roomLength: 7.07, roomWidth: 3.41, roomHeight: 2.95, measurement_unit: 'cm' } });
  assert.ok(html.includes('Edit Cinema Project'));
  assert.ok(html.includes('role="radiogroup"'));
});