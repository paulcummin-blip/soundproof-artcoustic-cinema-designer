// UX-001: explicit disclosure state is independent of design progress.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import Renderer from 'react-test-renderer';
import { CollapsiblePanel } from '@/components/ui/CollapsiblePanel';
import useProgressiveSections from '@/components/room/bass/bda/useProgressiveSections';
import { SECTION, resolveSectionStates } from '@/components/room/bass/bda/progressiveWorkflow';

test('multiple design sections remain accessible, independently expanded and revisitable after an edit', () => {
  const titles = ['Room Dimensions', 'Room Elements', 'Screen Size', 'Seating Layout', 'Speakers', 'Subwoofer Design'];
  function Harness({ revision }) {
    return React.createElement(React.Fragment, null, ...titles.map(title =>
      React.createElement(CollapsiblePanel, { key: title, title, defaultOpen: title === 'Room Dimensions' },
        React.createElement('span', { 'data-section-content': title }, revision))));
  }
  let view;
  const render = revision => React.createElement(Harness, { revision });
  Renderer.act(() => { view = Renderer.create(render(0)); });
  const toggle = title => Renderer.act(() => view.root.findAllByType('button').find(b => b.findAllByType('span').some(s => s.props.children === title)).props.onClick());
  const open = title => view.root.findAllByProps({ 'data-section-content': title }).length > 0;
  for (const title of titles.slice(1)) toggle(title);
  assert.ok(titles.every(open));
  Renderer.act(() => view.update(render(1)));
  assert.ok(titles.every(open));
  toggle('Seating Layout');
  assert.equal(open('Seating Layout'), false);
  assert.ok(titles.filter(t => t !== 'Seating Layout').every(open));
  Renderer.act(() => view.update(render(2)));
  assert.equal(open('Seating Layout'), false);
  toggle('Seating Layout');
  assert.ok(titles.every(open));
  Renderer.act(() => view.unmount());
});

test('manual selection remains open or manually collapsed through product and quantity changes', () => {
  let state, view;
  function Harness({ instances }) {
    state = useProgressiveSections(resolveSectionStates({ instances }));
    return null;
  }
  const sub = (group, model) => ({ enabled: true, group, model, position: { x: 1, y: 0.2 } });
  const update = instances => Renderer.act(() => view.update(React.createElement(Harness, { instances })));
  Renderer.act(() => { view = Renderer.create(React.createElement(Harness, { instances: [] })); });
  assert.equal(state.open[SECTION.SELECTION], true);
  update([sub('front','sub3-12'), sub('rear','sub3-12')]);
  assert.equal(state.open[SECTION.SELECTION], true);
  Renderer.act(() => state.toggle(SECTION.SELECTION));
  update([sub('front','sub4-12')]);
  assert.equal(state.open[SECTION.SELECTION], false);
  assert.equal(state.open[SECTION.LAYOUT], true);
  Renderer.act(() => state.toggle(SECTION.SELECTION));
  assert.equal(state.open[SECTION.SELECTION], true);
  update([]);
  assert.equal(state.open[SECTION.SELECTION], true);
  assert.equal(state.open[SECTION.LAYOUT], true);
  Renderer.act(() => view.unmount());
});
