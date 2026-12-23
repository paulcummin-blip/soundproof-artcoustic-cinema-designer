// placementFeasibility.js
// ADI-POS-01B. Does an installed cabinet physically occupy the same space as a
// known room element, or another cabinet? Used only to choose an initial
// position. It draws nothing, warns about nothing and never claims clearance.
//
// Geometry comes from the existing authorities: elementPlanRectM, skylightRectM,
// resolveProjectorPosition, speakerIntersectsWall and the product registry. A
// plan overlap is a conflict only where the vertical extents also overlap.

import { getSpeakerModelMeta } from "@/components/models/speakers/registry";
import { getCanonicalRole } from "@/components/utils/surroundRoleMap";
import { getPlanAimDeg } from "@/components/room/rv/utils/rvAiming";
import { xHalfExtentM, yHalfExtentM } from "@/components/room/rv/utils/rvGeometry";
import { elementPlanRectM } from "@/components/room/rv/utils/measureSnapping";
import { ceilingSpeakerFootprintM, isOverheadRole, rectsIntersect } from "@/components/room/rv/utils/skylightGeometry";
import { resolveProjectorPosition } from "@/components/room/rv/utils/resolveProjectorPosition";
import { isCustomWall, speakerIntersectsWall } from "@/components/room/customWall/customWallGeometry";

const num = (v) => (v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const installed = (s) => !!s?.model && !/^(off|none)$/i.test(String(s.model).trim());

/** The space one installed cabinet occupies: a plan rectangle and its height range. */
export function speakerVolume(speaker, { dims, rsp, aimState }) {
  const x = num(speaker?.position?.x);
  const y = num(speaker?.position?.y);
  if (x === null || y === null) return null;
  const meta = getSpeakerModelMeta(speaker.model) || {};
  const z = num(speaker.position.z);

  if (isOverheadRole(speaker.role)) {
    // Architectural models carry their plan length in depthM, cabinet models in
    // heightM. The longer one is the ceiling face, the shorter the depth.
    const face = ceilingSpeakerFootprintM(speaker, () => meta);
    const long = Math.max(num(meta.heightM) ?? 0, num(meta.depthM) ?? 0);
    const depth = Math.min(num(meta.heightM) ?? 0.1, num(meta.depthM) ?? 0.1);
    const h = meta.round || meta.diameterM ? face.h : Math.max(face.h, long);
    return {
      rect: { x: x - face.w / 2, y: y - h / 2, w: face.w, h },
      z0: Math.min(z ?? dims.heightM, dims.heightM - depth),
      z1: dims.heightM,
    };
  }

  const widthM = num(meta.widthM) ?? 0.27;
  const depthM = num(meta.depthM) ?? 0.082;
  const heightM = num(meta.heightM) ?? 0.2;
  const yaw = getPlanAimDeg(
    { x, y, role: speaker.role }, rsp || null, dims.widthM, dims.lengthM, false,
    !!aimState?.aimFrontWidesAtMLP, !!aimState?.aimSideSurroundsAtMLP, !!aimState?.aimRearSurroundsAtMLP, null,
  );
  const hx = xHalfExtentM(depthM, widthM, yaw);
  const hy = yHalfExtentM(depthM, widthM, yaw);
  const centre = z ?? 1.2;
  return { rect: { x: x - hx, y: y - hy, w: hx * 2, h: hy * 2 }, z0: centre - heightM / 2, z1: centre + heightM / 2 };
}

const overlaps = (a, b) => rectsIntersect(a.rect, b.rect) && a.z0 < b.z1 && a.z1 > b.z0;

/** Known obstructions as plan rectangles with height ranges. Custom walls keep their own rule. */
export function resolveObstructions(roomElements, dims) {
  const list = Array.isArray(roomElements) ? roomElements : [];
  const volumes = [];
  for (const el of list) {
    if (!el || isCustomWall(el) || el.type === "projector") continue;
    const rect = elementPlanRectM(el, dims);
    if (!rect) continue;
    if (el.type === "skylight") {
      volumes.push({ type: "skylight", rect, z0: dims.heightM - 0.01, z1: Infinity });
      continue;
    }
    // With no stored height the opening is avoided along its whole width.
    const z0 = num(el.z_position) ?? num(el.z_m) ?? 0;
    const height = num(el.height) ?? num(el.height_m);
    volumes.push({ type: "wall", rect, z0: height === null ? -Infinity : z0, z1: height === null ? Infinity : z0 + height });
  }
  const p = resolveProjectorPosition(list, dims);
  if (p && p.bodyFrontY !== null) {
    volumes.push({
      type: "projector",
      rect: { x: p.bodyLeftX, y: p.bodyFrontY, w: p.bodyWidthM, h: p.bodyDepthM },
      z0: p.bodyBottomZ, z1: p.bodyTopZ,
    });
  }
  return { volumes, walls: list.filter(isCustomWall) };
}

/**
 * Roles among `roles` that sit in a confirmed physical conflict.
 * @returns {Set<string>} canonical roles
 */
export function conflictingRoles(speakers, roles, ctx) {
  const { dims, obstructions } = ctx;
  const out = new Set();
  const solid = speakers.filter(installed).map((s) => ({ s, role: getCanonicalRole(s.role), v: speakerVolume(s, ctx) })).filter((e) => e.v);
  for (const e of solid) {
    if (!roles.has(e.role)) continue;
    const { rect } = e.v;
    const outsideRoom = rect.x < -1e-6 || rect.y < -1e-6 || rect.x + rect.w > dims.widthM + 1e-6 || rect.y + rect.h > dims.lengthM + 1e-6;
    const meta = getSpeakerModelMeta(e.s.model) || {};
    const hit = outsideRoom
      || obstructions.volumes.some((o) => overlaps(o, e.v))
      || obstructions.walls.some((w) => speakerIntersectsWall(w, e.s, meta))
      || solid.some((o) => o !== e && overlaps(o.v, e.v));
    if (hit) out.add(e.role);
  }
  return out;
}