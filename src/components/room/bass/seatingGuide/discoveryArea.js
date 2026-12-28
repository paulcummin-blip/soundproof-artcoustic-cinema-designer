// SEAT-16 planning benchmark. The map and this comparison stay independent
// of seats, RSP and tuning. Require a continuous, row-width rectangle.
export function listeningArea({width, length, nx, ny, values}, blocked = []) {
  const dx = width / nx, dy = length / ny;
  const rows = new Int32Array(nx);
  let best = {area: 0, width: 0, depth: 0, x: 0, y: 0};
  let clear = 0;
  for (let j = 0; j < ny; j++) {
    const top = j * dy, bottom = top + dy;
    for (let i = 0; i < nx; i++) {
      const left = i * dx, right = left + dx;
      const a = j * (nx + 1) + i, b = a + nx + 1;
      const good = left >= .6 - 1e-8 && right <= width - .6 + 1e-8 &&
        top >= 1.2 - 1e-8 && bottom <= length - .6 + 1e-8 &&
        Math.max(values[a], values[a+1], values[b], values[b+1]) <= 3 &&
        !blocked.some(r => left < r.x+r.width+.15 && right > r.x-.15 &&
          top < r.y+r.height+.15 && bottom > r.y-.15);
      rows[i] = good ? rows[i]+1 : 0;
      if (good) clear++;
      let height = rows[i];
      for (let k = i; k >= 0 && height; k--) {
        height = Math.min(height, rows[k]);
        const w = (i-k+1)*dx, d = height*dy;
        if (w < 2.4-1e-8 || d < .6-1e-8) continue;
        if (w*d > best.area+1e-8 || (Math.abs(w*d-best.area)<1e-8 && w > best.width))
          best = {area:w*d, width:w, depth:d, x:k*dx, y:bottom-d};
      }
    }
  }
  return {...best, clear:clear*dx*dy};
}

export const rankAreas = (a,b) => b.zone.area-a.zone.area ||
  a.sources.length-b.sources.length || b.zone.clear-a.zone.clear;

export function compareAreas(standard, alternative) {
  // Ignore ties, rounding noise and changes smaller than a grid strip.
  const gain = (alternative?.zone.area || 0)-standard.zone.area;
  const better = gain >= Math.max(.5, standard.zone.area*.05);
  return {standard, alternative: better ? alternative : null,
    percent: better && standard.zone.area > 0 ? Math.round(100*gain/standard.zone.area) : null};
}
