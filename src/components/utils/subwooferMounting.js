// The ONE mounting-height convention for wall-mounted subwoofers. Cabinet bottom
// above finished floor: front wall (behind the screen) 800 mm; rear and side
// walls 100 mm. The designer's own stored heights always take precedence.
import { getCabinetDepthM, WALL_BUFFER_M } from '@/components/utils/subwooferInstanceMigration';

export const FRONT_BOTTOM_HEIGHT_M = 0.8;
export const REAR_BOTTOM_HEIGHT_M = 0.1;

export const defaultBottomHeightM = onFrontWall => onFrontWall ? FRONT_BOTTOM_HEIGHT_M : REAR_BOTTOM_HEIGHT_M;

/** Whether a wall reference or mounted cabinet centre belongs to the front wall. */
export const isFrontWallPosition = (y, model) =>
  Number(y) <= WALL_BUFFER_M + getCabinetDepthM(model) / 2 + 0.001;

const stored = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
  ? Math.max(0, Number(value)) : null;

// Interned, so unchanged heights keep the same identity between renders.
const interned = new Map();

/** Heights of the specified subwoofers: front wall, and rear or side walls. Reads only. */
export function installedBottomHeights(instances, frontCfg, rearCfg) {
  // By the wall a cabinet stands on: a side-wall sub in the front group is not a front-wall height.
  const onWall = (i, group) => i.position?.y == null ? i.legacyGroup === group
    : isFrontWallPosition(i.position.y, i.model) === (group === 'front');
  const of = (group, cfg) => stored(instances?.find(i => i && i.enabled !== false && onWall(i, group)
    && stored(i.bottomHeightM) !== null)?.bottomHeightM) ?? stored(cfg?.bottomHeightM)
    ?? defaultBottomHeightM(group === 'front');
  const heights = {front: of('front', frontCfg), rear: of('rear', rearCfg)};
  const key = `${heights.front}|${heights.rear}`;
  if (!interned.has(key)) interned.set(key, Object.freeze(heights));
  return interned.get(key);
}

/** `heights` is {front, rear}, one explicit height, or nothing (convention). */
export function mountedBottomHeightM(onFrontWall, heights) {
  const value = heights && typeof heights === 'object' ? heights[onFrontWall ? 'front' : 'rear'] : heights;
  return stored(value) ?? defaultBottomHeightM(onFrontWall);
}

/** Stable form for calculation fingerprints. */
export function bottomHeightIdentity(heights) {
  const round = value => Math.round(Number(value) * 1000) / 1000;
  if (heights && typeof heights === 'object') return `${round(heights.front)}|${round(heights.rear)}`;
  return stored(heights) === null ? 'default' : round(heights);
}