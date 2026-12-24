// placementCandidates.js
// ADI-POS-01B. The small, bounded set of professional positions considered for
// newly installed surround, wide and overhead speakers. Every candidate is a set
// of { role: {x, y} } moves for NEW roles only. Zones come from the same
// authorities the P11 assessment uses, never from room fractions.

import { getCanonicalRole } from "@/components/utils/surroundRoleMap";
import { computeOverheadZones } from "@/components/room/utils/overheadZones";
import { computeRp22SurroundZones } from "@/components/utils/rp22/rp22SurroundZones";
import { computeFrontWideZonesStrict } from "@/components/utils/frontWideZones";
import { getSpeakerModelMeta } from "@/components/models/speakers/registry";
import { resolveFrontWideY } from "./initialSpeakerPlacement";
import { resolveWallHugTarget } from "./wallHugAuthority";
import { speakerVolume } from "./placementFeasibility";

const COMFORT_M = 0.08; // stay clear of a zone edge, so small fitting changes keep the result
const EDGE_CLEAR_M = 0.05; // the same margin the skylight authority uses

const mm = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const uniq = (list) => [...new Set(list.filter(Number.isFinite).map(mm))];
const BAND = { TFL: "front", TFR: "front", TML: "mid", TMR: "mid", TRL: "rear", TRR: "rear", TBL: "rear", TBR: "rear" };
const isLeft = (role) => /L$/.test(role) || role === "LW";

export const applyMoves = (speakers, moves) => speakers.map((s) => {
  const move = moves[getCanonicalRole(s?.role)];
  return move ? { ...s, position: { ...s.position, ...move } } : s;
});

/** Positions either side of an obstruction, for a cabinet of the given half size. */
const besides = (obstructions, axis, half) => obstructions.volumes.flatMap((o) => (axis === "x"
  ? [o.rect.x - half - EDGE_CLEAR_M, o.rect.x + o.rect.w + half + EDGE_CLEAR_M]
  : [o.rect.y - half - EDGE_CLEAR_M, o.rect.y + o.rect.h + half + EDGE_CLEAR_M]));

function halfSizes(speakers, roles, ctx) {
  let x = 0.1;
  let y = 0.1;
  for (const s of speakers) {
    if (!roles.has(getCanonicalRole(s?.role))) continue;
    const v = speakerVolume(s, ctx);
    if (v) { x = Math.max(x, v.rect.w / 2); y = Math.max(y, v.rect.h / 2); }
  }
  return { x, y };
}

