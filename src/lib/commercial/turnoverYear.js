// The trading year shown on dealer turnover surfaces is the Europe/London
// calendar year, the same boundary the scheduled sync and System Health use.
// The browser's own time zone never decides which year a dealer is shown.

import { londonCalendarYear } from "./turnoverCalendar.js";

export { londonCalendarYear };

export function turnoverLabel(value = Date.now()) {
  return `${londonCalendarYear(value)} Turnover`;
}