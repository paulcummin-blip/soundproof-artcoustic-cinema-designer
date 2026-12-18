// electronicRowLocationLabels.js
// ---------------------------------------------------------------------------
// PRESENTATION ONLY. Re-labels the verified electronic change rows of the ADI
// results panel ("Sub 1 · Gain  0 dB → -1 dB") by physical location.
//
//   - identical before/after change on every sub of one wall   → "Front subs"
//   - otherwise each sub by where it actually sits              → "Front Left"
//   - location not reliably established                         → the row is left
//                                                                 exactly as it was
//
// Location is read ONLY from the verified receipt's own saved subwoofer
// positions and room dimensions, joined by stable source id. The "Sub N" number
// is used for one thing only: to find which receipt source a row belongs to, and
// that join is proved by matching the row's own before/after values to the
// source's real values. A number is never read as a location.
//
// Values, arrows and units are carried through untouched (the row's own
// from/to strings). No calculation, no persistence, no change to the receipt.
// ---------------------------------------------------------------------------

const ROW_LABEL = /^Sub (\d+) · (Gain|Delay|Phase|Polarity)$/;
const TOLERANCE_M = 0.01; // same geometry band the subwoofer grouping authority uses

const polarityText = (v) => (v === -1 || v === 180 ? "Inverted" : "Normal");
// The exact text changedSettings() wrote for each field.
const FIELD_VALUE = {
  Gain: (s) => `${s.gainDb ?? 0} dB`,
  Delay: (s) => `${s.delayMs ?? 0} ms`,
  Phase: (s) => `${s.phaseControlDeg ?? s.phaseAdjust ?? 0}°`,
  Polarity: (s) => polarityText(s.polarity),
};

const existingText = ({ label, from, to }) => label + "  " + from + " → " + to;
const isActive = (s) => s && s.enabled !== false;

/** Which wall and side a source sits on, or null where that is not clear. */
function physicalPlace(source, widthM, lengthM) {
  const x = source?.position?.x;
  const y = source?.position?.y;
  if (![x, y].every(Number.isFinite)) return null;
  const wall = y < lengthM / 2 - TOLERANCE_M ? "Front" : y > lengthM / 2 + TOLERANCE_M ? "Rear" : null;
  if (!wall) return null;
  const side = x < widthM / 2 - TOLERANCE_M ? "Left" : x > widthM / 2 + TOLERANCE_M ? "Right" : "centre";
  return { wall, side };
}

/**
 * @param {Array<{label:string,from:string,to:string}>} rows verified change rows
 * @param {object|null} receipt the verified ADI electronic receipt
 * @param {{screenWall?:string|null}} [options]
 * @returns {string[]} one display line per row group, in the rows' own order
 */
export function formatElectronicRowsByLocation(rows, receipt, { screenWall = "front" } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const asIs = () => rows.map(existingText);

  const afterAll = receipt?.after?.instances;
  const beforeAll = receipt?.before?.instances;
  const dims = receipt?.physicalContext?.roomDims;
  const widthM = Number(dims?.widthM);
  const lengthM = Number(dims?.lengthM);
  // The front/rear axis is only known when the screen is on the front wall.
  if (screenWall && screenWall !== "front") return asIs();
  if (!Array.isArray(afterAll) || !Array.isArray(beforeAll) || !(widthM > 0) || !(lengthM > 0)) return asIs();
  if (!rows.every((row) => ROW_LABEL.test(String(row?.label)))) return asIs();

  // The receipt's own active order is the order the "Sub N" row numbers were written in.
  const active = afterAll.filter(isActive);
  const ids = active.map((s) => s.id);
  if (!active.length || ids.some((id) => typeof id !== "string" || !id) || new Set(ids).size !== ids.length) return asIs();

  // Join each row to its receipt source and PROVE the join with the row's own values.
  const parsed = rows.map((row) => {
    const [, number, field] = ROW_LABEL.exec(row.label);
    const source = active[Number(number) - 1];
    const before = source && beforeAll.find((s) => s?.id === source.id);
    const proven = Boolean(before) && FIELD_VALUE[field](before) === row.from && FIELD_VALUE[field](source) === row.to;
    return { row, field, source, proven };
  });
  if (parsed.some((entry) => !entry.proven)) return asIs();

  // Physical place of every active source (null = not reliably established).
  const place = new Map(active.map((s) => [s.id, physicalPlace(s, widthM, lengthM)]));
  const wallMembers = (wall) => active.filter((s) => place.get(s.id)?.wall === wall);

  // An individual location name is used only when it is unique among active subs.
  const nameOf = (s) => {
    const p = place.get(s.id);
    if (!p) return null;
    const name = `${p.wall} ${p.side}`;
    const sameName = active.filter((o) => {
      const q = place.get(o.id);
      return q && q.wall === p.wall && q.side === p.side;
    });
    return sameName.length === 1 ? name : null;
  };

  const lines = [];
  const emitted = new Set();
  parsed.forEach((entry, index) => {
    if (emitted.has(index)) return;
    const { row, field, source } = entry;
    const p = place.get(source.id);
    const fallback = () => lines.push(existingText(row));
    if (!p) return fallback();

    // Collective only when EVERY sub on this wall carries the identical change.
    const members = wallMembers(p.wall);
    if (members.length >= 2) {
      const sameField = members.map((m) => parsed.findIndex((o) => o.field === field && o.source.id === m.id));
      const group = sameField.map((i) => parsed[i]);
      if (sameField.every((i) => i >= 0)
        && group.every((o) => o.row.from === row.from && o.row.to === row.to)) {
        sameField.forEach((i) => emitted.add(i));
        lines.push(existingText({ label: `${p.wall} subs · ${field}`, from: row.from, to: row.to }));
        return;
      }
    }
    const name = nameOf(source);
    if (!name) return fallback();
    lines.push(existingText({ label: `${name} · ${field}`, from: row.from, to: row.to }));
  });
  return lines;
}

export default formatElectronicRowsByLocation;