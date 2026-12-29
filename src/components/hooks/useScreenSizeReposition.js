import { useCallback, useRef } from "react";
import { applyManualOverrideToScreen } from "@/components/models/screen/resolveEffectiveScreen";
import { resolveRspScreenWidthM } from "@/components/room/rsp/screenGeometryResolver";
import { resolveDefaultRsp } from "@/components/room/seating/defaultSeatingAuthority";

const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;

/**
 * Translate the whole layout so its reference row (front, back or middle of the
 * stack) sits on the RSP. The shift is limited as one block to the room length,
 * so seat and row spacing never change.
 */
export function moveSeatingToRsp(seats, rspY, reference, roomLengthM) {
  const rows = new Map();
  seats.forEach((s) => {
    const row = Number(s.rowNumber) || 1;
    rows.set(row, [...(rows.get(row) || []), Number(s.y)]);
  });
  const centres = [...rows.keys()].sort((a, b) => a - b).map((row) => mean(rows.get(row)));
  const anchor = reference === "front" ? centres[0]
    : reference === "back" ? centres[centres.length - 1]
    : mean(centres);
  const ys = seats.map((s) => Number(s.y));
  const shift = Math.max(-Math.min(...ys), Math.min(roomLengthM - Math.max(...ys), rspY - anchor));
  return {
    seats: seats.map((s) => ({ ...s, y: Number(s.y) + shift })),
    rowCentres: centres.map((y) => y + shift),
  };
}

/**
 * The designer's screen setter. A change of screen width returns the RSP to the
 * 57.5° position and moves the seating with it. Only designer edits pass through
 * here: opening a project writes the screen directly and never moves seats.
 */
export function isFixedScreenSeating(ref, appState, roomLengthM, roomWidthM, seatingConfigEpoch) {
  const f = ref?.current;
  return !!f && f.version === appState?.activeVersionId &&
    f.epoch === seatingConfigEpoch && f.roomLengthM === roomLengthM && f.roomWidthM === roomWidthM &&
    Math.abs(f.widthM - resolveRspScreenWidthM(appState?.screen)) <= .001;
}
export function useScreenSizeReposition({ appState, roomLengthM, roomWidthM, reference, fixedScreenSeatsRef, seatingConfigEpoch }) {
  const screenRepositionRef = useRef(false);

  const setScreenGuarded = useCallback((next, options = {}) => {
    if (appState?.isFrozen?.("screen")) return;
    const current = appState?.screen;
    const merged = typeof next === "function" ? next(current) : next;
    const screen = applyManualOverrideToScreen(current, merged);
    const widthChanged = Math.abs(resolveRspScreenWidthM(screen) - resolveRspScreenWidthM(current)) > .001;
    if (options.preserveSeating && widthChanged) {
      // Applying ADI explicitly establishes the existing seating layout. The
      // existing user-placement marker is durable; no additional screen state.
      if (fixedScreenSeatsRef) fixedScreenSeatsRef.current = { version:appState.activeVersionId,
        epoch:seatingConfigEpoch, roomLengthM, roomWidthM, widthM:resolveRspScreenWidthM(screen) };
      screenRepositionRef.current = true;
      const seats = appState.seatingPositions || [];
      if (seats.some(s => s.positionSource !== "user") && !appState.isFrozen?.("seating"))
        appState.setSeatingPositions?.(seats.map(s => s.positionSource === "user" ? s : {...s,positionSource:"user"}));
      appState.setScreen?.(merged);
      if ((appState.rspMode || "auto_from_screen") === "auto_from_screen") {
        const rsp = resolveDefaultRsp({screen,screenFrontPlaneM:appState.screenFrontPlaneM,roomWidthM});
        if (rsp) appState.setMlpY_m?.(Math.round(rsp.y*1000)/1000);
      }
      return;
    }
    if (widthChanged && fixedScreenSeatsRef) fixedScreenSeatsRef.current = null;
    appState?.setScreen?.(merged);
    if (!widthChanged) return;
    const rsp = resolveDefaultRsp({ screen, screenFrontPlaneM: appState.screenFrontPlaneM, roomWidthM });
    if (!rsp) return;

    screenRepositionRef.current = true;
    appState.setRspMode?.("auto_from_screen");
    appState.setManualRspX_m?.(null);
    appState.setManualRspY_m?.(null);
    appState.setDesignatedRspSeatId?.(null);
    appState.setMlpY_m?.(Math.round(rsp.y * 1000) / 1000);

    const seats = appState.seatingPositions || [];
    if (!seats.length || appState.isFrozen?.("seating")) return;
    const moved = moveSeatingToRsp(seats, rsp.y, reference, roomLengthM);
    appState.setSeatingPositions?.(moved.seats);
    appState.setRowCentersM?.(moved.rowCentres);
    // A stored front-row position moves with the layout.
    if (Number(appState.seatingBlockOffset) > 0) appState.setSeatingBlockOffset?.(moved.rowCentres[0]);
  }, [appState, roomLengthM, roomWidthM, reference, fixedScreenSeatsRef, seatingConfigEpoch]);

  return { setScreenGuarded, screenRepositionRef };
}