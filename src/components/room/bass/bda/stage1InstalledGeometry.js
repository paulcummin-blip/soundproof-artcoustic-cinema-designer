import { WALL_BUFFER_M } from "@/components/utils/subwooferInstanceMigration";
import {
  COORDINATE_SPACE,
  isWallReferencePoint,
  resolveCabinetCentre,
  validateCabinetBoundary,
} from '../stage2/installableWallCentreAuthority.js';

export function stage1InstalledCentre(position, instance, roomDims) {
  if (!instance.model) return { x: Number(position.x), y: Number(position.y) };
  const xNorm = Number(position.x) / Number(roomDims?.widthM);
  const yNorm = Number(position.y) / Number(roomDims?.lengthM);
  const wallReference = isWallReferencePoint(xNorm, yNorm);
  const centre = resolveCabinetCentre({
    roomDims, xNorm, yNorm,
    coordinateSpace: wallReference ? COORDINATE_SPACE.WALL_REFERENCE : COORDINATE_SPACE.CABINET_CENTRE,
    modelKey: instance.model,
    orientation: instance.orientation,
  });
  if (!wallReference) return centre;
  // A model-independent corner candidate may lie on the front/rear wall
  // closer to the adjacent wall than the chosen cabinet permits.
  const minX = centre.cabinetWidthM / 2 + WALL_BUFFER_M;
  const minY = centre.cabinetDepthM / 2 + WALL_BUFFER_M;
  return {
    ...centre,
    x: Math.max(minX, Math.min(roomDims.widthM - minX, centre.x)),
    y: Math.max(minY, Math.min(roomDims.lengthM - minY, centre.y)),
  };
}

export function resolveStage1InstalledInstances(instances, roomDims) {
  return instances.map(instance => {
    if (!instance || instance.enabled === false || !instance.model) return instance;
    const centre = stage1InstalledCentre(instance.position, instance, roomDims);
    const boundary = validateCabinetBoundary({
      centre, roomDims, cabinetWidthM: centre.cabinetWidthM, cabinetDepthM: centre.cabinetDepthM,
    });
    if (!boundary.valid) throw new Error('The selected subwoofer cabinet does not fit this layout.');
    return { ...instance, position: { ...instance.position, x: centre.x, y: centre.y } };
  });
}
