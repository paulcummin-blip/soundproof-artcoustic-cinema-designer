import test from 'node:test';
import assert from 'node:assert/strict';
import { fitCinemaOverview, overviewImageHeights } from '../components/proposal/export/composition/cinemaOverviewFitting.js';

function fixture(photoRatio, scheduleRows, drawingRatio = 1.5) {
  const media = (ratio) => {
    const frame = { width: 0, style: { setProperty: (_, value) => { frame.width = parseFloat(value); } } };
    return { frame, clientWidth: 657, hidden: !ratio, querySelector: () => ratio && ({ naturalWidth: ratio * 100, naturalHeight: 100, parentElement: frame }) };
  };
  const photo = media(photoRatio), drawing = media(drawingRatio);
  const page = { querySelectorAll: () => [], querySelector: selector => selector === '.pp-cinema-photo' ? photo : drawing };
  const measure = () => {
    const budget = 980;
    const used = 150 + scheduleRows * 34 + photo.frame.width / photoRatio + (drawingRatio ? drawing.frame.width / drawingRatio : 0);
    return { budget, used, fits: used <= budget - 0.5 };
  };
  return { page, photo, drawing, measure };
}

for (const ratio of [16 / 9, 4 / 3, 1, 2 / 3]) {
  test(`fits a ${ratio.toFixed(2)} photo with short and long schedules`, () => {
    const widths = [4, 10, 14].map(rows => {
      const { page, photo, drawing, measure } = fixture(ratio, rows);
      assert.equal(fitCinemaOverview(page, measure), true);
      assert.ok(measure().fits);
      assert.ok(photo.frame.width > 0 && photo.frame.width <= photo.clientWidth);
      assert.ok(drawing.frame.width > 0 && drawing.frame.width <= drawing.clientWidth);
      return photo.frame.width + drawing.frame.width;
    });
    assert.ok(widths[0] > widths[1] && widths[1] > widths[2]);
  });
}

test('uses full width when space permits and reallocates unused space', () => {
  assert.deepEqual(overviewImageHeights(300, 100, 150), [100, 150]);
  assert.deepEqual(overviewImageHeights(190, 60, 200), [60, 130]);
  assert.deepEqual(overviewImageHeights(190, 200, 0), [190, 0]);
  const { page, photo, drawing, measure } = fixture(16 / 9, 4, null);
  assert.equal(fitCinemaOverview(page, measure), true);
  assert.equal(photo.frame.width, photo.clientWidth);
  assert.equal(drawing.frame.width, 0);
});

test('refuses when the fixed content alone cannot fit', () => {
  const { page, measure } = fixture(1, 30);
  assert.equal(fitCinemaOverview(page, measure), false);
});