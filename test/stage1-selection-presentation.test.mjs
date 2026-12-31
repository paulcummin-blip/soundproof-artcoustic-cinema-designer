// Completed-selection presentation: the compact summary rules are view state only.
// Run: node src/test/_p7-run.mjs test/stage1-selection-presentation.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SELECTION_STATE, instancesSignature, buildSelectionSnapshot,
  resolveSelectionSummary, resolveHighlightedLayoutKey,
} from '@/components/room/bass/bda/stage1SelectionPresentation';

const sub = (x, y, group = 'front', extra = {}) => ({ enabled: true, group, position: { x, y }, ...extra });
const option = (quantity = 2) => ({ quantity, ready: true, familyLabel: 'Front wall pair', recommendation: { status: 'recommended', evidence: {} } });

test('signature ignores order, model and disabled cabinets', () => {
  const a = instancesSignature([sub(1, 0), sub(3, 0, 'front', { model: 'X' }), sub(2, 2, 'rear', { enabled: false })]);
  const b = instancesSignature([sub(3, 0), sub(1, 0)]);
  assert.equal(a, b);
  assert.notEqual(a, instancesSignature([sub(1, 0), sub(3.01, 0)]));
});

test('snapshot keeps quantity, assessment wording and the real evaluated count', () => {
  const snap = buildSelectionSnapshot(option(2), 142, 'sig');
  assert.equal(snap.quantity, 2);
  assert.equal(snap.assessmentLabel, 'Good performance');
  assert.equal(snap.candidateCount, 142);
  assert.equal(buildSelectionSnapshot(option(1), undefined, 'sig').candidateCount, null);
  assert.equal(buildSelectionSnapshot(null, 10, 'sig'), null);
});

test('a layout in the current assessment is a valid selection', () => {
  const live = buildSelectionSnapshot(option(), 100, 'sig');
  const r = resolveSelectionSummary({ live, kept: null, signature: 'sig', discovering: false });
  assert.equal(r.state, SELECTION_STATE.VALID);
});

test('invalidated assessment keeps the same layout and asks for reassessment', () => {
  const kept = buildSelectionSnapshot(option(), 100, 'sig');
  const stale = resolveSelectionSummary({ live: null, kept, signature: 'sig', discovering: false });
  assert.equal(stale.state, SELECTION_STATE.REASSESS);
  assert.equal(stale.snapshot.quantity, 2);
  const busy = resolveSelectionSummary({ live: null, kept, signature: 'sig', discovering: true });
  assert.equal(busy.state, SELECTION_STATE.REASSESSING);
  const during = resolveSelectionSummary({ live: kept, kept, signature: 'sig', discovering: true });
  assert.equal(during.state, SELECTION_STATE.REASSESSING);
});

test('a layout the designer has since changed is not presented as the selection', () => {
  const kept = buildSelectionSnapshot(option(), 100, 'sig');
  assert.equal(resolveSelectionSummary({ live: null, kept, signature: 'other', discovering: false }), null);
  assert.equal(resolveSelectionSummary({ live: null, kept: null, signature: '', discovering: false }), null);
});

import React from 'react';
import Renderer from 'react-test-renderer';
import useStage1SelectionPresentation from '@/components/room/bass/bda/useStage1SelectionPresentation';
import useProgressiveSections from '@/components/room/bass/bda/useProgressiveSections';
import { SECTION, resolveSectionStates } from '@/components/room/bass/bda/progressiveWorkflow';

test('layout comparison and its enclosing section remain open when a layout is applied or reassessed', () => {
  let state;
  function Harness({ instances, moveOnToken, summaryState }) {
    state = {
      comparison: useStage1SelectionPresentation({ moveOnToken, summaryState, settled: true }),
      sections: useProgressiveSections(resolveSectionStates({ instances })),
    };
    return null;
  }
  const render = (instances, moveOnToken, summaryState) => React.createElement(Harness, { instances, moveOnToken, summaryState });
  let view;
  Renderer.act(() => { view = Renderer.create(render([], 0, null)); });
  assert.equal(state.comparison.expanded, true);
  assert.equal(state.sections.open[SECTION.LAYOUT], true);
  Renderer.act(() => view.update(render([sub(1, 0)], 1, SELECTION_STATE.VALID)));
  assert.equal(state.comparison.expanded, true);
  assert.equal(state.sections.open[SECTION.LAYOUT], true);
  Renderer.act(() => view.update(render([sub(1, 0), sub(2, 0)], 2, SELECTION_STATE.REASSESSING)));
  assert.equal(state.comparison.expanded, true);
  assert.equal(state.sections.open[SECTION.LAYOUT], true);
  Renderer.act(() => { state.comparison.toggle(false); state.sections.toggle(SECTION.LAYOUT); });
  assert.equal(state.comparison.expanded, false);
  assert.equal(state.sections.open[SECTION.LAYOUT], false);
  Renderer.act(() => view.update(render([sub(1, 0)], 3, SELECTION_STATE.VALID)));
  assert.equal(state.comparison.expanded, false);
  assert.equal(state.sections.open[SECTION.LAYOUT], false);
  Renderer.act(() => { state.comparison.toggle(true); state.sections.toggle(SECTION.LAYOUT); });
  assert.equal(state.comparison.expanded, true);
  assert.equal(state.sections.open[SECTION.LAYOUT], true);
  view.unmount();
});

test('planned starting layout owns the one outline until a different layout is explicitly selected', () => {
  const start = { ...option(2), evidenceKey: 'start', isCurrent: true, planned: true };
  const alternative = { ...option(4), evidenceKey: 'ranked' };
  const list = [start, alternative, null];
  const applied = () => false;
  assert.equal(resolveHighlightedLayoutKey(list, null, applied), 'start');
  assert.equal(resolveHighlightedLayoutKey(list, 'ranked', applied), 'ranked');
  assert.equal(resolveHighlightedLayoutKey(list, 'start', applied), 'start');
  assert.equal(resolveHighlightedLayoutKey(list, 'stale', applied), 'start');
  assert.equal(list.filter(o => o?.evidenceKey === resolveHighlightedLayoutKey(list, null, applied)).length, 1);
  assert.equal(resolveHighlightedLayoutKey([alternative], null, applied), null);
});

test('an installed starting layout or matching applied card retains the outline on reopen', () => {
  const installed = { ...option(2), evidenceKey: 'installed' };
  const other = { ...option(4), evidenceKey: 'alternative' };
  const list = [installed, other];
  const applied = o => o === installed;
  assert.equal(resolveHighlightedLayoutKey(list, null, applied), 'installed');
  assert.equal(resolveHighlightedLayoutKey(list, 'alternative', applied), 'alternative');
  assert.equal(resolveHighlightedLayoutKey(list, 'installed', applied), 'installed');
  assert.equal(resolveHighlightedLayoutKey([other, {...installed, ready:false}], 'installed', applied), null);
});
