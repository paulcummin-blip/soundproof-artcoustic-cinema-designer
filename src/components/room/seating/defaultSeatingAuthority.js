// Default seating ↔ RSP alignment authority.
//
// A new project's initial seating row is anchored to the SAME auto RSP the
// designer displays: the 57.5° horizontal-viewing-angle position computed by
// computeEffectiveRsp from the actual viewable screen width and screen plane.
// There is no second, independently generated default distance.
//
// This is an INITIALISATION rule only. Nothing here binds seats to the RSP:
// the realignment helper applies exclusively to a pristine, generated layout.

import { computeEffectiveRsp } from "@/components/room/rsp/computeEffectiveRsp";
import {
  resolveRspScreenFrontPlaneM,
  resolveRspScreenWidthM,
} from "@/components/room/rsp/screenGeometryResolver";

const ALIGN_EPS_M = 0.001;

/** The auto-from-screen RSP in plan view, from the one shared calculation. */
export function resolveDefaultRsp({ screen, screenFrontPlaneM, roomWidthM }) {
  const rsp = computeEffectiveRsp({
    rspMode: "auto_from_screen",
    roomWidthM: Number(roomWidthM),
    screenFrontPlaneM: resolveRspScreenFrontPlaneM(screenFrontPlaneM, screen),
    screenWidthM: resolveRspScreenWidthM(screen),
  });
  const x = Number(rsp?.effectiveRspX_m);
  const y = Number(rsp?.effectiveRspY_m);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** True when every seat is a generated (non user-placed) seat. */
export function isGeneratedLayout(seats) {
  return Array.isArray(seats) && seats.length > 0
    && seats.every((s) => s?.positionSource !== "user");
}

/**
 * Move generated seats onto the given row centres (and lateral centreline)
 * without touching spacing, priority, height or identity. Returns the same
 * array when nothing needs to move.
 */
export function alignGeneratedSeats({ seats, rowCentresM, centreX, spacingX }) {
  const byRow = new Map();
  seats.forEach((s) => {
    const row = Number(s.rowNumber) || 1;
    if (!byRow.has(row)) byRow.set(row, []);
    byRow.get(row).push(s);
  });
  byRow.forEach((peers) => peers.sort((a, b) => Number(a.x) - Number(b.x)));
  let moved = false;
  const next = seats.map((s) => {
    const row = Number(s.rowNumber) || 1;
    const y = Number(rowCentresM[row - 1]);
    const peers = byRow.get(row);
    const index = peers.indexOf(s);
    const x = centreX + (index - (peers.length - 1) / 2) * spacingX;
    if (!Number.isFinite(y)) return s;
    if (Math.abs(Number(s.y) - y) <= ALIGN_EPS_M && Math.abs(Number(s.x) - x) <= ALIGN_EPS_M) return s;
    moved = true;
    return { ...s, x, y };
  });
  return moved ? next : seats;
}