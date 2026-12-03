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
  return resolveCabinetCentre({
    roomDims, xNorm, yNorm,
    coordinateSpace: isWallReferencePoint(xNorm, yNorm) ? COORDINATE_SPACE.WALL_REFERENCE : COORDINATE_SPACE.CABINET_CENTRE,
    modelKey: instance.model,
    orientation: instance.orientation,
  });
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
