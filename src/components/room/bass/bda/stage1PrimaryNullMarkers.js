// stage1PrimaryNullMarkers.js
// ---------------------------------------------------------------------------
// PRESENTATION ONLY. Identifies acoustically significant cancellations in the
// PRIMARY seating response for the dashed markers on the Stage 1 graph.
//
// It reuses the existing fractional-octave detector (same smoothing, same
// reference shoulders, same interpolated bandwidth) and only changes the
// presentation thresholds: deep >= 10 dB, severe >= 15 dB, minimum bandwidth
// 1/8 octave. These are Artcoustic diagnostic indicators, NOT RP22 criteria.
// Nothing here feeds ranking, qualification or the acoustic engine.
//
// Assessed: the Primary average and each individual Primary seat, across the
// whole supplied (displayed) range. Overlapping regions merge into one marker.
// Secondary seats are never assessed.
// ---------------------------------------------------------------------------

import { STAGE1_NULL_RULE } from "@/components/room/bass/stage1/stage1Constants";
import { detectFrequencyDefinedDepressions } from "@/components/room/bass/stage1/stage1NullDetector";

export const PRIMARY_NULL_PRESENTATION_RULE = Object.freeze({
  ...STAGE1_NULL_RULE,
  broadDepthDb: 10,
  severeDepthDb: 15,
  minBandwidthFractionOctave: 1 / 8,
});

const detect = (curve, band) => detectFrequencyDefinedDepressions(curve, PRIMARY_NULL_PRESENTATION_RULE, band);

/**
 * @param {object} preview — { primaryAverage, seats: [{ seatId, priority, curve }] }
 * @returns {Array<{ hz, depthDb, severe, scope: "group"|"seat", seatCount }>}
 *   `scope` "group" = present in the Primary average; "seat" = individual
 *   Primary seat(s) only. `seatCount` = individual Primary seats affected.
 */
export function buildPrimaryNullMarkers(preview) {
  const average = (preview?.primaryAverage || []).filter((p) => Number.isFinite(p?.spl));
  const primarySeats = (preview?.seats || []).filter((s) => s?.priority === "primary");
  const allFreqs = [...average, ...primarySeats.flatMap((s) => s.curve || [])]
    .map((p) => p?.frequency).filter(Number.isFinite);
  if (!allFreqs.length) return [];
  // The whole supplied range is assessed (it is the displayed range).
  const band = { minHz: Math.min(...allFreqs), maxHz: Math.max(...allFreqs) };

  const events = [];
  detect(average, band).forEach((d) => events.push({ ...d, scope: "group", seatId: null }));
  primarySeats.forEach((seat) => {
    detect(seat.curve, band).forEach((d) => events.push({ ...d, scope: "seat", seatId: seat.seatId }));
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
      clusters.push({ startHz: e.startHz, endHz: e.endHz, events: [e] });
    }
  }

  const deepest = (list) => list.reduce((best, e) => (e.depthDb > best.depthDb ? e : best));
  return clusters.map(({ events: list }) => {
    const groupEvents = list.filter((e) => e.scope === "group");
    const seatIds = new Set(list.filter((e) => e.scope === "seat").map((e) => e.seatId));
    // A group-average null defines the marker; seats only support it.
    const lead = groupEvents.length ? deepest(groupEvents) : deepest(list);
    return {
      hz: lead.centreHz,
      depthDb: lead.depthDb,
      severe: lead.depthDb >= PRIMARY_NULL_PRESENTATION_RULE.severeDepthDb,
      scope: groupEvents.length ? "group" : "seat",
      seatCount: seatIds.size,
    };
  }).sort((a, b) => a.hz - b.hz);
}

/** "48 Hz · −14 dB". Depth is floored so the label never overstates severity. */
export function formatNullMarkerLabel(marker) {
  const base = `${Math.round(marker.hz)} Hz · −${Math.floor(marker.depthDb)} dB`;
  if (marker.scope === "seat") return `${base} · ${marker.seatCount > 1 ? `${marker.seatCount} seats` : "1 seat"}`;
  return base;
}