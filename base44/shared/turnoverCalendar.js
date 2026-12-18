// Turnover calendar-year authority.
//
// Every trading-year boundary for the dealer turnover integration is a
// Europe/London calendar date. This module is the single place that turns an
// instant into a London calendar year and finds the first scheduled import of
// a year, so the scheduled workflows, the sync function, System Health and the
// dealer-facing labels can never disagree about which year is "current".
// Pure and dependency-free; every function accepts an explicit clock.

export const TURNOVER_TIME_ZONE = 'Europe/London';
export const MIN_TURNOVER_YEAR = 2020;
export const MAX_TURNOVER_YEAR = 2100;

const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TURNOVER_TIME_ZONE,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',
});

function asMs(value) {
  return value instanceof Date ? value.getTime() : Number(value);
}

/** London wall-clock parts of an instant (Date or epoch ms). */
export function londonParts(value = Date.now()) {
  const ms = asMs(value);
  const out = {};
  for (const part of formatter.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return out;
}

/** The Europe/London calendar year of an instant. */
export function londonCalendarYear(value = Date.now()) {
  return londonParts(value).year;
}

/** The instant (epoch ms) at which London shows the given wall-clock time. */
export function londonWallClockToInstant(year, month, day, hour = 0, minute = 0) {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let instant = wall;
  // Two passes settle the GMT/BST offset, including around a clock change.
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

/**
 * Resolve the calendar year a sync run should reconcile.
 * - No year supplied: the current London calendar year (the scheduled path).
 * - A year supplied: it must be a valid whole calendar year; it is used as
 *   requested so historical years stay available.
 */
export function resolveTurnoverCalendarYear(requested, now = Date.now()) {
  if (requested === undefined || requested === null || requested === '') {
    return { ok: true, year: londonCalendarYear(now), explicit: false };
  }
  const year = typeof requested === 'string' && requested.trim() !== '' ? Number(requested) : requested;
  if (!Number.isInteger(year) || year < MIN_TURNOVER_YEAR || year > MAX_TURNOVER_YEAR) {
    return { ok: false, year: null, explicit: true };
  }
  return { ok: true, year, explicit: true };
}