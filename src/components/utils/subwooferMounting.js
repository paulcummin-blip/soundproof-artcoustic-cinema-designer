// The ONE mounting-height convention for wall-mounted subwoofers. Cabinet bottom
// above finished floor: front wall (behind the screen) 800 mm; rear and side
// walls 100 mm. An existing subwoofer always keeps its own stored height; a
// newly introduced source takes the convention for its wall.
import { getCabinetDepthM, WALL_BUFFER_M } from '@/components/utils/subwooferInstanceMigration';
import { stage1InstalledCentre } from '@/components/room/bass/bda/stage1InstalledGeometry';

export const FRONT_BOTTOM_HEIGHT_M = 0.8;
export const REAR_BOTTOM_HEIGHT_M = 0.1;
const POSITION_TOLERANCE_M = 0.01;

export const defaultBottomHeightM = onFrontWall => onFrontWall ? FRONT_BOTTOM_HEIGHT_M : REAR_BOTTOM_HEIGHT_M;

/** Whether a wall reference or mounted cabinet centre belongs to the front wall. */
export const isFrontWallPosition = (y, model) =>
  Number(y) <= WALL_BUFFER_M + getCabinetDepthM(model) / 2 + 0.001;

const stored = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
  ? Math.max(0, Number(value)) : null;

const near = (a, b) => Math.abs(Number(a?.x) - Number(b?.x)) <= POSITION_TOLERANCE_M
  && Math.abs(Number(a?.y) - Number(b?.y)) <= POSITION_TOLERANCE_M;

/**
 * Whether a cabinet standing at `position` is the one a layout puts at `coord`
 * (a mounted cabinet centre, or a wall reference when the room is given).
 */
export const isAtPosition = (position, coord, cabinet = {}, roomDims = null) => near(position, coord)
  || Boolean(roomDims && near(position, stage1InstalledCentre(coord, cabinet, roomDims)));

// Interned, so unchanged heights keep the same identity between renders.
const interned = new Map();

/**
 * The installed subwoofers whose height differs from their wall's convention.
 * All others, and every new position, take the convention. Reads only.
 */
export function installedBottomHeights(instances) {
  const installed = (instances || []).filter(i => i?.position);
  const enabled = installed.filter(i => i.enabled !== false);
  // A retained (disabled) cabinet counts only where no enabled one stands.
  const retained = installed.filter(i => i.enabled === false && !enabled.some(e => near(e.position, i.position)));
  const placed = [...enabled, ...retained].flatMap(i => {
    const h = stored(i.bottomHeightM);
    if (h === null || h === defaultBottomHeightM(isFrontWallPosition(i.position.y, i.model))) return [];
    return [Object.freeze({x: Number(i.position.x), y: Number(i.position.y), h,
      model: i.model || null, orientation: i.orientation || null})];
  });
  const key = JSON.stringify(placed);
  if (!interned.has(key)) interned.set(key, Object.freeze({placed: Object.freeze(placed)}));
  return interned.get(key);
}

/** `heights` is installedBottomHeights(), one explicit height, or nothing (convention). */
export function mountedBottomHeightM(onFrontWall, heights, coord = null, roomDims = null) {
  const value = heights?.placed
    ? coord && heights.placed.find(p => isAtPosition(p, coord, p, roomDims))?.h
    : heights;
  return stored(value) ?? defaultBottomHeightM(onFrontWall);
}

/** Stable form for calculation fingerprints. */
export function bottomHeightIdentity(heights) {
  const round = value => Math.round(Number(value) * 1000) / 1000;
  if (heights?.placed) {
    const own = heights.placed.map(p => [p.x, p.y, p.h].map(round).join(',')).sort();
    return [round(FRONT_BOTTOM_HEIGHT_M), round(REAR_BOTTOM_HEIGHT_M), ...own].join('|');
  }
  return stored(heights) === null ? 'default' : round(heights);
}