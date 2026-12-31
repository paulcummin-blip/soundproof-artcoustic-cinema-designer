import { resolveSeatPriority, PRIMARY } from '@/components/utils/seatPriorityAuthority';
import { CANCELLATION_BANDS, cancellationInBand, detectBroadCancellations, PRELIMINARY_CANCELLATION_VERSION } from './stage1PrimaryNullMarkers';

const inView = events => events.filter(event => cancellationInBand(event, CANCELLATION_BANDS.standard));

// Measure the complete, unrounded 32 PPO transfer before cropping the graph.
// Keep compact events, not a second copy of the response curves.
export function measurePreliminaryAcoustics(transfer, seats, tuning, sourceCount) {
  const curves = transfer?.seatCurves || [];
  if (!curves.length) return null;
  const entries = curves.map(c => ({
    seatId: c.originalSeatId || c.seatKey,
    priority: resolveSeatPriority(seats[c.seatIndex]) === PRIMARY ? 'primary' : 'secondary',
    curve: c.responseData,
  }));
  const average = group => {
    if (!group.length) return [];
    if (group.length === 1) return group[0].curve;
    return group[0].curve.map(({ frequency }, i) => ({ frequency,
      spl: group.reduce((sum, s) => sum + s.curve[i].spl, 0) / group.length }));
  };
  const groupEvents = group => inView(detectBroadCancellations(average(group)))
    .map(event => ({ ...event, scope: 'group', seatId: null }));
  const primary = entries.filter(s => s.priority === 'primary');
  const individual = entries.flatMap(s => inView(detectBroadCancellations(s.curve))
    .map(event => ({ ...event, scope: 'seat', seatId: s.seatId, priority: s.priority })));
  // Relative seat transfer per unit input energy, not cabinet capability or SPL.
  const drive = 10 * Math.log10(tuning?.length
    ? tuning.reduce((sum, s) => sum + 10 ** (s.gainDb / 10), 0) : sourceCount);
  const usefulOutputDb = Math.min(...(primary.length ? primary : entries).map(s => {
    const samples = s.curve.filter(p => p.frequency >= 20 && p.frequency <= 80);
    return samples.reduce((sum, p) => sum + p.spl, 0) / samples.length - drive;
  }));
  return {
    version: PRELIMINARY_CANCELLATION_VERSION,
    primary: [...groupEvents(primary), ...individual.filter(s => s.priority === 'primary')],
    occupied: [...groupEvents(entries), ...individual],
    rsp: inView(detectBroadCancellations(transfer.rspCurve)),
    usefulOutputDb: Number.isFinite(usefulOutputDb) ? usefulOutputDb : null,
  };
}