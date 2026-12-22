import assert from 'node:assert/strict';
import test from 'node:test';
import { fitReportPlans } from '../src/components/library/reportRasterFidelity.js';
import { planContinuation } from '../src/components/library/reportPageIntegrity.js';

const h = bottom => ({ sectionHeading: true, bottom });
const p = bottom => ({ paragraph: true, bottom });

test('move a heading with all its paragraphs when only the final paragraph overflows', () => {
  const units = [p(20), h(30), p(40), p(60), h(70), p(80), p(110)];
  assert.equal(planContinuation(units, 100), 4);
  assert.equal(planContinuation(units, 110), -1);
  assert.equal(planContinuation(units, 70), 4);
  assert.equal(planContinuation(units, 55), 1);
});

test('a section longer than a page continues at a paragraph boundary without an orphan heading', () => {
  const units = [h(20), p(60), p(90), p(120)];
  assert.equal(planContinuation(units, 100), 3);
  assert.equal(planContinuation(units, 59), -1);
  assert.equal(planContinuation([p(45), p(70), p(130)], 100), 2);
});

test('a following table or card cannot pull a completed prose section to another sheet', () => {
  assert.equal(planContinuation([p(10), h(20), p(45), {bottom:110}], 100), 3);
});

test('the PDF image rectangle itself preserves the complete plan at each aspect ratio', () => {
  for (const [naturalWidth, naturalHeight] of [[3000,1200],[3000,3000],[3000,4800],[3000,7200],[3000,2361]]) {
    const frame = { width: 624.75, height: 870.5 };
    const values = {};
    const img = { naturalWidth, naturalHeight, parentElement: {getBoundingClientRect: () => frame},
      style: { setProperty(name, value, priority) {
        assert.equal(priority, 'important');
        values[name] = parseFloat(value);
      } } };
    const doc = {querySelectorAll: () => [img]};
    fitReportPlans(doc);
    fitReportPlans(doc);
    assert.ok(Math.abs(values.width / values.height - naturalWidth / naturalHeight) < 1e-10);
    assert.ok(values.width <= frame.width + 1e-6 && values.height <= frame.height + 1e-6);
    assert.ok(Math.abs(values.width - frame.width) < 1e-6 || Math.abs(values.height - frame.height) < 1e-6);
  }
});
