import { prepareGuide, guideGrid } from '@/components/room/bass/seatingGuide/guideField';

// One worker per acoustic setup. Yield between grid batches so the latest
// exact listeners can take priority without restarting the field.
let evaluate, grid, requestedSeats, checkedSeats, timer;
function advance() {
  timer = null;
  if (requestedSeats) {
    const seatKey = requestedSeats;
    requestedSeats = null;
    self.postMessage({seatKey, depths: evaluate(JSON.parse(seatKey))});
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