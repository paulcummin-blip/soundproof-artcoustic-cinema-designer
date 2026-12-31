// stage1PrimaryNullMarkers.js
// ---------------------------------------------------------------------------
// UAT-07D: one surrounding-response diagnostic for preliminary layout advice
// and graph markers. Use the existing lightly smoothed 60th-percentile reference
// within +/- 1 octave, with interpolated edges at the approved depth. It is not
// an RP22 criterion or a change to the displayed curves or acoustic engine.
export const PRIMARY_NULL_DEEP_DB = 6;
export const PRIMARY_NULL_SEVERE_DB = 15; // existing marker emphasis only
export const PRIMARY_NULL_MIN_BANDWIDTH_HZ = 10;
// Light smoothing (about three points at 32 per octave) only removes
// single-sample irregularities; the 10 Hz width rule does the real work.
const SMOOTHING_HALF_OCTAVE = 1 / 24;
const REFERENCE_HALF_OCTAVE = 1;

// "Surrounding response" level: the 60th percentile of the window. Slightly
// above the median so a broad cancellation (or one near the edge of the range,
// where the window is truncated) does not drag its own reference down.
const REFERENCE_PERCENTILE = 0.6;
export const PRELIMINARY_CANCELLATION_VERSION = 'uat08d-1';
export const CANCELLATION_BANDS = { focus: [30, 60], standard: [20, 120], upper: [60, 120] };
export const cancellationInBand = (e, [lo, hi]) => (e.startHz ?? e.centreHz) < hi && (e.endHz ?? e.centreHz) > lo;

