// applyInitialPlacement.js
// ADI-POS-01B. The one place initial placement is applied.
//
// It acts only on a speaker that BECOMES installed in this very update: absent
// or Not Selected before, carrying a model after. A speaker that was already
// installed, moved by the designer or placed earlier is never a candidate, so
// reopening, restoring, duplicating, sharing, changing a model, adding other
// channels or rerendering can never reposition anything.
//
// The chosen position is written in the same update that installs the model, so
// no intermediate position reaches the drawing. Pure: no React, no writes.

import { getCanonicalRole } from "@/components/utils/surroundRoleMap";
import { holdsPosition, INITIAL_POSITION_SOURCE } from "./positionProvenance";
import { resolveInitialWallPosition, resolveInitialLcrPosition } from "./initialSpeakerPlacement";
import { resolveObstructions } from "./placementFeasibility";
import { selectInitialPlacement } from "./selectInitialPlacement";

const BED = /^(SL|SR|SBL|SBR|LW|RW)$/;
const OVERHEAD = /^(TFL|TFR|TML|TMR|TRL|TRR|TBL|TBR)$/;
const installed = (s) => !!s?.model && !/^(off|none)$/i.test(String(s.model).trim());
const hasXY = (s) => Number.isFinite(s?.position?.x) && Number.isFinite(s?.position?.y);

/** Roles installed by this update that no one has positioned yet. */
export function newlyInstalledRoles(previous, next) {
  if (previous === next) return [];
  const before = new Set((previous || []).filter(installed).map((s) => getCanonicalRole(s.role)));
  return (next || []).filter((s) => installed(s) && !holdsPosition(s))
    .map((s) => getCanonicalRole(s.role))
    .filter((role) => (BED.test(role) || OVERHEAD.test(role)) && !before.has(role));
}

/**
 * @param {Array}  previous speakers before the update
 * @param {Array}  next     speakers after the update
 * @param {object} ctx      { dims, rsp, seats, aimState, splConfig, getEffectiveSplInputs,
 *                            roomElements, enableFrontWides, screen, screenFrontPlaneM }
 */
export function applyInitialPlacement(previous, next, ctx) {
  const added = newlyInstalledRoles(previous, next);
  const { dims, rsp, seats } = ctx;
  if (!added.length || !rsp || !seats?.length || !(dims.widthM > 0 && dims.lengthM > 0 && dims.heightM > 0)) return next;

  let list = next;
  const context = { ...ctx, obstructions: resolveObstructions(ctx.roomElements, dims) };
  // Bed first, so overheads installed in the same update see the final bed.
  for (const group of [BED, OVERHEAD]) {
    const roles = new Set(added.filter((r) => group.test(r)));
    if (roles.size) list = placeGroup(list, roles, context);
  }
  return list;
}

function placeGroup(list, roles, ctx) {
  // The existing start: exactly where today's placement and wall rules settle.
  const start = [];
  for (const s of list) {
    const role = getCanonicalRole(s.role);
    if (!roles.has(role) || !BED.test(role)) { start.push(s); continue; }
    const placedSpeakers = [...start, ...list.slice(start.length)];
    const position = resolveInitialWallPosition({
      role, model: s.model, roomDims: ctx.dims, rsp: ctx.rsp, aimState: ctx.aimState, lcrAngleInfo: null,
      seatingPositions: ctx.seats, enableFrontWides: ctx.enableFrontWides, placedSpeakers,
      existingPosition: hasXY(s) ? s.position : null,
    });
    start.push(position ? { ...s, position: { ...position, z: Number.isFinite(s.position?.z) ? s.position.z : position.z } } : s);
  }
  if (start.some((s) => roles.has(getCanonicalRole(s.role)) && !hasXY(s))) return list;

  // Left and right have no model yet: judge zones against where they will stand,
  // not against the placeholder. The placeholder itself is not changed.
  const judged = start.map((s) => {
    const role = getCanonicalRole(s.role);
    if ((role !== "FL" && role !== "FR") || installed(s) || holdsPosition(s)) return s;
    const p = resolveInitialLcrPosition({ role, roomDims: ctx.dims, rsp: ctx.rsp, screen: ctx.screen, screenFrontPlaneM: ctx.screenFrontPlaneM });
    return p ? { ...s, position: p } : s;
  });

  const { moves } = selectInitialPlacement(judged, roles, ctx);
  return start.map((s) => {
    const move = moves?.[getCanonicalRole(s.role)];
    return move ? { ...s, position: { ...s.position, ...move }, positionSource: INITIAL_POSITION_SOURCE } : s;
  });
}