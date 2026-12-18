// Frontend copy of base44/shared/turnoverCalendar.js (the frontend cannot
// import from base44/). Behaviour is held identical by
// test/turnover-2027-calendar-rollover.test.mjs. Keep both in step.
//
// Every trading-year boundary for the dealer turnover integration is a
// Europe/London calendar date. Pure; every function accepts an explicit clock.

export const TURNOVER_TIME_ZONE = 'Europe/London';

const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TURNOVER_TIME_ZONE,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',
});

function asMs(value) {
  return value instanceof Date ? value.getTime() : Number(value);
}

export function londonParts(value = Date.now()) {
  const out = {};
  for (const part of formatter.formatToParts(new Date(asMs(value)))) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return out;
}

export function londonCalendarYear(value = Date.now()) {
  return londonParts(value).year;
}

export function londonWallClockToInstant(year, month, day, hour = 0, minute = 0) {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let instant = wall;
  for (let pass = 0; pass < 2; pass += 1) {
    const p = londonParts(instant);
    instant -= Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - wall;
  }
  return instant;
}

/** First scheduled import of a trading year: 03:00 London on 1 January. */
export function firstScheduledRunAt(year) {
  return londonWallClockToInstant(year, 1, 1, 3, 0);
}