import { useEffect } from "react";
import { isSharedReadOnly } from "@/components/state/sharedEditAuthority";
import { useEditingControlState } from "@/components/roomdesigner/useEditingControl";
import { recentreSeatingRows } from "@/components/room/seatingCentreline";

/**
 * Keeps every generated seating row laterally centred on half the internal
 * room width. Runs after hydration, so it covers a room-width change, a saved
 * design reopened with stale coordinates, and a restored previous version.
 * Writes nothing when the seats are already centred.
 */
export function useSeatingCentreline({ appState, resolvedProjectId, projectIdState, loadState }) {
  const ecState = useEditingControlState();
  const roomWidthM = Number(appState?.roomDims?.widthM);
  const seats = appState?.seatingPositions;
  const setSeats = appState?.setSeatingPositions;

  useEffect(() => {
    if (!appState?.isHydrated || !appState?.isProjectHydrationReady) return;
    if (typeof setSeats !== "function") return;
    // Only an actually loaded room width is a valid centreline reference —
    // never the 4.5 m placeholder used before dimensions arrive.
    if (!Number.isFinite(roomWidthM) || roomWidthM <= 0) return;
    const hasProjectId = resolvedProjectId || projectIdState;
    if (hasProjectId && isSharedReadOnly(hasProjectId, ecState)) return;
    if (loadState?.phase !== "loaded" && loadState?.phase !== "scratch") return;
    if (!Array.isArray(seats) || seats.length === 0) return;

    const centred = recentreSeatingRows(seats, roomWidthM);
    if (centred === seats) return;
    setSeats((prev) => recentreSeatingRows(prev, roomWidthM));
  }, [
    appState?.isHydrated,
    appState?.isProjectHydrationReady,
    roomWidthM,
    seats,
    setSeats,
    resolvedProjectId,
    projectIdState,
    loadState?.phase,
    ecState.status,
    ecState.projectId,
  ]);
}