// primaryLedAdmission.js
// ---------------------------------------------------------------------------
// Physical admission of a fixed-inventory comparison set.
//
// Pure. For every candidate (an ordered list of wall references) it:
//   1. applies the deployed A-topology prohibition,
//   2. binds each wall source to the ACTUAL active inventory (source id, model,
//      orientation, bottom height),
//   3. resolves each wall reference ONCE into the installable cabinet centre
//      with the product cabinet-centre authority (never a wall-plane point that
//      is later shifted),
//   4. checks the full cabinet volume (x/y/z), cabinet-to-cabinet overlap and
//      the modelled side-wall / projector obstructions,
//   5. de-duplicates physically equivalent layouts, keeping the first
//      generated representative.
//
// It evaluates no acoustics.
// ---------------------------------------------------------------------------

import {
  COORDINATE_SPACE,
  resolveCabinetCentre,
  validateCabinetBoundary,
  validateCabinetOverlap,
} from "@/components/room/bass/stage2/installableWallCentreAuthority";
import { validateAProhibition } from "@/components/room/bass/stage1/stage1GeometryValidator";
import { buildPhysicalArrangementFingerprint } from "@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint";
import {
  deriveCentreZ,
  getCabinetHeightM,
} from "@/components/utils/subwooferInstanceMigration";
import { normaliseModelKey } from "@/components/models/speakers/registry";
import { FIT_TOLERANCE_M } from "./primaryLedConstants";

const groupOfYNorm = (yNorm) => (Number(yNorm) < 0.5 ? "front" : "rear");

/** Every source on a front or rear wall (yNorm exactly 0 or 1). */
export function isFrontRearLayout(sources) {
  return Array.isArray(sources) && sources.length > 0
    && sources.every((s) => Number.isFinite(s?.yNorm) && (s.yNorm <= 0 || s.yNorm >= 1));
}

/**
 * Bind candidate sources to the active inventory.
 * Pass 1 (candidate-source order): reserve the first unassigned instance in the
 * source's own front/rear group. Pass 2 (source order): fill unmatched slots
 * from the remaining inventory in its saved order.
 * @returns {Array|null} one inventory entry per source, or null when the
 *   inventory cannot supply every source.
 */
export function bindInventory(sources, inventory) {
  const pool = Array.isArray(inventory) ? inventory : [];
  if (pool.length < sources.length) return null;
  const taken = new Set();
  const bound = new Array(sources.length).fill(null);
  sources.forEach((source, index) => {
    const wanted = groupOfYNorm(source.yNorm);
    const match = pool.findIndex((item, i) => !taken.has(i) && item.group === wanted);
    if (match >= 0) { taken.add(match); bound[index] = pool[match]; }
  });
  sources.forEach((_, index) => {
    if (bound[index]) return;
    const next = pool.findIndex((_item, i) => !taken.has(i));
    if (next < 0) return;
    taken.add(next);
    bound[index] = pool[next];
  });
  return bound.every(Boolean) ? bound : null;
}

const overlapM = (aMin, aMax, bMin, bMax) => Math.min(aMax, bMax) - Math.max(aMin, bMin);

/**
 * Axis-aligned boxes for the modelled obstructions. Side-wall (and, by the same
 * convention, front/rear-wall) openings use [0,thickness] / [W-thickness,W]
 * across the wall, [pos, pos+length] along it and [z, z+height] vertically; the
 * projector uses its lens x ± bodyWidth/2, lens y through y+bodyDepth and lens
 * z ± bodyHeight. Other element types are left to the existing geometry
 * authorities and add no box here.
 */
export function buildObstructionBoxes(roomDims, obstructions) {
  const W = Number(roomDims?.widthM);
  const L = Number(roomDims?.lengthM);
  const boxes = [];
  for (const item of Array.isArray(obstructions) ? obstructions : []) {
    if (!item || typeof item !== "object") continue;
    if (item.type === "projector") {
      const bodyW = Number(item.body_width_m);
      const bodyD = Number(item.body_depth_m);
      const bodyH = Number(item.body_height_m);
      const x = Number(item.x_lens_m);
      const y = Number(item.y_lens_m);
      const z = Number(item.z_lens_m);
      if (![bodyW, bodyD, bodyH, x, y, z].every(Number.isFinite)) continue;
      boxes.push({ id: item.id, x: [x - bodyW / 2, x + bodyW / 2], y: [y, y + bodyD], z: [z - bodyH, z + bodyH] });
      continue;
    }
    const wall = item.wall;
    const thickness = Number(item.thickness_m);
    const pos = Number(item.pos_m);
    const length = Number(item.length_m);
    const base = Number(item.z_position ?? item.z_m ?? 0);
    const height = Number(item.height ?? item.height_m);
    if (![thickness, pos, length, base, height].every(Number.isFinite)) continue;
    const z = [base, base + height];
    if (wall === "left") boxes.push({ id: item.id, x: [0, thickness], y: [pos, pos + length], z });
    else if (wall === "right") boxes.push({ id: item.id, x: [W - thickness, W], y: [pos, pos + length], z });
    else if (wall === "front") boxes.push({ id: item.id, x: [pos, pos + length], y: [0, thickness], z });
    else if (wall === "rear") boxes.push({ id: item.id, x: [pos, pos + length], y: [L - thickness, L], z });
  }
  return boxes;
}

