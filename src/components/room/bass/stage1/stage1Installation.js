// The ONE installation authority for the Stage 1 search, shared by the Bass Seating
// Guide and the Room Mode Optimiser: what can be built, and where each source
// acoustically stands. Pure geometry.
import { getCabinetHeightM } from '@/components/utils/subwooferInstanceMigration';
import { mountedBottomHeightM } from '@/components/utils/subwooferMounting';
import { screenRow } from '@/components/room/bass/seatingGuide/standardArrangements';
import { stage1CabinetPlacement, STAGE1_SYMBOL_MODEL } from './stage1PhysicalFeasibility';

// Stage 1's reference envelope only. No product curve or model leaves this boundary.
export const planningHeightM = getCabinetHeightM(STAGE1_SYMBOL_MODEL, 'vertical');

/** @param {object} roomDims — {widthM, lengthM, heightM, screenWidthM?, bottomHeights?} */
export function stage1Installation(roomDims) {
  const {widthM, lengthM, heightM} = roomDims;
  const screenWidthM = roomDims.screenWidthM > 0 ? roomDims.screenWidthM : widthM;
  const footprint = s => stage1CabinetPlacement({x: s.xNorm * widthM, y: s.yNorm * lengthM}, roomDims);
  // An installed subwoofer keeps its own height; a new position takes the convention.
  const bottom = s => mountedBottomHeightM(s.yNorm === 0, roomDims.bottomHeights,
    {x: s.xNorm * widthM, y: s.yNorm * lengthM}, roomDims);

  // Wall mounted on any wall. Front-wall cabinets stay behind the screen.
  const accept = ({sources}) => sources.every(s => {
    if (s.yNorm !== 0 && s.yNorm !== 1 && s.xNorm !== 0 && s.xNorm !== 1) return false;
    if (heightM < bottom(s) + planningHeightM) return false;
    if (s.yNorm !== 0) return true;
    const p = footprint(s);
    return Boolean(p?.fits) && Math.abs(2 * p.x + p.width - widthM) + p.width <= screenWidthM + 1e-9;
  });
  // Acoustic centre: the middle of the mounted cabinet, never the wall plane.
  const centre = s => {
    const p = footprint(s);
    return {x: p.x + p.width / 2, y: p.y + p.height / 2, z: bottom(s) + planningHeightM / 2};
  };
  // Halfway between touching the centreline and the screen edge.
  const pairSeed = Math.min(0.45, 0.5 - screenWidthM / (4 * widthM));
  // Four behind the screen, spread across it: the standard rows can all miss a narrow screen.
  const seeds = quantity => {
    const width = footprint({xNorm: 0.5, yNorm: 0})?.width;
    const outer = (screenWidthM - width) / 2;
    return quantity === 4 && outer * 2 / 3 >= width ? [screenRow(outer / widthM)] : [];
  };
  return {accept, centre, pairSeed, seeds};
}