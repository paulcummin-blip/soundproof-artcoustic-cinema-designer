// roomResponseDisplay.js
// ---------------------------------------------------------------------------
// Presentation-only policy for the default "Room Response" graph.
//
// The room response is the product-independent normalised room transfer
// (flat 94 dB reference source). It is shown at a nominal level so it sits in a
// sensible place on the graph. The offset is ONE constant added to every plotted
// point, so the acoustic shape — every peak, dip and null — is preserved exactly.
// No smoothing is applied here, and nothing here is read by any calculation,
// RP22 grading, ADI ranking or stored engineering evidence.
// ---------------------------------------------------------------------------

export const ROOM_RESPONSE_NOMINAL_DB = 95;
export const ROOM_RESPONSE_COLOR = "#1B1A1A";
const ASSESSMENT_BAND_HZ = [20, 200];

const finitePoints = (data) => (Array.isArray(data) ? data : [])
  .filter((point) => Number.isFinite(point?.frequency) && Number.isFinite(point?.spl));

/** The single constant that places the average plotted level at the nominal level. */
export function computeNominalOffsetDb(seriesList, targetDb = ROOM_RESPONSE_NOMINAL_DB, band = ASSESSMENT_BAND_HZ) {
  let sum = 0;
  let count = 0;
  for (const series of seriesList || []) {
    for (const point of finitePoints(series?.data)) {
      if (point.frequency < band[0] || point.frequency > band[1]) continue;
      sum += point.spl;
      count++;
    }
  }
  return count ? targetDb - sum / count : 0;
}

/**
 * Whole-10-dB vertical range that contains the complete response with padding,
 * never narrower than `minSpanDb`, so peaks and nulls are never clipped.
 */
export function resolveRoomResponseYDomain(seriesList, { stepDb = 10, padDb = 5, minSpanDb = 40 } = {}) {
  let min = Infinity;
  let max = -Infinity;
  for (const series of seriesList || []) {
    for (const point of finitePoints(series?.data)) {
      if (point.spl < min) min = point.spl;
      if (point.spl > max) max = point.spl;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  let lower = Math.floor((min - padDb) / stepDb) * stepDb;
  let upper = Math.ceil((max + padDb) / stepDb) * stepDb;
  let growLower = true;
  while (upper - lower < minSpanDb) {
    if (growLower) lower -= stepDb; else upper += stepDb;
    growLower = !growLower;
  }
  return [lower, upper];
}

/**
 * Prepare the room-only preview series for display. Series that are not
 * product-independent room previews are returned untouched.
 * @returns {{ series: Array, yDomain: [number, number]|null, offsetDb: number }}
 */
export function buildRoomResponseDisplay(seriesList) {
  const list = Array.isArray(seriesList) ? seriesList : [];
  const isRoomPreview = list.length > 0 && list.every((series) => series?.kind === "room-response-preview");
  if (!isRoomPreview) return { series: list, yDomain: null, offsetDb: 0 };

  const offsetDb = computeNominalOffsetDb(list);
  const single = list.length === 1;
  const series = list.map((item) => ({
    ...item,
    data: item.data.map((point) => (Number.isFinite(point?.spl) ? { ...point, spl: point.spl + offsetDb } : point)),
    ...(single ? {
      color: ROOM_RESPONSE_COLOR,
      strokeWidth: 2.5,
      label: item.label === "Room Response Preview" ? "Room Response" : item.label,
    } : {}),
  }));
  return { series, yDomain: resolveRoomResponseYDomain(series), offsetDb };
}