function cabinetBox(cabinet) {
  return {
    x: [cabinet.x - cabinet.w / 2, cabinet.x + cabinet.w / 2],
    y: [cabinet.y - cabinet.d / 2, cabinet.y + cabinet.d / 2],
    z: [cabinet.z - cabinet.h / 2, cabinet.z + cabinet.h / 2],
  };
}

/**
 * Admit ONE candidate against the actual inventory.
 * @returns {{ admitted:boolean, reason?:string, layout?:object }}
 */
export function admitCandidate(candidate, { inventory, roomDims, obstructions = [] }) {
  const sources = Array.isArray(candidate?.sources) ? candidate.sources : [];
  if (!isFrontRearLayout(sources)) return { admitted: false, reason: "not-front-rear" };
  if (!validateAProhibition(sources).passes) return { admitted: false, reason: "prohibited-topology" };
  const bound = bindInventory(sources, inventory);
  if (!bound) return { admitted: false, reason: "inventory-unavailable" };

  const H = Number(roomDims?.heightM);
  const boxes = buildObstructionBoxes(roomDims, obstructions);
  const cabinets = [];
  let layoutSources;
  try {
    layoutSources = sources.map((source, index) => {
      const item = bound[index];
      const modelKey = normaliseModelKey(item.model);
      const centre = resolveCabinetCentre({
        roomDims, xNorm: source.xNorm, yNorm: source.yNorm,
        coordinateSpace: COORDINATE_SPACE.WALL_REFERENCE, modelKey, orientation: item.orientation,
      });
      const h = getCabinetHeightM(modelKey, item.orientation);
      const z = deriveCentreZ({ bottomHeightM: item.bottomHeightM, model: modelKey, orientation: item.orientation });
      cabinets.push({ x: centre.x, y: centre.y, z, w: centre.cabinetWidthM, d: centre.cabinetDepthM, h });
      return {
        xNorm: source.xNorm,
        yNorm: source.yNorm,
        coordinateSpace: COORDINATE_SPACE.WALL_REFERENCE,
        sourceId: item.id,
        model: item.model,
        modelKey,
        orientation: item.orientation,
        bottomHeightM: item.bottomHeightM,
        group: item.group,
      };
    });
  } catch (error) {
    return { admitted: false, reason: "centre-unresolvable" };
  }

  for (const cabinet of cabinets) {
    const boundary = validateCabinetBoundary({
      centre: { x: cabinet.x, y: cabinet.y }, roomDims, cabinetWidthM: cabinet.w, cabinetDepthM: cabinet.d,
    });
    if (!boundary.valid) return { admitted: false, reason: "cabinet-boundary" };
    if (Number.isFinite(H) && (cabinet.z - cabinet.h / 2 < -FIT_TOLERANCE_M || cabinet.z + cabinet.h / 2 > H + FIT_TOLERANCE_M)) {
      return { admitted: false, reason: "cabinet-height" };
    }
  }
  const overlap = validateCabinetOverlap({
    sources: cabinets.map((c) => ({ x: c.x, y: c.y, z: c.z, cabinetWidthM: c.w, cabinetDepthM: c.d, cabinetHeightM: c.h })),
  });
  if (!overlap.valid) return { admitted: false, reason: "cabinet-overlap" };
  for (const cabinet of cabinets) {
    const box = cabinetBox(cabinet);
    const hit = boxes.some((o) => overlapM(...box.x, ...o.x) > FIT_TOLERANCE_M
      && overlapM(...box.y, ...o.y) > FIT_TOLERANCE_M && overlapM(...box.z, ...o.z) > FIT_TOLERANCE_M);
    if (hit) return { admitted: false, reason: "obstruction" };
  }

  return {
    admitted: true,
    layout: {
      id: candidate.id || null,
      familyId: candidate.familyId || null,
      refined: candidate.refined === true,
      incumbent: candidate.incumbent === true,
      sources: layoutSources,
      cabinets: cabinets.map((c) => ({ x: c.x, y: c.y, z: c.z })),
    },
  };
}

/**
 * Admit an ordered candidate list. Physical duplicates (the same wall-reference
 * arrangement, whatever the family alias) keep the first generated
 * representative; a refined or incumbent flag is never lost to a later
 * duplicate.
 * @returns {{ layouts:Array, rejected:Array<{id:string,reason:string}> }}
 */
export function admitCandidates(candidates, context) {
  const layouts = [];
  const rejected = [];
  const seen = new Map();
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    const key = buildPhysicalArrangementFingerprint(candidate);
    if (seen.has(key)) {
      const first = seen.get(key);
      if (candidate.refined === true) first.refined = true;
      if (candidate.incumbent === true) first.incumbent = true;
      continue;
    }
    const result = admitCandidate(candidate, context);
    if (!result.admitted) { rejected.push({ id: candidate?.id || null, reason: result.reason }); continue; }
    result.layout.key = key;
    seen.set(key, result.layout);
    layouts.push(result.layout);
  }
  return { layouts, rejected };
}