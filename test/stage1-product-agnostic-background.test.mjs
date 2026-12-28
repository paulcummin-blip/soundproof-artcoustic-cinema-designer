// Stage 1 layout discovery is product-independent and runs in the background.
// Workflow / trigger correction only: no acoustic maths is exercised here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  publishEvaluatedRecommendations, getEvaluatedRecommendations, clearEvaluatedRecommendations,
} from '../src/components/room/bass/bda/evaluatedRecommendationsStore.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('Section 1 shows no subwoofer model selector and the picker is gone', () => {
  const assistant = read('src/components/room/bass/BassDesignAssistant.jsx');
  assert.equal(/SubwooferModelPicker/.test(assistant), false);
  assert.equal(/setFrontSubModel/.test(assistant), false);
});

test('Section 2 uses existing product controls and stays open by default independently of layout or product completion', () => {
  const assistant = read('src/components/room/bass/BassDesignAssistant.jsx');
  const sections = read('src/components/room/bass/bda/useProgressiveSections.js');
  assert.match(assistant, /<SubwooferPanel\s+appState=\{appState\}\s+disabled=\{disabled\}/);
  assert.match(assistant, /state=\{sectionStates\[SECTION\.SELECTION\]\}/);
  assert.match(sections, /\[SECTION\.SELECTION\]: true,/);
  assert.match(sections, /override\[SECTION\.SELECTION\] \?\? derived\[SECTION\.SELECTION\]/);
  assert.doesNotMatch(assistant, /Configure subwoofers manually/);
});

test('Stage 1 readiness depends on geometry and a Primary seat only, never on a model or P14 target', () => {
  const hook = read('src/components/room/bass/bda/useEvaluatedPlacementRecommendations.js');
  const line = hook.split('\n').find((l) => l.includes('const stage1Enabled ='));
  assert.ok(line, 'stage1Enabled is defined');
  assert.equal(/hasModel|hasP14|canEvaluate|selectedSubModel/.test(line), false);
  assert.match(line, /geometryReady/);
  assert.match(line, /hasPrimarySeat/);
});

test('the Stage 1 fingerprint takes no subwoofer, product or P14 input', () => {
  const source = read('src/components/room/bass/stage1/stage1Fingerprint.js');
  const signature = source.split('\n').find((l) => l.includes('export function computeStage1Fingerprint'));
  assert.ok(signature);
  assert.equal(/model|product|p14|subwoofer/i.test(signature), false);
  const body = source.slice(source.indexOf('export function computeStage1Fingerprint'));
  assert.equal(/\.model\b|selectedSubModel|p14Target/.test(body), false);
});

test('the background runner publishes the room physics and the live arrangement counter', () => {
  const runner = read('src/components/room/bass/bda/EvaluatedRecommendationBackgroundRunner.jsx');
  assert.match(runner, /publishBestSubLayoutLiveInputs/);
  assert.match(runner, /normalizedPhysicsOptions/);
  assert.match(runner, /stage1Progress: rec\.stage1Progress/);
});

test('the shared store carries live search progress to the Subwoofer Layout section', () => {
  const key = 'test::progress';
  const progress = { phase: 'evaluating', evaluatedCount: 412 };
  publishEvaluatedRecommendations(key, {
    status: 'discovering', options: [], stage1Options: [], stage1Status: 'discovering', stage1Progress: progress,
  });
  assert.deepEqual(getEvaluatedRecommendations(key).stage1Progress, progress);
  const next = { phase: 'refining', evaluatedCount: 900 };
  publishEvaluatedRecommendations(key, {
    status: 'discovering', options: [], stage1Options: [], stage1Status: 'discovering', stage1Progress: next,
  });
  assert.deepEqual(getEvaluatedRecommendations(key).stage1Progress, next);
  clearEvaluatedRecommendations(key);
});