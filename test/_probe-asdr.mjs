// TEMPORARY diagnostic — ASDR-01.1 verification of the Osprey House summary.
// Removed once the regression suite is in place.
import { readFileSync } from 'node:fs';
import { summariseEngineeringResults } from '../src/components/engineering/engineeringSummaryAuthority.js';

const fixture = JSON.parse(readFileSync('./test/fixtures/asdr01-1-osprey-publication.json', 'utf8'));
const seats = fixture.seat_priority_fingerprint.split('|').map((pair) => {
  const [id, priority] = pair.split(':');
  return { id, priority };
});

const summary = summariseEngineeringResults({
  designRatingAuthority: { parameters: fixture.parameter_authority, seatIds: fixture.scopes.project },
  seats,
  seatHudById: {},
  roomResultsByParameter: {},
  perSeatRp23: {},
});

console.log('DPI', {
  primary: summary?.primary?.designPerformanceIndex,
  secondary: summary?.secondary?.designPerformanceIndex,
  project: summary?.project?.designPerformanceIndex,
});
for (const scope of ['primary', 'secondary', 'project']) {
  const cats = summary?.[scope]?.categories || [];
  console.log(scope, cats.filter(c => !c.isScreen).map(c => `${c.label}=${c.floorLevel}`).join(' · '));
}
console.log('parameterSummaries p1', {
  primary: summary?.parameterSummaries?.primary?.p1,
  secondary: summary?.parameterSummaries?.secondary?.p1,
});
console.log('p17 contribution', (summary?.project?.scorecard?.contributions || []).find(c => c.key === 'p17'));