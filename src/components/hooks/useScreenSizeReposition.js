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
export function useScreenSizeReposition({ appState, roomLengthM, roomWidthM, reference }) {
  const screenRepositionRef = useRef(false);

  const setScreenGuarded = useCallback((next) => {
    if (appState?.isFrozen?.("screen")) return;
    const current = appState?.screen;
    const merged = typeof next === "function" ? next(current) : next;
    appState?.setScreen?.(merged);

    const screen = applyManualOverrideToScreen(current, merged);
    if (Math.abs(resolveRspScreenWidthM(screen) - resolveRspScreenWidthM(current)) <= 0.001) return;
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
  }, [appState, roomLengthM, roomWidthM, reference]);

  return { setScreenGuarded, screenRepositionRef };
}