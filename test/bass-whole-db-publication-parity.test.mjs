import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeP19, gradeP20 } from '@/components/utils/rp22/bassGradingAuthority';
import { formatP19Display, formatP19P20DeviationText } from '@/components/utils/rp22/resolveRp22DesignValue';
import { formatBassParameterValue } from '@/components/room/bass/bassParameterValueFormatter';
import { buildRp22GraphMarkers } from '@/components/room/bass/rp22GraphMarkers';
import { buildP20SeatRows } from '@/components/room/bass/p20SeatPresentation';
import { resolvePublishedResultText } from '@/components/utils/rp22/publishedResultPresentation';
import { formatP20MarkerLabel } from '@/components/room/bass/p20DisplayAuthority';
import { displayDeltaDb } from '@/components/room/bass/optimiserPlan/optimiserDisplayDelta';
import { readFileSync } from 'node:fs';

test('P19/P20 design value, display and published grade share the same whole-dB boundary', () => {
  for (const [raw, value, level] of [[5.3,5,2],[5.9,5,2],[5.999999999,5,2],[6,6,1],[6.6,6,1]]) {
    const expected = `±${value} dB`;
    assert.equal(gradeP19(raw), level);
    assert.equal(gradeP20(raw), level);
    assert.equal(formatP19Display(raw), expected);
    assert.equal(formatP19P20DeviationText(raw), expected);
    for (const key of ['p19','p20']) {
      assert.equal(formatBassParameterValue(key, raw), expected);
      assert.equal(resolvePublishedResultText(key,{rawValue:raw,statedText:`±${raw} dB`}), expected);
    }
  }
  assert.equal(formatP19Display(.99), '<1 dB');
  assert.equal(formatP19Display(5.9,'±5.9 dB'),'±5 dB');
  assert.equal(formatP19Display(null,'±5.9 dB'),'±5 dB');
  assert.equal(displayDeltaDb(5.9,5.3),0);
  assert.equal(displayDeltaDb(6.6,5.9),1);
});
test('reported screenshot case: selected seat and official worst stay separate and whole dB', () => {
  const rows=[{seatId:'seat-r1-c1',variationDbRaw:5.3,worstFrequencyHz:101,level:gradeP20(5.3)},
    {seatId:'seat-r2-c1',variationDbRaw:6.6,worstFrequencyHz:122,level:gradeP20(6.6)}];
  const snapshot=JSON.stringify(rows);
  const seats=rows.map((r,i)=>({id:r.seatId,row:i+1,column:1}));
  const pills=buildP20SeatRows(seats,rows).flatMap(r=>r.seats);
  const markers=buildRp22GraphMarkers({finalSeatVariationData:{p20:{perSeatResults:rows,worstSeatId:'seat-r2-c1'}}},'seat-r1-c1');
  assert.equal(pills[0].displayVariationDb,'±5 dB');
  assert.equal(pills[0].level,'L2');
  assert.equal(pills[0].p20Display.displayVariationText,'±5 dB');
  assert.equal(pills[1].displayVariationDb,'±6 dB');
  assert.equal(pills[1].level,'L1');
  assert.equal(formatP20MarkerLabel(markers.p20SelectedSeatDisplay),'P20 worst point · seat-r1-c1 · 101 Hz · ±5 dB');
  assert.equal(formatP20MarkerLabel(markers.p20WorstDisplay),'P20 worst point · seat-r2-c1 · 122 Hz · ±6 dB');
  assert.equal(JSON.stringify(rows),snapshot,'raw values and seat identities remain unchanged');
  const hover=readFileSync('src/components/room/bass/BassResultDetailTooltip.jsx','utf8');
  assert.match(hover,/p20Display\.displayVariationText/);
  assert.doesNotMatch(hover,/p20Display\.exactDeviationDb|p20Display\.exactVariationText/);
});