function lowerBound(values, value) {
  let lo = 0, hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (values[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Existing light smoothing and surrounding percentile, with sliding windows.
 * The sorted window is reused at every frequency for the interactive Guide. */
export function measureDepressionDepths(curve) {
  if (!Array.isArray(curve) || curve.length < 3) return [];
  const usable = p => Number.isFinite(p?.frequency) && p.frequency > 0 && Number.isFinite(p?.spl);
  const points = curve.every((p, i) => usable(p) && (!i || p.frequency >= curve[i - 1].frequency))
    ? curve : curve.filter(usable).sort((a, b) => a.frequency - b.frequency);
  if (points.length < 3) return [];
  let lo = 0, hi = 0;
  const ratio = 2 ** SMOOTHING_HALF_OCTAVE;
  const smooth = points.map(({ frequency }) => {
    while (points[lo].frequency < frequency / ratio) lo++;
    while (hi < points.length && points[hi].frequency <= frequency * ratio) hi++;
    let sum = 0;
    for (let i = lo; i < hi; i++) sum += points[i].spl;
    return sum / (hi - lo);
  });
  lo = 0; hi = 0;
  const sorted = [];
  const referenceRatio = 2 ** REFERENCE_HALF_OCTAVE;
  return points.map(({ frequency }, i) => {
    while (hi < points.length && points[hi].frequency <= frequency * referenceRatio) {
      const value = smooth[hi++];
      sorted.splice(lowerBound(sorted, value), 0, value);
    }
    while (points[lo].frequency < frequency / referenceRatio) sorted.splice(lowerBound(sorted, smooth[lo++]), 1);
    return { frequency, depthDb: Math.max(0, sorted[Math.floor(REFERENCE_PERCENTILE * sorted.length)] - smooth[i]) };
  });
}

/** Cancellations in one curve: [{ centreHz, startHz, endHz, widthHz, depthDb }]. */
export function detectBroadCancellations(curve) {
  return findSustainedDepressions(measureDepressionDepths(curve));
}

export function findSustainedDepressions(depths, depthDb = PRIMARY_NULL_DEEP_DB) {
  if (depths.length < 3) return [];

  const crossing = (a, b) => (a.depthDb === b.depthDb ? a.frequency
    : a.frequency + ((depthDb - a.depthDb) / (b.depthDb - a.depthDb)) * (b.frequency - a.frequency));

  const out = [];
  let i = 0;
  while (i < depths.length) {
    if (depths[i].depthDb < depthDb) { i += 1; continue; }
    let j = i;
    while (j + 1 < depths.length && depths[j + 1].depthDb >= depthDb) j += 1;
    const startHz = i > 0 ? crossing(depths[i - 1], depths[i]) : depths[i].frequency;
    const endHz = j < depths.length - 1 ? crossing(depths[j], depths[j + 1]) : depths[j].frequency;
    const deepest = depths.slice(i, j + 1).reduce((b, p) => (p.depthDb > b.depthDb ? p : b));
    const widthHz = endHz - startHz;
    if (widthHz >= PRIMARY_NULL_MIN_BANDWIDTH_HZ) {
      out.push({ centreHz: deepest.frequency, startHz, endHz, widthHz, depthDb: deepest.depthDb });
    }
    i = j + 1;
  }
  return out;
}

/**
 * @param {object} preview — { primaryAverage, seats: [{ seatId, priority, curve }] }
 * @returns {Array<{ hz, depthDb, severe, scope, seatCount, primaryTotal, widthHz }>}
 *   `scope` "group" = widespread Primary seating problem: the Primary average
 *   is cancelled there, or at least two and at least half of the Primary seats
 *   are. "seat" = a problem confined to individual Primary seat(s).
 */
export function primaryCancellationEvents(primaryAverage, primarySeats) {
  return [
    ...detectBroadCancellations(primaryAverage).map((d) => ({ ...d, scope: "group", seatId: null })),
    ...primarySeats.flatMap((seat) => detectBroadCancellations(seat.curve)
      .map((d) => ({ ...d, scope: "seat", seatId: seat.seatId }))),
  ];
}

export function buildPrimaryNullMarkers(preview, measuredEvents) {
  const primarySeats = (preview?.seats || []).filter((s) => s?.priority === "primary");
  const events = measuredEvents ? [...measuredEvents] : primaryCancellationEvents(preview?.primaryAverage, primarySeats);
  if (!events.length) return [];

  // Merge overlapping frequency regions into clusters.
  events.sort((a, b) => a.startHz - b.startHz);
  const clusters = [];
  for (const e of events) {
    const last = clusters[clusters.length - 1];
    if (last && e.startHz <= last.endHz) {
      last.events.push(e);
      last.endHz = Math.max(last.endHz, e.endHz);
    } else {
      clusters.push({ endHz: e.endHz, events: [e] });
    }
  }

  const primaryTotal = primarySeats.length;
  const deepest = (list) => list.reduce((best, e) => (e.depthDb > best.depthDb ? e : best));
  return clusters.map(({ events: list }) => {
    const groupEvents = list.filter((e) => e.scope === "group");
    const seatCount = new Set(list.filter((e) => e.scope === "seat").map((e) => e.seatId)).size;
    // The average may establish widespread scope, but never hide the worst seat.
    const lead = deepest(list);
    const widespread = groupEvents.length > 0 || (seatCount >= 2 && seatCount * 2 >= primaryTotal);
    return {
      hz: lead.centreHz,
      depthDb: lead.depthDb,
      severe: lead.depthDb >= PRIMARY_NULL_SEVERE_DB,
      scope: widespread ? "group" : "seat",
      seatCount,
      primaryTotal,
      widthHz: lead.widthHz,
      startHz: lead.startHz,
      endHz: lead.endHz,
    };
  }).sort((a, b) => a.hz - b.hz);
}

/** "48 Hz · −14 dB"; an individual-seat problem adds "· 1 seat" / "· 2 seats". Depth is floored so the label never overstates severity. */
export function formatNullMarkerLabel(marker) {
  const base = `${Math.round(marker.hz)} Hz · −${Math.floor(marker.depthDb)} dB`;
  if (marker.scope === "seat") return `${base} · ${marker.seatCount > 1 ? `${marker.seatCount} seats` : "1 seat"}`;
  return base;
}