// Physical cabinet projection only. The stored centre remains the acoustic source.
export function subwooferCabinetHalfExtents(widthM, depthM, rotationDeg = 0) {
  const radians = (Number(rotationDeg) || 0) * Math.PI / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  return {
    halfX: (widthM * cos + depthM * sin) / 2,
    halfY: (widthM * sin + depthM * cos) / 2,
  };
}
