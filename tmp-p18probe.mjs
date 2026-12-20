import { readFileSync } from 'node:fs';
import { readReportParameter } from '@/components/report/reportParameterEvidence.js';
import { selectClientBassPerformance } from '@/components/report/client/selectClientBassPerformance.js';
import { isAssessedLevel } from '@/components/report/client/visualReportSeatStyle.js';
import { presentReportNumbers } from '@/components/report/reportNumberPresentation.js';

const summary = JSON.parse(readFileSync('/tmp/summary.json', 'utf8'));
const p18 = readReportParameter(summary, 18);
const bass = selectClientBassPerformance(summary, []);
console.log('readReportParameter P18:', JSON.stringify({ value: p18.value, level: p18.level, raw: p18.raw_value }));
console.log('card expression:', JSON.stringify(presentReportNumbers(p18.value)));
console.log('bassPerformance.p18:', JSON.stringify(bass?.p18));
console.log('isAssessedLevel(L2):', isAssessedLevel('L2'));