function overheadCandidates(speakers, roles, ctx) {
  const { dims, rsp, seats, obstructions } = ctx;
  const zones = computeOverheadZones({
    seatingPositions: seats, heightM: dims.heightM, widthM: dims.widthM, lengthM: dims.lengthM,
    mlpY_m: rsp.y, mlpPoint: rsp, placedSpeakers: speakers, getCanonicalRole,
  });
  const byBand = { front: zones.frontZone, mid: zones.midZone, rear: zones.backZone };
  const mine = [...roles].filter((r) => BAND[r]);
  const bands = [...new Set(mine.map((r) => BAND[r]))];
  const zone = bands.map((b) => byBand[b]).find((z) => z?.active && z.pieces?.length === 2);
  if (!zone || bands.some((b) => !byBand[b]?.active)) return [];

  const [left, right] = zone.pieces;
  const centre = dims.widthM / 2;
  const half = halfSizes(speakers, roles, ctx);
  const current = speakers.find((s) => mine.includes(getCanonicalRole(s.role)));

  // One line of overheads down each side, mirrored about the room where both
  // corridors allow it, otherwise at the same proportion of each corridor.
  const inner = Math.max(centre - left.x2, right.x1 - centre) + COMFORT_M;
  const outer = Math.min(centre - left.x1, right.x2 - centre) - COMFORT_M;
  const pairs = outer >= inner
    // The wider part of the corridor only: overheads keep a real left and right.
    ? uniq([clamp(Math.abs(centre - current.position.x), inner, outer), outer, outer - 0.3 * (outer - inner),
      ...besides(obstructions, "x", half.x).map((x) => Math.abs(centre - x)).filter((d) => d >= inner && d <= outer)])
      .map((d) => ({ L: centre - d, R: centre + d }))
    : [0.5, 0.2, 0.8].map((t) => ({ L: left.x1 + t * (left.x2 - left.x1), R: right.x2 - t * (right.x2 - right.x1) }));

  // Rows stay within a practical distance of the seats: beyond about one and a
  // half listener-to-ceiling heights an overhead no longer reads as overhead.
  const reach = 1.5 * Math.max(0.8, dims.heightM - (rsp.z ?? 1.2));
  const rowsFor = (band) => {
    const z = byBand[band];
    let lo = z.y1 + COMFORT_M;
    let hi = z.y2 - COMFORT_M;
    if (band === "front") lo = Math.max(lo, hi - reach, half.y);
    if (band === "rear") hi = Math.min(hi, lo + reach, dims.lengthM - half.y);
    if (hi < lo) return [mm((z.y1 + z.y2) / 2)];
    const seed = speakers.find((s) => BAND[getCanonicalRole(s.role)] === band)?.position?.y;
    const steps = band === "mid" ? [0.5, 0, 1] : [0, 0.35, 0.7, 1];
    // The seating edge of the zone itself is also considered: a low ceiling can
    // need it to hold the spacing between overhead rows.
    const edge = band === "front" ? [z.y2 - 0.01] : band === "rear" ? [z.y1 + 0.01] : [];
    return uniq([clamp(seed, lo, hi), ...edge, ...steps.map((t) => (band === "front" ? hi - t * (hi - lo) : lo + t * (hi - lo))),
      ...besides(obstructions, "y", half.y).filter((y) => y >= lo && y <= hi)]);
  };
  const rows = { front: [null], mid: [null], rear: [null] };
  bands.forEach((b) => { rows[b] = rowsFor(b); });

  const build = (pair, y) => Object.fromEntries(mine.map((r) => [r, { x: isLeft(r) ? pair.L : pair.R, y: y[BAND[r]] }]));
  const out = [];
  // Match the designer's locked drag geometry from the first install.
  // Four speakers mirror about the listening point. Six have an exact middle pair.
  if (bands.includes("front") && bands.includes("rear")) {
    if (bands.includes("mid")) {
      for (const front of rows.front) for (const rear of rows.rear) {
        const mid = (front + rear) / 2;
        if (front < mid && mid >= byBand.mid.y1 && mid <= byBand.mid.y2)
          out.push(build(pairs[0], { front, mid, rear }));
      }
    } else {
      const gaps = uniq([...rows.front.map(y => rsp.y-y), ...rows.rear.map(y => y-rsp.y)]);
      for (const gap of gaps) {
        const front = rsp.y-gap, rear = rsp.y+gap;
        if (gap > 0 && front >= half.y && rear <= dims.lengthM-half.y)
          out.push(build(pairs[0], { front, rear }));
      }
    }
  } else {
    for (const front of rows.front) for (const rear of rows.rear) for (const mid of rows.mid)
      out.push(build(pairs[0], { front, mid, rear }));
  }
  return { first: out, refine: (moves) => pairs.slice(1).map((pair) => build(pair, {
    front: moves.TFL?.y, mid: moves.TML?.y, rear: (moves.TRL || moves.TBL)?.y,
  })) };
}

