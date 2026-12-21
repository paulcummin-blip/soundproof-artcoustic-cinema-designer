// SCROLL-01A — the System Designer workspace must always contribute one full
// viewport of genuine layout height, so the outer application page can scroll
// its upper information away and the workspace can reach the top of the
// available viewport. These are standing layout requirements, so a failure here
// is a regression defect, not a style preference.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const CSS = read('src/index.css');
const VIEW_MODE = read('src/components/roomdesigner/ViewModeLayout.jsx');
const SPLIT = read('src/components/ui/ResizableTwoColumnLayout.jsx');
const DESIGNER = read('src/pages/RoomDesigner.jsx');

test('the shared workspace height token exists and follows the dynamic viewport', () => {
  assert.match(CSS, /--workspace-height:\s*100vh;/);
  assert.match(CSS, /@supports \(height: 100dvh\)/);
  assert.match(CSS, /--workspace-height:\s*100dvh;/);
});

test('every view mode consumes the shared workspace height', () => {
  const consumers = VIEW_MODE.match(/height: "var\(--workspace-height\)"/g) || [];
  // Plan and Technical wrappers; Split delegates to ResizableTwoColumnLayout.
  assert.equal(consumers.length, 2);
  assert.match(SPLIT, /height: "var\(--workspace-height\)"/);
});

test('the workspace height is never derived from the scroll position or visible space', () => {
  // A scroll-derived height can permanently prevent the workspace reaching the
  // top of the viewport, which is the defect SCROLL-01A corrects.
  assert.doesNotMatch(SPLIT, /viewportHeight/);
  assert.doesNotMatch(SPLIT, /stickyInset/);
  assert.doesNotMatch(SPLIT, /getBoundingClientRect\(\)\.top/);
  assert.doesNotMatch(SPLIT, /addEventListener\("scroll"/);
});

test('the designer page is content-sized, not capped at one viewport', () => {
  const shell = DESIGNER.match(/<div className="flex flex-col bg-\[#F8F8F7\]" style=\{\{([^}]*)\}\}>/);
  assert.ok(shell, 'the designer page shell could not be read');
  assert.match(shell[1], /minHeight: "100%"/);
  assert.doesNotMatch(shell[1], /height: "100%"/);
});

test('the workspace keeps its own panels scrolling and stays out of the page height', () => {
  // The workspace is a fixed-height block in ordinary flow: it neither stretches
  // to absorb the page nor leaves space behind it.
  assert.match(SPLIT, /flex: "0 0 auto"/);
  assert.match(SPLIT, /overflowY: "hidden"/);
  assert.match(VIEW_MODE, /flex: "0 0 auto"/);
});