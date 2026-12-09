// Benchmark-only candidate generators. NOT used by the production search.
//
// B  "extended placement coverage": additional wall placements on a finer,
//    wider grid and with independently positioned (non-mirrored) sources.
// C  "independent local refinement": per-source local moves around the best
//    arrangements the existing search found, breaking mirror symmetry.
//
// Extended candidates reuse the existing *_BOUNDARY_CUSTOM family ids so the
// existing family-preference rank (the last, lowest-priority ranking tie-break)
// applies to them exactly as it already does to other custom boundary arrangements.

import { FAMILY_IDS } from "@/components/room/bass/stage1/stage1FamilyRegistry";
import { filterAProhibited } from "@/components/room/bass/stage1/stage1GeometryValidator";

const r3 = (v) => Math.round(v * 1000) / 1000;
const src = (x, y) => ({ xNorm: r3(x), yNorm: r3(y) });
function cand(familyId, sources, symmetryState = "symmetric") {
  const id = `${familyId}:${sources.map((s) => `${s.xNorm}_${s.yNorm}`).join("|")}`;
  return { id, familyId, sources, searchTier: 2, symmetryState, seedDisplacement: 0 };
}
const range = (a, b, step) => {
  const out = [];
  for (let v = a; v <= b + 1e-9; v += step) out.push(r3(v));
  return out;
};

const G_PAIR = range(0.05, 0.45, 0.05);          // pair parameter q (mirrored pair at q, 1-q)
const G_WALL = range(0.05, 0.95, 0.05);           // single-source wall position
const G_COARSE = range(0.1, 0.9, 0.1);            // independent-source coarse grid
const G_SIDE = range(0.15, 0.85, 0.05);

function one() {
  const out = [];
  for (const x of G_WALL) { out.push(cand(FAMILY_IDS.ONE_BOUNDARY_CUSTOM, [src(x, 0)])); out.push(cand(FAMILY_IDS.ONE_BOUNDARY_CUSTOM, [src(x, 1)])); }
  for (const y of G_WALL) { out.push(cand(FAMILY_IDS.ONE_BOUNDARY_CUSTOM, [src(0, y)])); out.push(cand(FAMILY_IDS.ONE_BOUNDARY_CUSTOM, [src(1, y)])); }
  return out;
}

function two() {
  const out = [];
  const SYM = FAMILY_IDS.TWO_SYMMETRIC_BOUNDARY_CUSTOM;
  const ASYM = FAMILY_IDS.TWO_ASYMMETRIC_BOUNDARY_CUSTOM;
  for (const q of G_PAIR) {
    out.push(cand(SYM, [src(q, 0), src(1 - q, 0)]));
    out.push(cand(SYM, [src(q, 1), src(1 - q, 1)]));
  }
  for (const y of G_SIDE) out.push(cand(SYM, [src(0, y), src(1, y)]));
  // Independently positioned front singleton + rear singleton.
  for (const xf of G_COARSE) for (const xr of G_COARSE) out.push(cand(ASYM, [src(xf, 0), src(xr, 1)], "asymmetric"));
  // Independently positioned opposite side-wall singletons.
  for (const y1 of range(0.2, 0.8, 0.1)) for (const y2 of range(0.2, 0.8, 0.1)) out.push(cand(ASYM, [src(0, y1), src(1, y2)], "asymmetric"));
  // Two non-mirrored sources on one wall.
  for (const wall of [0, 1]) {
    for (let i = 0; i < G_COARSE.length; i += 1) for (let j = i + 1; j < G_COARSE.length; j += 1) {
      out.push(cand(ASYM, [src(G_COARSE[i], wall), src(G_COARSE[j], wall)], "asymmetric"));
    }
  }
  return out;
}

