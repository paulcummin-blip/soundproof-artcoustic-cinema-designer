// stage1CabinetFootprint.js
// Display-only cabinet footprints for the Stage 1 placement illustrations.
// The SUB3-12 footprint (600 x 255 mm) is the Stage 1 physical reference, and the
// SAME placement geometry decides whether a layout is feasible at all
// (stage1PhysicalFeasibility), so a recommended layout is drawn exactly where its
// cabinets were checked: centred on each simulated source along its wall, flush
// against the wall. The calculated source coordinates are never altered; this
// only returns the rectangle to draw around them, kept inside the room.

import { stage1CabinetPlacement, STAGE1_SYMBOL_MODEL } from "@/components/room/bass/stage1/stage1PhysicalFeasibility";

export { STAGE1_SYMBOL_MODEL };

/**
 * @param {{x:number,y:number}} coord  calculated Stage 1 source coordinate (metres)
 * @param {{widthM:number,lengthM:number}} roomDims
 * @returns {{x:number,y:number,width:number,height:number,wall:string|null,rotationDeg:number,fits:boolean}|null}
 */
export function stage1CabinetFootprint(coord, roomDims) {
  return stage1CabinetPlacement(coord, roomDims);
}