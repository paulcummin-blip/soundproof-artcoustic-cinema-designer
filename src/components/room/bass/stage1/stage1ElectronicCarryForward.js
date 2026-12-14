// stage1ElectronicCarryForward.js
// ---------------------------------------------------------------------------
// The electronic settings Stage 1 demonstrated for an arrangement, in the shape the
// product-specific tuning confirmation and the installed subwoofer instances use.
// Pure. Returns null when Stage 1 kept the neutral response (nothing to carry), or
// when the settings do not describe exactly the arrangement's sources.
// ---------------------------------------------------------------------------

/** Per-source tuning for a Stage 2 confirmation job, in source order. */
export function stage1ElectronicTuning(finalists, finalistId, sourceCount) {
  const electronic = (Array.isArray(finalists) ? finalists : []).find((f) => f?.id === finalistId)?.electronic;
  return tuningFromElectronic(electronic, sourceCount);
}

export function tuningFromElectronic(electronic, sourceCount) {
  // Earlier finalists have no seat-level pressure proof. Retain their saved
  // evidence, but never offer unverified electronics to a new evaluation.
  const tuning = electronic?.applied && electronic.localOutput?.passed === true ? electronic.tuning : null;
  if (!Array.isArray(tuning) || tuning.length !== sourceCount) return null;
  const ordered = [...tuning].sort((a, b) => a.sourceIndex - b.sourceIndex);
  if (!ordered.every((t, i) => t.sourceIndex === i && Number.isFinite(t.delayMs) && Number.isFinite(t.gainDb))) return null;
  return ordered.map((t) => ({
    delayMs: t.delayMs,
    gainDb: t.gainDb,
    polarity: t.polarity < 0 ? -1 : 1,
    phaseControlDeg: t.phaseControlDeg || 0,
  }));
}

/**
 * Overlay the settings onto the installed instances of an applied Stage 1 layout.
 * Each Stage 1 source is matched to the nearest enabled instance (a cabinet centre
 * sits a short, fixed offset from its wall reference), one instance per source.
 * Returns the instances unchanged when there is nothing to carry or no unique match.
 */
export function carryElectronicToInstances(instances, electronic, coordinates) {
  const tuning = tuningFromElectronic(electronic, coordinates?.length);
  if (!tuning) return instances;
  const enabled = instances.map((inst, index) => ({ inst, index })).filter(({ inst }) => inst.enabled !== false && inst.position);
  const taken = new Set();
  const assignment = [];
  for (const c of coordinates) {
    let best = null;
    for (const { inst, index } of enabled) {
      if (taken.has(index)) continue;
      const d = Math.hypot(inst.position.x - c.x, inst.position.y - c.y);
      if (!best || d < best.d) best = { index, d };
    }
    if (!best) return instances;
    taken.add(best.index);
    assignment.push(best.index);
  }
  return instances.map((inst, index) => {
    const source = assignment.indexOf(index);
    if (source < 0) return inst;
    const t = tuning[source];
    return { ...inst, gainDb: t.gainDb, delayMs: t.delayMs, polarity: t.polarity, phaseControlDeg: t.phaseControlDeg };
  });
}