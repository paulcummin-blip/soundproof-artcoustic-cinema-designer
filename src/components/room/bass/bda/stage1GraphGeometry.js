// stage1GraphGeometry.js
// Pure drawing helpers for the Stage 1 response graph: scales and SVG paths.
// Presentation only. Nothing here changes, smooths or extrapolates a response.

export const GRAPH_PADDING = { top: 17, right: 6, bottom: 14, left: 31 };
export const DB_TICK_STEP = 6;

/** Common display bounds, including layers that can be revealed in the enlarged graph. */
export function commonRelativeLevelDomain(previews) {
  let min = -DB_TICK_STEP;
  let max = DB_TICK_STEP;
  for (const p of previews) {
    const curves = [p.rspCurve, p.primaryAverage, p.secondaryAverage,
      p.primaryBand?.min, p.primaryBand?.max, p.secondaryBand?.min, p.secondaryBand?.max,
      ...(p.seats || []).map(s => s.curve)];
    for (const curve of curves) {
      for (const point of curve || []) {
        if (!Number.isFinite(point.spl)) continue;
        min = Math.min(min, point.spl);
        max = Math.max(max, point.spl);
      }
    }
  }
  return {
    yMin: Math.floor(min / DB_TICK_STEP) * DB_TICK_STEP,
    yMax: Math.ceil(max / DB_TICK_STEP) * DB_TICK_STEP,
  };
}

export function relativeLevelTicks(yMin, yMax) {
  const ticks = [];
  for (let db = yMin; db <= yMax; db += DB_TICK_STEP) ticks.push(db);
  return ticks;
}

/** Log-frequency x scale and linear dB y scale over the supplied evidence only. */
export function makeScales(fMin, fMax, width, height) {
  const innerW = width - GRAPH_PADDING.left - GRAPH_PADDING.right;
  const innerH = height - GRAPH_PADDING.top - GRAPH_PADDING.bottom;
  const span = Math.log(fMax / fMin);
  return {
    innerW,
    innerH,
    x: (f) => GRAPH_PADDING.left + (Math.log(f / fMin) / span) * innerW,
    y: (db, yMin, yMax) => GRAPH_PADDING.top + (1 - (db - yMin) / (yMax - yMin)) * innerH,
  };
}

/** Finite points inside the frequency span of the supplied evidence. */
export function usable(curve, fMin, fMax) {
  return (curve || []).filter((p) => Number.isFinite(p.spl) && p.frequency >= fMin && p.frequency <= fMax);
}

export function pointsPath(points, sx, sy, yMin, yMax) {
  return points
    .map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.frequency).toFixed(1)},${sy(p.spl, yMin, yMax).toFixed(1)}`)
    .join(" ");
}

/** Closed min/max envelope path for a seat-to-seat spread band. */
export function bandPath(band, sx, sy, yMin, yMax, fMin, fMax) {
  const lo = usable(band?.min, fMin, fMax);
  const hi = usable(band?.max, fMin, fMax);
  if (lo.length < 2 || hi.length < 2) return "";
  const back = lo.slice().reverse()
    .map((p) => `L${sx(p.frequency).toFixed(1)},${sy(p.spl, yMin, yMax).toFixed(1)}`).join(" ");
  return `${pointsPath(hi, sx, sy, yMin, yMax)} ${back} Z`;
}

/** A spread needs at least two seats; one seat has no seat-to-seat variation. */
export const hasSpread = (seatCount) => !(Number(seatCount) < 2);