// stage1PhysicalFeasibility.js
// ---------------------------------------------------------------------------
// The ONE physical reference for Stage 1 placement: the SUB3-12 cabinet
// footprint (600 x 255 mm, from the product registry). Discovery, feasibility
// validation and the plan illustration all read the same placement, so what is
// drawn is what was checked.
//
// Stage 1 is product-independent for ACOUSTICS (point sources, no model), but a
// recommendation is only useful if it can be built. A layout is therefore only
// offered when SUB3-12 cabinets can actually stand where the sources are:
//   * every cabinet sits inside the room, with the wall buffer, and centred on
//     the simulated source along its wall (no silent shift away from where it
//     was simulated);
//   * no two cabinets overlap.
// A layout that only a smaller cabinet could accommodate is NOT offered.
//
// Stage 2 still verifies the cabinet of the subwoofer actually selected.
//
// Pure geometry: no acoustic calculation, no ranking, no RP22 grading.
// ---------------------------------------------------------------------------

import { getCabinetWidthM, getCabinetDepthM, WALL_BUFFER_M } from "@/components/utils/subwooferInstanceMigration";
import { deriveSubWallOrientation, subHalfExtents } from "@/components/room/rv/utils/subWallOrientation";

export const STAGE1_SYMBOL_MODEL = "sub3-12";

const EDGE_EPS = 1e-6;
// 1 mm, the same tolerance validateCabinetOverlap applies: touching cabinets
// are not an overlap, floating-point noise is not a collision.
const FIT_TOLERANCE_M = 0.001;

/**
 * Where a SUB3-12 cabinet stands for one Stage 1 source coordinate.
 *
 * A source on a wall is a WALL reference: the cabinet stands against that wall
 * (centre half its depth plus the wall buffer into the room) and is centred on
 * the source along the wall. `fits` is false when the cabinet cannot be centred
 * on the source without leaving the room, in which case the returned rectangle
 * is the nearest in-room position (display only) and the layout is infeasible.
 * A source exactly in a corner is a corner reference: the cabinet stands flush
 * in that corner.
 *
 * @param {{x:number,y:number}} coord  Stage 1 source coordinate (metres)
 * @param {{widthM:number,lengthM:number}} roomDims
 * @returns {{x:number,y:number,width:number,height:number,wall:string|null,rotationDeg:number,fits:boolean}|null}
 *   top-left rectangle; null when the cabinet cannot fit this room at all
 */
export function stage1CabinetPlacement(coord, roomDims) {
  const x = Number(coord?.x);
  const y = Number(coord?.y);
  const W = Number(roomDims?.widthM);
  const L = Number(roomDims?.lengthM);
  if (![x, y, W, L].every(Number.isFinite) || W <= 0 || L <= 0) return null;

  const subWidthM = getCabinetWidthM(STAGE1_SYMBOL_MODEL, "vertical");
  const subDepthM = getCabinetDepthM(STAGE1_SYMBOL_MODEL);

  const onLeft = x <= EDGE_EPS;
  const onRight = x >= W - EDGE_EPS;
  const onFront = y <= EDGE_EPS;
  const onRear = y >= L - EDGE_EPS;
  const isWallReference = onLeft || onRight || onFront || onRear;

  let wall;
  let rotationDeg;
  if (isWallReference) {
    // Front and rear walls take precedence at a corner, as in the Stage 1 families.
    wall = onFront ? "front" : onRear ? "rear" : onLeft ? "left" : "right";
    rotationDeg = onFront || onRear ? 0 : 90;
  } else {
    ({ wall, rotationDeg } = deriveSubWallOrientation({
      x, y, widthM: W, lengthM: L, subWidthM, subDepthM,
    }));
  }

  const { halfX, halfY } = subHalfExtents(subWidthM, subDepthM, rotationDeg);
  const minX = halfX + WALL_BUFFER_M;
  const minY = halfY + WALL_BUFFER_M;
  const maxX = W - minX;
  const maxY = L - minY;
  if (maxX < minX || maxY < minY) return null; // the cabinet cannot fit this room

  // Where the cabinet WANTS to stand: against its wall, centred on the source.
  let cx = x;
  let cy = y;
  if (onLeft && !onRight) cx = minX;
  if (onRight && !onLeft) cx = maxX;
  if (onFront && !onRear) cy = minY;
  if (onRear && !onFront) cy = maxY;

  // Where it can stand: inside the room.
  const inX = Math.max(minX, Math.min(maxX, cx));
  const inY = Math.max(minY, Math.min(maxY, cy));
  const fits = Math.abs(inX - cx) <= FIT_TOLERANCE_M && Math.abs(inY - cy) <= FIT_TOLERANCE_M;

  return { x: inX - halfX, y: inY - halfY, width: halfX * 2, height: halfY * 2, wall, rotationDeg, fits };
}

function overlaps(a, b) {
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return overlapX > FIT_TOLERANCE_M && overlapY > FIT_TOLERANCE_M;
}

/**
 * Can this Stage 1 candidate be built with SUB3-12 cabinets?
 *
 * @param {{sources:Array<{xNorm:number,yNorm:number}>}} candidate
 * @param {{widthM:number,lengthM:number}} roomDims
 * @returns {{feasible:boolean, reason:null|"cabinet-outside-room"|"cabinet-overlap"}}
 */
export function stage1CandidateFeasibility(candidate, roomDims) {
  const W = Number(roomDims?.widthM);
  const L = Number(roomDims?.lengthM);
  const sources = Array.isArray(candidate?.sources) ? candidate.sources : [];
  if (!sources.length || !(W > 0) || !(L > 0)) return { feasible: false, reason: "cabinet-outside-room" };

  const placements = sources.map((s) => stage1CabinetPlacement({ x: s.xNorm * W, y: s.yNorm * L }, roomDims));
  if (placements.some((p) => !p || !p.fits)) return { feasible: false, reason: "cabinet-outside-room" };

  for (let i = 0; i < placements.length; i += 1) {
    for (let j = i + 1; j < placements.length; j += 1) {
      if (overlaps(placements[i], placements[j])) return { feasible: false, reason: "cabinet-overlap" };
    }
  }
  return { feasible: true, reason: null };
}