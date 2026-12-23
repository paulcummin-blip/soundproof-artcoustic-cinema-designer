import { parseLengthInput, formatLengthValue, formatLength, formatDualMeasurement } from '../src/components/utils/measurementUnits.js';

const cases = [
  [`20' 6"`, 6248], [`20.5 ft`, 6248], [`246 in`, 6248], [`246"`, 6248],
  [`12' 3 1/2"`, 3747], [`9 ft`, 2743], [`8 ft`, 2438], [`4' 6"`, 1372],
  [`1 in`, 25], [`1/2"`, 13], [`1/16"`, 2], [`600 mm`, 600], [`9'`, 2743],
];
let bad = 0;
for (const [input, mm] of cases) {
  const m = parseLengthInput(input, 'ft', { allowNonPositive: true });
  const got = m === null ? null : Math.round(m * 1000);
  if (got !== mm) { bad++; console.log('FAIL', input, 'expected', mm, 'got', got); }
}
console.log(bad === 0 ? 'CONVERSIONS OK' : `${bad} CONVERSION FAILURES`);

// Display at nearest 1/8 inch
const disp = [[6.2484,'20\' 6"'], [3.7465,'12\' 3 1/2"'], [2.4384,'8\' 0"'], [4.5,'14\' 9 1/8"'], [0.3048,'1\' 0"'], [0.0127,'1/2"']];
for (const [m, want] of disp) {
  const got = formatLengthValue(m, 'ft');
  if (got !== want) { bad++; console.log('DISPLAY FAIL', m, 'expected', want, 'got', got); }
}
console.log(bad === 0 ? 'DISPLAY OK' : `${bad} TOTAL FAILURES`);

// Round-trip stability: no drift across repeated switches
const originals = [5.0, 4.5, 4.0, 3.0, 2.5, 1.2, 1.0, 0.6, 0.1];
for (const m of originals) {
  const shown = formatLengthValue(m, 'ft');
  const back = parseLengthInput(shown, 'ft', { allowNonPositive: true });
  const drift = Math.abs(back - m) * 1000;
  const sameDisplay = formatLengthValue(back, 'ft') === shown;
  if (!sameDisplay) { bad++; console.log('DRIFT', m, shown, back); }
  console.log(`${Math.round(m*1000)} mm -> ${shown} -> ${Math.round(back*1000)} mm (displayed-equivalent: ${sameDisplay})`);
}
console.log('dual:', formatDualMeasurement(4.5, 'mm'), '|', formatDualMeasurement(6.248, 'mm'));
