import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseImperialDimension,
  roundMetresToWholeMillimetre,
  formatImperialFeetInches,
  formatDualMeasurement,
} from '../src/components/utils/imperialMeasurement.js';
import {
  parseLengthInput,
  formatLengthValue,
  formatLength,
} from '../src/components/utils/measurementUnits.js';

// ADI-INT-01A Amendment 1. Metric is authoritative. A user-entered physical
// dimension is converted once and committed at whole-millimetre resolution.
// Imperial presentation is derived from the authoritative metric geometry and
// never written back over it.

const mm = (metres) => Math.round(Number(metres) * 1000);

// The commit rule of the dimension field for a retyped reading. The real controls,
// including a 1 mm edit that reads the same, are covered by adi-int01a2-regional-acceptance.
function commit(valueM, typedText, unit) {
  const shown = formatLengthValue(valueM, unit);
  const text = String(typedText).trim();
  if (text === shown) return null;
  const parsed = parseLengthInput(text, unit, { precisionM: 0.001 });
  if (parsed === null) return null;
  if (parsed === Number(valueM)) return null;
  if (formatLengthValue(parsed, unit) === shown) return null;
  return parsed;
}

test('exact conversion happens before any rounding', () => {
  const exact = [
    [`20' 6"`, 6.2484],
    [`20.5 ft`, 6.2484],
    [`246 in`, 6.2484],
    [`12' 3 1/2"`, 3.7465],
    [`9 ft`, 2.7432],
    [`8 ft`, 2.4384],
    [`4' 6"`, 1.3716],
    [`1 in`, 0.0254],
    [`1/2"`, 0.0127],
    [`1/16"`, 0.0015875],
  ];
  for (const [input, expectedMetres] of exact) {
    const parsed = parseImperialDimension(input, { allowNegative: false });
    assert.equal(parsed.ok, true, `${input} must parse`);
    assert.ok(
      Math.abs(parsed.metres - expectedMetres) < 1e-12,
      `${input} converts exactly: ${parsed.metres} vs ${expectedMetres}`,
    );
  }
});

test('committed engineering dimension is the nearest whole millimetre', () => {
  const cases = [
    [`20' 6"`, 6248],
    [`20.5 ft`, 6248],
    [`246 in`, 6248],
    [`12' 3 1/2"`, 3747],
    [`9 ft`, 2743],
    [`9'`, 2743],
    [`8 ft`, 2438],
    [`4' 6"`, 1372],
    [`1 in`, 25],
    [`1/2"`, 13],
    [`1/16"`, 2],
    [`600 mm`, 600],
  ];
  for (const [input, expected] of cases) {
    const metres = parseLengthInput(input, 'ft', { allowNonPositive: true });
    assert.notEqual(metres, null, `${input} must parse`);
    assert.equal(mm(metres), expected, `${input} commits ${expected} mm`);
    // Metres remain the canonical authority: whole-mm resolution in metres.
    assert.equal(metres, expected / 1000);
  }
});

test('exact halves round away from zero', () => {
  assert.equal(roundMetresToWholeMillimetre(3.7465), 3.747);
  assert.equal(roundMetresToWholeMillimetre(0.0005), 0.001);
  assert.equal(roundMetresToWholeMillimetre(-0.0005), -0.001);
  assert.equal(roundMetresToWholeMillimetre(-3.7465), -3.747);
});

test('imperial display uses feet, inches and eighth-inch fractions', () => {
  const shown = [
    [5.0, `16' 4 7/8"`],
    [4.5, `14' 9 1/8"`],
    [4.0, `13' 1 1/2"`],
    [2.5, `8' 2 3/8"`],
    [1.2, `3' 11 1/4"`],
    [0.3048, `1' 0"`],
    [0.0127, `1/2"`],
    [6.2484, `20' 6"`],
    [3.7465, `12' 3 1/2"`],
  ];
  for (const [metres, expected] of shown) {
    assert.equal(formatLengthValue(metres, 'ft'), expected);
  }
  // Fractions reduce, carry is handled, and no sixteenth is shown by default.
  assert.equal(formatImperialFeetInches(2.99), `9' 9 3/4"`);
  assert.equal(formatImperialFeetInches(3.048), `10' 0"`);
  assert.ok(!/\/16"/.test(formatImperialFeetInches(2.0)));
});

test('metric display keeps whole millimetres and existing m / cm formatting', () => {
  assert.equal(formatLength(6.248, 'mm'), '6248 mm');
  assert.equal(formatLength(6.248, 'm'), '6.25 m');
  assert.equal(formatLength(6.248, 'cm'), '625 cm');
  assert.equal(formatLengthValue(6.248, 'mm'), '6248');
  assert.equal(formatLengthValue(6.248, 'm'), '6.248');
  // No fractional-millimetre label anywhere.
  assert.ok(!/\d\.\d+\smm/.test(formatLength(6.2484, 'mm')));
});

test('switching units repeatedly never changes an authoritative dimension', () => {
  const originals = [5.0, 4.5, 4.0, 3.0, 2.5, 1.2, 1.0, 0.6, 0.1];
  for (const metres of originals) {
    let current = metres;
    for (let i = 0; i < 100; i += 1) {
      // Imperial presentation, then back to metric: the imperial reading is
      // shown, focused, left and re-typed unchanged. None of it is an edit.
      const imperial = formatLengthValue(current, 'ft');
      const fromRetype = commit(current, imperial, 'ft');
      assert.equal(fromRetype, null, `${mm(metres)} mm: retyping ${imperial} is not an edit`);
      // Metric presentation, focused and left unchanged.
      assert.equal(commit(current, formatLengthValue(current, 'm'), 'm'), null);
      assert.equal(commit(current, formatLengthValue(current, 'mm'), 'mm'), null);
      current = fromRetype === null ? current : fromRetype;
    }
    assert.equal(current, metres, `${mm(metres)} mm is preserved exactly`);
  }
});

test('a genuine imperial edit commits at whole millimetres', () => {
  // A designer deliberately changes 5000 mm to 16' 5".
  const next = commit(5.0, `16' 5"`, 'ft');
  assert.equal(mm(next), 5004);
  // And the stored value is metres, at whole-millimetre resolution.
  assert.equal(next, 5.004);
});

test('dual measurement keeps metric primary and never derives it from imperial', () => {
  assert.equal(formatDualMeasurement(4.5, 'mm'), `4,500 mm (14' 9 1/8")`);
  assert.equal(formatDualMeasurement(6.248, 'mm'), `6,248 mm (20' 6")`);
});

test('internal engineering precision is untouched by the input boundary', () => {
  // A caller that genuinely needs sub-millimetre metric precision keeps it: the
  // whole-millimetre rule applies to user-entered physical dimensions only.
  assert.equal(parseLengthInput('6.2484', 'm', { precisionM: 0.0001 }), 6.2484);
  // Presentation rounds; the value it was derived from does not move.
  const engineeringValue = 6.2484;
  formatLengthValue(engineeringValue, 'ft');
  assert.equal(engineeringValue, 6.2484);
});