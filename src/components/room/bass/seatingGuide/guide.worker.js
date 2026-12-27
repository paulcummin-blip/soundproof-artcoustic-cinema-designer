import { prepareGuide, guideGrid } from '@/components/room/bass/seatingGuide/guideField';

// One worker per acoustic setup. Yield between grid batches so the latest
// exact listeners can take priority without restarting the field.
let evaluate, grid, requestedSeats, checkedSeats, timer;
// Reuse exact, same-height results for stationary seats during a row or seat drag.
// Each worker owns just one field; retain at most the previous set of listeners.
let last = new Map();
function checkSeats(seatKey) {
  const seats = JSON.parse(seatKey);
  const keys = seats.map(p => JSON.stringify(p));
  const missing = seats.filter((_, i) => !last.has(keys[i]));
  const fresh = missing.length ? evaluate(missing) : [];
  let i = 0;
  const depths = keys.map(k => last.get(k) ?? fresh[i++]);
  last = new Map(keys.map((k, j) => [k, depths[j]]));
  return depths;
}
function advance() {
  timer = null;
  if (requestedSeats) {
    const seatKey = requestedSeats;
    requestedSeats = null;
    self.postMessage({seatKey, depths: checkSeats(seatKey)});
    checkedSeats = seatKey;
  } else if (grid) {
    const {value} = grid.next();
    if (value) self.postMessage({field: value});
    if (value?.complete) grid = null;
  }
  if (grid) timer = setTimeout(advance, 0);
}

self.onmessage = ({data}) => {
  if (data.setup) {
    evaluate = prepareGuide(data.setup);
    if (!data.cached) grid = guideGrid(data.setup, evaluate);
  }
  if (data.seatKey) requestedSeats = data.seatKey === checkedSeats ? null : data.seatKey;
  if (timer == null && (requestedSeats || grid)) timer = setTimeout(advance, 0);
};