function surroundCandidates(speakers, roles, ctx) {
  const { dims, rsp, seats, aimState, obstructions } = ctx;
  const W = dims.widthM;
  const L = dims.lengthM;
  const half = halfSizes(speakers, roles, ctx);
  const zones = computeRp22SurroundZones({ seatingPositions: seats, dimensions: dims, mlpPoint: rsp, hasSurroundBack: true });
  if (zones.status !== "ok") return [];
  const b = zones.authorityBounds;
  const at = (role) => speakers.find((s) => getCanonicalRole(s.role) === role);
  const hug = (list, role, position) => {
    const s = list.find((e) => getCanonicalRole(e.role) === role);
    const t = resolveWallHugTarget({ role, model: s.model, roomDims: dims, mlp: rsp, aimState, position, sideSurroundDefaultY: position.y });
    return { x: t.x, y: t.kind === "rear" ? t.y : position.y };
  };

  const sides = roles.has("SL") || roles.has("SR");
  const rears = roles.has("SBL") || roles.has("SBR");
  const wides = roles.has("LW") || roles.has("RW");

  // Sides: from just ahead of the front row to a little behind the last row.
  const sideLo = Math.max(b.forwardExtremeY + COMFORT_M, half.y);
  const sideHi = Math.max(sideLo, Math.min(L - half.y - 0.5, b.listeningBackY + 1.2));
  const sideYs = !sides ? [null] : uniq([at("SL")?.position?.y ?? at("SR")?.position?.y,
    ...[0, 1, 2, 3, 4, 5].map((i) => sideLo + (i / 5) * (sideHi - sideLo)), clamp(rsp.y, sideLo, sideHi),
    ...besides(obstructions, "y", half.y).filter((y) => y >= sideLo && y <= sideHi)]);

  // Rears: mirrored about the room, each inside its own half of the listening area.
  const maxD = W / 2 - half.x - 0.1;
  const minD = Math.max(half.x + 0.05, Math.abs(b.listeningCenterX - W / 2) + COMFORT_M);
  const rearDs = !rears ? [null] : uniq([Math.abs(W / 2 - (at("SBL") ?? at("SBR")).position.x),
    ...[0.15, 0.2, 0.3, 0.35, 0.4].map((f) => f * W),
    ...besides(obstructions, "x", half.x).map((x) => Math.abs(W / 2 - x))].filter((d) => d >= minD && d <= maxD));
  const rearList = rearDs.length ? rearDs : [Math.abs(W / 2 - at("SBL").position.x)];

  const out = [];
  for (const sideY of sideYs) {
    const moves = {};
    if (sides) ["SL", "SR"].filter((r) => roles.has(r)).forEach((r) => { moves[r] = hug(speakers, r, { x: at(r).position.x, y: sideY }); });
    const withSides = applyMoves(speakers, moves);
    const wideYs = [null];
    if (wides) {
      const ref = at("LW") ?? at("RW");
      const median = resolveFrontWideY({ role: "LW", model: ref.model, placedSpeakers: withSides, roomDims: dims, rsp, enableFrontWides: true });
      const strict = computeFrontWideZonesStrict({ mlpPoint: rsp, dimensions: { width: W, length: L }, placedSpeakers: withSides, getModelDimsM: getSpeakerModelMeta });
      const near = strict.status === "ok" ? besides(obstructions, "y", half.y).filter((y) => y >= strict.left.yMin && y <= strict.left.yMax) : [];
      wideYs.splice(0, 1, ...uniq([median ?? ref.position.y, ...near]));
    }
    for (const wideY of wideYs) for (const d of rearList) {
      const next = { ...moves };
      if (wides) ["LW", "RW"].filter((r) => roles.has(r)).forEach((r) => { next[r] = hug(speakers, r, { x: at(r).position.x, y: wideY }); });
      if (rears) ["SBL", "SBR"].filter((r) => roles.has(r)).forEach((r) => {
        next[r] = hug(speakers, r, { x: r === "SBL" ? W / 2 - d : W / 2 + d, y: at(r).position.y });
      });
      out.push(next);
    }
  }
  return { first: out, refine: () => [] };
}

/**
 * Candidate generators for the newly installed roles.
 * @returns {{ first: object[], refine: (moves: object) => object[] }}
 */
export function placementCandidates(speakers, roles, ctx) {
  const none = { first: [], refine: () => [] };
  const source = [...roles].some((r) => BAND[r]) ? overheadCandidates : surroundCandidates;
  const result = source(speakers, roles, ctx);
  return Array.isArray(result) ? none : result;
}

/** Moves for one obstructed speaker on its own, with every other speaker left in place. */
export function independentMoves(candidates, blocked) {
  const seen = new Set();
  const out = [];
  for (const role of blocked) for (const c of candidates) {
    const move = c[role];
    const key = move && `${role}:${mm(move.x)}:${mm(move.y)}`;
    if (!move || seen.has(key)) continue;
    seen.add(key);
    out.push({ [role]: move });
  }
  return out;
}