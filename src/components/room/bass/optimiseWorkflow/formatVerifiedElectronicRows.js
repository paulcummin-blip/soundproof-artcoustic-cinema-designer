// Presentation only. The caller supplies already verified receipt changes.
const fields = {
  Gain: s => `${s.gainDb ?? 0} dB`,
  Delay: s => `${s.delayMs ?? 0} ms`,
  Phase: s => `${s.phaseControlDeg ?? s.phaseAdjust ?? 0}°`,
  Polarity: s => s.polarity === -1 || s.polarity === 180 ? "Inverted" : "Normal",
};
const matchRow = label => /^Sub (\d+) · (Gain|Delay|Phase|Polarity)$/.exec(label);
const fallback = rows => rows.map(({label, to}) => `${label}: ${to}`);
const tolerance = 0.01;

function physicalLabel(source, dims) {
  const {x,y} = source.position || {};
  const {widthM:w,lengthM:l} = dims || {};
  if (![x,y,w,l].every(Number.isFinite) || w <= 0 || l <= 0) return null;
  const wall = y < l/2-tolerance ? "Front" : y > l/2+tolerance ? "Rear" : "Centre";
  const side = x < w/2-tolerance ? " left" : x > w/2+tolerance ? " right" : " centre";
  return {wall, side};
}

export function formatVerifiedElectronicRows(rows, receipt) {
  if (!Array.isArray(rows) || !rows.length) return [];
  if (!rows.every(row => matchRow(row.label))) return fallback(rows);
  const sources = (receipt?.after?.instances || []).filter(s => s && s.enabled !== false);
  const dims = receipt?.physicalContext?.roomDims;
  // Index is the receipt's own active order (changedSettings), not an assumed location.
  if (!sources.length || new Set(sources.map(s => s.id)).size !== sources.length ||
      sources.some(s => !s.id || !physicalLabel(s,dims)) ||
      rows.some(row => {const [,n,field] = matchRow(row.label); const s = sources[Number(n)-1]; return !s || fields[field](s) !== row.to;})) return fallback(rows);
  const result = [];
  for (const field of new Set(rows.map(row => matchRow(row.label)[2]))) {
    for (const wall of ["Front","Rear","Centre"]) {
      const group = sources.map((s,i) => ({i, ...physicalLabel(s,dims), value:fields[field](s)})).filter(s => s.wall === wall);
      if (!group.length) continue;
      const suffix = field === "Polarity" ? " polarity" : "";
      if (group.every(s => s.value === group[0].value)) {
        result.push(`${wall} sub${group.length > 1 ? "s" : ""}${suffix}: ${group[0].value}`);
      } else {
        for (const s of group) {
          const distinguish = group.filter(other => other.side === s.side).length > 1 ? ` (Sub ${s.i+1})` : "";
          result.push(`${wall}${s.side} sub${distinguish}${suffix}: ${s.value}`);
        }
      }
    }
  }
  return result;
}
