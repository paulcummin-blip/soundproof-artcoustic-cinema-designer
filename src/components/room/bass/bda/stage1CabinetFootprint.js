// stage1CabinetFootprint.js
// Display-only cabinet footprints for the Stage 1 placement illustrations.
// Stage 1 is model-independent, so SUB3-12 is used purely as the representative
// symbol, drawn exactly as System Designer Plan View draws it: the registry's
// width and depth, turned 90 degrees against a side wall, with the same
// wall-clearance buffer. The calculated source coordinates are never altered;
// this only returns the rectangle to draw around them, kept inside the room.

import { getCabinetWidthM, getCabinetDepthM, WALL_BUFFER_M } from "@/components/utils/subwooferInstanceMigration";
import { deriveSubWallOrientation, subHalfExtents } from "@/components/room/rv/utils/subWallOrientation";

export const STAGE1_SYMBOL_MODEL = "sub3-12";

const EDGE_EPS = 1e-6;

/**
 * @param {{x:number,y:number}} coord  calculated Stage 1 source coordinate (metres)
 * @param {{widthM:number,lengthM:number}} roomDims
 * @returns {{x:number,y:number,width:number,height:number,wall:string|null,rotationDeg:number}|null}
 */
export function stage1CabinetFootprint(coord, roomDims) {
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
  if (maxX < minX || maxY < minY) return null; // the symbol cannot fit this room

  // A wall reference sits against its wall; every centre is held inside the room.
  let cx = x;
  let cy = y;
  if (onLeft && !onRight) cx = minX;
  if (onRight && !onLeft) cx = maxX;
  if (onFront && !onRear) cy = minY;
  if (onRear && !onFront) cy = maxY;
  cx = Math.max(minX, Math.min(maxX, cx));
  cy = Math.max(minY, Math.min(maxY, cy));

  return { x: cx - halfX, y: cy - halfY, width: halfX * 2, height: halfY * 2, wall, rotationDeg };
}