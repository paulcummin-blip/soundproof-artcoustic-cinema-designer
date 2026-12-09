// Fixed app state for rendering the real RoomDimensions panel: Rydal Mount.
export function useAppState() {
  return {
    roomDims: { widthM: 3.41, lengthM: 7.07, heightM: 2.95 },
    setRoomWidthM() {},
    setRoomLengthM() {},
    setRoomHeightM() {},
    overlays: { ROOM_DIMS: true },
    setOverlays() {},
    roomDimsIntegrity: null,
  };
}