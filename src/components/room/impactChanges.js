import { resolveSeatPriority, PRIMARY } from '@/components/utils/seatPriorityAuthority';
import { formatSeatPillLabel } from '@/components/utils/seatLabel';

const roomParams = [3, 7, 11, 12, 13, 15];
const seatParams = [1, 4, 5, 6, 9, 10, 16, 17, 23];

function rank(level) {
  if (level === 'FAIL' || level === 0) return 0;
  const match = /^L?([1-4])$/.exec(String(level));
  return match ? Number(match[1]) : null;
}

function display(n, metric, formatLength) {
  if (n === 1 && Number.isFinite(metric.valueM)) return formatLength(metric.valueM);
  if (n === 7 && Number.isFinite(metric.value)) return metric.value + '°';
  if (n === 11 && Number.isFinite(metric.value)) return metric.value + ' outside';
  return metric.formatted || '';
}

// Only compare like-for-like seats. The RSP is not an additional audience seat.
export function impactChanges(before, now, seats, formatLength, active) {
  if (!before || !now) return [];
  const groups = [];
  for (const n of [...roomParams, ...seatParams]) {
    const room = roomParams.includes(n);
    const changes = [];
    const get = (source, id) => room ? source.gradedParameters?.primary?.[n]
      : n === 23 ? source.perSeatRp23?.[id] : source.perSeatRp22?.[id]?.rp22?.[n];
    for (const seat of room ? [null] : seats) {
      const id = seat?.id;
      if (!room && (!id || id === 'mlp' || seat.__isSyntheticMLP)) continue;
      const b = get(before, id), a = get(now, id);
      const from = rank(b?.level), to = rank(a?.level);
      if (from == null || to == null) continue;
      const was = display(n, b, formatLength), value = display(n, a, formatLength);
      if (from === to && (!active || !was || !value || was === value)) continue;
      changes.push({ id, label: room ? 'Room' : formatSeatPillLabel(id), primary: room || resolveSeatPriority(seat) === PRIMARY,
        from: b.level, to: a.level, delta: to - from, was, value });
    }
    if (!changes.length) continue;
    const upper = changes.filter(x => x.delta > 0).length;
    const lower = changes.filter(x => x.delta < 0).length;
    const priority = changes.some(x => x.primary && x.delta !== 0);
    changes.sort((a,b) => Number(!!b.delta) - Number(!!a.delta) || Number(b.primary) - Number(a.primary));
    groups.push({ n, room, changes, upper, lower, order: priority ? 0 : upper + lower ? 1 : 2 });
  }
  return groups.sort((a,b) => a.order - b.order);
}
