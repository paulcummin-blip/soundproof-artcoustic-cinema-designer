// Frontend copy of assessDealerRun from base44/shared/systemHealth/dealerSyncHealth.js
// (the frontend cannot import from base44/). Behaviour is held identical by
// test/turnover-2027-calendar-rollover.test.mjs. Keep both in step.
//
// Year-specific health of the three independent dealer turnover streams,
// judged against the current Europe/London trading year. A previous-year
// success is never reported as a current-year success; it is only source
// freshness continuity for the 48-hour rule, and only when it finished before
// the new year's first scheduled run.

import { londonCalendarYear, firstScheduledRunAt } from './turnoverCalendar.js';

const HOUR = 3600000;
const MINUTE = 60000;
const FIRST_RUN_GRACE_MS = 60 * MINUTE;
export const labels = { partner: 'Partner', trade: 'Trade', richer_sounds: 'Richer Sounds' };
const utc = value => value || 'none recorded';
const ms = value => Date.parse(value);

const isComplete = r => r.status === 'SUCCESS' && r.finished_at && r.dealers_received > 0
  && r.dealers_received === r.dealers_matched && !r.error_count && !r.dealers_unmatched;

export function assessDealerRun(stream, history, now) {
  const year = londonCalendarYear(now);
  const due = firstScheduledRunAt(year);
  const runs = history.filter(r => r.dealer_stream === stream && !r.dry_run && r.status !== 'DRY_RUN')
    .sort((a, b) => ms(b.started_at) - ms(a.started_at));
  const currentRuns = runs.filter(r => Number(r.calendar_year) === year);
  const carried = runs.filter(r => Number(r.calendar_year) === year - 1 && ms(r.started_at) < due);

  const currentOk = currentRuns.find(isComplete);
  const carriedOk = carried.find(r => isComplete(r) && ms(r.finished_at) < due);
  const currentReceipt = currentRuns.find(r => r.import_finished_at);
  const carriedReceipt = carried.find(r => r.import_finished_at);

  const freshnessOk = currentOk || carriedOk;
  const receipt = (currentReceipt || carriedReceipt)?.import_finished_at;
  const syncAt = freshnessOk?.finished_at;

  const last = currentRuns[0] || carried[0];
  const stale = t => !Number.isFinite(ms(t)) || now - ms(t) >= 48 * HOUR;
  const pending = last?.status === 'RUNNING' && now - ms(last.started_at) < 15 * MINUTE;
  const importLate = stale(receipt);
  const syncLate = stale(syncAt);
  const healthy = last && isComplete(last);
  const awaitingFirstRun = currentRuns.length === 0 && now < due + FIRST_RUN_GRACE_MS;

  let code = null, reason = null, state;
  if (last && !pending && !healthy) {
    const incomplete = last.status === 'PARTIAL' || last.status === 'SUCCESS';
    code = incomplete ? 'INCOMPLETE' : 'FAILED';
    reason = last.error_summary || (last.status === 'RUNNING'
      ? 'Started but did not finish within 15 minutes. Check the workflow logs.'
      : 'Incomplete coverage: ' + last.dealers_matched + ' of ' + last.dealers_received + ' dealers matched. Check dealer links.');
  }
  if ((importLate || syncLate) && !(pending && !freshnessOk)) {
    const late = [importLate ? 'Portal workbook import' : null, syncLate ? 'Sound Proof sync' : null].filter(Boolean).join(' and ');
    reason = late + ' has no verified success in 48 hours. '
      + (reason || 'Check the 02:00 Portal import and the 03:00 Sound Proof schedule.');
    code = 'OVERDUE';
  }

  if (code === 'OVERDUE') state = 'OVERDUE';
  else if (code === 'FAILED') state = 'FAILED';
  else if (code === 'INCOMPLETE') state = 'INCOMPLETE';
  else if (pending) state = 'RUNNING';
  else if (currentRuns.length === 0) state = awaitingFirstRun ? 'AWAITING_FIRST_RUN' : 'NO_CURRENT_YEAR_RUN';
  else state = 'CURRENT';

  const reconciliation = !last ? 'No run recorded'
    : pending ? 'Running'
    : healthy ? (currentRuns.length === 0 ? 'Awaiting ' + year + ' run' : 'Complete')
    : code === 'INCOMPLETE' ? 'Incomplete'
    : 'Failed';

  const importYear = receipt ? (currentReceipt ? year : year - 1) : null;
  const syncYear = syncAt ? (currentOk ? year : year - 1) : null;
  const summary = labels[stream] + ' ' + year + ' | Last verified import ' + utc(receipt)
    + ' | Last complete sync ' + utc(syncAt);
  return {
    stream, label: labels[stream], tradingYear: year, state, code, summary, reason, reconciliation,
    awaitingFirstRun: state === 'AWAITING_FIRST_RUN',
    source: receipt, importYear, lastImportAt: receipt || null,
    lastSuccess: syncAt, syncYear, lastSyncAt: syncAt || null,
    currentYearSyncAt: currentOk?.finished_at || null,
    latest: last?.started_at, matched: freshnessOk?.dealers_matched,
    received: freshnessOk?.dealers_received,
    failureReason: code ? reason : null,
  };
}