function four(opts) {
  const out = [];
  const SYM = FAMILY_IDS.FOUR_SYMMETRIC_BOUNDARY_CUSTOM;
  const ASYM = FAMILY_IDS.FOUR_ASYMMETRIC_BOUNDARY_CUSTOM;
  // Independent front pair and rear pair (the existing search ties them to one q).
  for (const qf of G_PAIR) for (const qr of G_PAIR) {
    out.push(cand(qf === qr ? SYM : ASYM, [src(qf, 0), src(1 - qf, 0), src(qr, 1), src(1 - qr, 1)], qf === qr ? "symmetric" : "asymmetric"));
  }
  // Two mirrored side-wall pairs at independent lengths.
  const sy = range(0.15, 0.85, 0.1);
  for (let i = 0; i < sy.length; i += 1) for (let j = i + 1; j < sy.length; j += 1) {
    out.push(cand(SYM, [src(0, sy[i]), src(1, sy[i]), src(0, sy[j]), src(1, sy[j])]));
  }
  // Mirrored pair on one end wall plus a mirrored side-wall pair.
  for (const q of range(0.1, 0.4, 0.05)) for (const y of [0.35, 0.5, 0.65, 0.8]) {
    out.push(cand(ASYM, [src(q, 0), src(1 - q, 0), src(0, y), src(1, y)], "asymmetric"));
    out.push(cand(ASYM, [src(q, 1), src(1 - q, 1), src(0, y), src(1, y)], "asymmetric"));
  }
  // Two mirrored pairs on the same end wall (inner + outer): a topology the existing
  // four-source family set never generates. Tagged so a sensitivity arm can exclude it.
  // (The RP22 B wall-midpoint cross is policy-gated and deliberately NOT generated here.)
  if (opts.sameWallQuads !== false) {
    const qs = range(0.05, 0.45, 0.05);
    for (const wall of [0, 1]) for (let i = 0; i < qs.length; i += 1) for (let j = i + 1; j < qs.length; j += 1) {
      out.push({ ...cand(SYM, [src(qs[i], wall), src(1 - qs[i], wall), src(qs[j], wall), src(1 - qs[j], wall)]), tag: "same-wall-quad" });
    }
  }
  return out;
}

/** Extended placement coverage for one quantity (A-prohibition filter applied, as in production). */
export function extendedCandidates(quantity, opts = {}) {
  const raw = quantity === 1 ? one() : quantity === 2 ? two() : quantity === 4 ? four(opts) : [];
  return filterAProhibited(raw).accepted;
}

// ── Independent local refinement ────────────────────────────────────────
const onFrontRear = (s) => s.yNorm <= 0 || s.yNorm >= 1;
const onSide = (s) => s.xNorm <= 0 || s.xNorm >= 1;
const DELTAS = [-0.05, -0.02, 0.02, 0.05];

/**
 * Per-source local moves: each source is moved on its own wall (front/rear
 * walls move in x, side walls move in y; a corner source may slide either way).
 * Mirror symmetry is NOT preserved. Result stays on the walls.
 */
export function localNeighbours(seed) {
  const out = [];
  seed.sources.forEach((s, i) => {
    const moves = [];
    if (onFrontRear(s)) for (const d of DELTAS) moves.push(src(s.xNorm + d, s.yNorm));
    if (onSide(s)) for (const d of DELTAS) moves.push(src(s.xNorm, s.yNorm + d));
    for (const m of moves) {
      if (m.xNorm < 0 || m.xNorm > 1 || m.yNorm < 0 || m.yNorm > 1) continue;
      const sources = seed.sources.map((o, k) => (k === i ? m : { xNorm: o.xNorm, yNorm: o.yNorm }));
      const familyId = sources.length === 1 ? FAMILY_IDS.ONE_BOUNDARY_CUSTOM
        : sources.length === 2 ? FAMILY_IDS.TWO_ASYMMETRIC_BOUNDARY_CUSTOM
          : FAMILY_IDS.FOUR_ASYMMETRIC_BOUNDARY_CUSTOM;
      out.push(cand(familyId, sources, "asymmetric"));
    }
  });
  return filterAProhibited(out).accepted;
}