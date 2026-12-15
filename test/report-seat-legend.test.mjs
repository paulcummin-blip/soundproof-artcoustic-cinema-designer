import test from 'node:test';
import assert from 'node:assert/strict';
import { identifyReportSeat } from '../src/components/report/technical/bassResponseGraphAuthority.js';
import { formatSeatPillLabel } from '../src/components/utils/seatLabel.js';
test('Primary legend restores the exact saved seat without touching the curve',()=>{
  const curve={id:'seat-r2-c3-eq',kind:'post-eq',data:[{frequency:40,spl:99}]};
  const seats=['seat-r1-c2','seat-r2-c2','seat-r2-c3'];
  const resolved=identifyReportSeat(curve,seats);
  assert.equal(formatSeatPillLabel(resolved.seatId),'R2S3');
  assert.equal(resolved.data,curve.data);
  assert.equal(identifyReportSeat(curve,seats.slice(0,2)),curve);
  for(const id of ['rsp-eq','seat-r2-c30-eq','seat-r1-c1-eq'])assert.equal(identifyReportSeat({...curve,id},seats).seatId,undefined);
});
