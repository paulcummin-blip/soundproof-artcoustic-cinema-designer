// stage1PrimaryNullMarkers.js
// ---------------------------------------------------------------------------
// PRESENTATION ONLY. Highlights significant, broad cancellations in the PRIMARY
// seating response for the dashed markers on the Stage 1 graph: the kind an
// experienced cinema designer would consider problematic.
//
// Artcoustic diagnostic thresholds (NOT RP22 criteria):
//   deep cancellation   >= 10 dB
//   severe cancellation >= 15 dB
//   minimum bandwidth   10 Hz
//
// One consistent definition:
//   * Depth is measured against the SURROUNDING response: a robust level (60th
//     percentile) of the lightly smoothed response within +/- 1 octave. It is
//     not pulled down by the cancellation itself, so broad low-frequency nulls
//     are measured at close to their true depth.
//   * The depressed region is the contiguous span where depth >= 10 dB, with
//     interpolated edge crossings. Its width in Hz is the cancellation
//     bandwidth. Narrower than 10 Hz is ignored however deep.
//
// Assessed across the whole supplied (displayed) range: the Primary average and
// every individual Primary seat. Overlapping regions merge into one marker.
// Secondary seats are never assessed. The curves are read, never altered; no
// ranking, qualification, RP22 grading or engine code is involved.
// ---------------------------------------------------------------------------

export const PRIMARY_NULL_DEEP_DB = 10;
export const PRIMARY_NULL_SEVERE_DB = 15;
export const PRIMARY_NULL_MIN_BANDWIDTH_HZ = 10;
// Light smoothing (about three points at 32 per octave) only removes
// single-sample irregularities; the 10 Hz width rule does the real work.
const SMOOTHING_HALF_OCTAVE = 1 / 24;
const REFERENCE_HALF_OCTAVE = 1;

// "Surrounding response" level: the 60th percentile of the window. Slightly
// above the median so a broad cancellation (or one near the edge of the range,
// where the window is truncated) does not drag its own reference down.
const REFERENCE_PERCENTILE = 0.6;
const surroundingLevel = (values) => {
  const v = values.slice().sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.floor(REFERENCE_PERCENTILE * v.length))];
};

function inWindow(points, centreHz, halfOctave, pick) {
  const lo = centreHz / 2 ** halfOctave;
  const hi = centreHz * 2 ** halfOctave;
  const out = [];
  for (const p of points) if (p.frequency >= lo && p.frequency <= hi) out.push(pick(p));
  return out;
}

/**
 * The depth of the response below its surrounding level at every point, using the
 * one definition of "depth" this module and the practical placement evidence share.
 * Any depth is reported (there is no threshold here): [{ frequency, depthDb }].
 */
export function measureDepressionDepths(curve) {
  const points = (Array.isArray(curve) ? curve : [])
    .filter((p) => Number.isFinite(p?.frequency) && p.frequency > 0 && Number.isFinite(p?.spl))
    .slice().sort((a, b) => a.frequency - b.frequency);
  if (points.length < 3) return [];
  const smooth = points.map((p) => {
    const vals = inWindow(points, p.frequency, SMOOTHING_HALF_OCTAVE, (q) => q.spl);
    return { frequency: p.frequency, spl: vals.reduce((s, v) => s + v, 0) / vals.length };
  });
  return smooth.map((p) => ({
    frequency: p.frequency,
    depthDb: Math.max(0, surroundingLevel(inWindow(smooth, p.frequency, REFERENCE_HALF_OCTAVE, (q) => q.spl)) - p.spl),
  }));
}

/** Cancellations in one curve: [{ centreHz, startHz, endHz, widthHz, depthDb }]. */
export function detectBroadCancellations(curve) {
  const depths = measureDepressionDepths(curve);
  if (depths.length < 3) return [];

  const crossing = (a, b) => (a.depthDb === b.depthDb ? a.frequency
    : a.frequency + ((PRIMARY_NULL_DEEP_DB - a.depthDb) / (b.depthDb - a.depthDb)) * (b.frequency - a.frequency));

  const out = [];
  let i = 0;
  while (i < depths.length) {
    if (depths[i].depthDb < PRIMARY_NULL_DEEP_DB) { i += 1; continue; }
    let j = i;
    while (j + 1 < depths.length && depths[j + 1].depthDb >= PRIMARY_NULL_DEEP_DB) j += 1;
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
export function buildPrimaryNullMarkers(preview) {
  const primarySeats = (preview?.seats || []).filter((s) => s?.priority === "primary");
  const events = [];
  detectBroadCancellations(preview?.primaryAverage).forEach((d) => events.push({ ...d, scope: "group", seatId: null }));
  primarySeats.forEach((seat) => {
    detectBroadCancellations(seat.curve).forEach((d) => events.push({ ...d, scope: "seat", seatId: seat.seatId }));
  });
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
    // A group-average null defines the marker; seats only support it.
    const lead = groupEvents.length ? deepest(groupEvents) : deepest(list);
    const widespread = groupEvents.length > 0 || (seatCount >= 2 && seatCount * 2 >= primaryTotal);
    return {
      hz: lead.centreHz,
      depthDb: lead.depthDb,
      severe: lead.depthDb >= PRIMARY_NULL_SEVERE_DB,
      scope: widespread ? "group" : "seat",
      seatCount,
      primaryTotal,
      widthHz: lead.widthHz,
    };
  }).sort((a, b) => a.hz - b.hz);
}

/** "48 Hz · −14 dB"; an individual-seat problem adds "· 1 seat" / "· 2 seats". Depth is floored so the label never overstates severity. */
export function formatNullMarkerLabel(marker) {
  const base = `${Math.round(marker.hz)} Hz · −${Math.floor(marker.depthDb)} dB`;
  if (marker.scope === "seat") return `${base} · ${marker.seatCount > 1 ? `${marker.seatCount} seats` : "1 seat"}`;
  return base;
}