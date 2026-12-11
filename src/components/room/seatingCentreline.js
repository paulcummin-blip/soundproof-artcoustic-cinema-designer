// Pure seating-centreline authority — ZERO React, safe to import anywhere.
//
// The seating arrangement is always laterally centred in the room: every
// generated seating row is centred on X = roomWidth / 2. Only the lateral (X)
// coordinate is touched. Seat spacing within a row, longitudinal (Y) positions,
// ear heights (z), platform heights, priorities and ids are preserved.
//
// A row that contains a seat the designer deliberately repositioned
// (positionSource === 'user') is an intentional layout and is left alone.
// The independent RSP position (manual_rsp_x_m) is not a seat and is never
// read or written here.

const MOVE_EPS_M = 0.0005; // 0.5 mm — below this the row is already centred

export function seatingCentreX(roomWidthM) {
  const w = Number(roomWidthM);
  return Number.isFinite(w) && w > 0 ? w / 2 : null;
}

/**
 * Returns the seats with every generated row laterally centred on the room
 * centreline. Returns the SAME array reference when nothing needs to move, so
 * callers can cheaply detect "no change" and skip state writes / invalidation.
 */
export function recentreSeatingRows(seats, roomWidthM) {
  const centreX = seatingCentreX(roomWidthM);
  if (centreX === null || !Array.isArray(seats) || seats.length === 0) return seats;

  const rows = new Map();
  seats.forEach((seat, index) => {
    const x = Number(seat?.x);
    if (!Number.isFinite(x)) return;
    const key = Number.isFinite(Number(seat?.rowNumber)) ? Number(seat.rowNumber) : 1;
    if (!rows.has(key)) rows.set(key, { min: x, max: x, indices: [], userPlaced: false });
    const row = rows.get(key);
    row.min = Math.min(row.min, x);
    row.max = Math.max(row.max, x);
    row.indices.push(index);
    if (seat?.positionSource === 'user') row.userPlaced = true;
  });

  const shiftByIndex = new Map();
  rows.forEach((row) => {
    if (row.userPlaced) return;
    const dx = centreX - (row.min + row.max) / 2;
    if (Math.abs(dx) <= MOVE_EPS_M) return;
    row.indices.forEach((i) => shiftByIndex.set(i, dx));
  });

  if (shiftByIndex.size === 0) return seats;
  return seats.map((seat, index) => (
    shiftByIndex.has(index) ? { ...seat, x: Number(seat.x) + shiftByIndex.get(index) } : seat
  ));
}