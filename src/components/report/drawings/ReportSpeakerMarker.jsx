/**
 * ReportSpeakerMarker
 * -------------------
 * A loudspeaker drawn in a report illustration at the model's published
 * dimensions, in the representation that matches the drawing's viewpoint:
 *
 *   view="plan"       actual cabinet footprint (width × depth), rotated to the
 *                     orientation saved with the design — the System Designer's
 *                     own plan artwork (SpeakerIcon).
 *   view="front"      actual cabinet width × height.
 *   view="side"       actual cabinet depth × height (side elevation / section).
 *   view="isometric"  the same three dimensions drawn as an axonometric box.
 *
 * A plan footprint is never used in an elevation or a section: the cabinet is
 * shown by the pair of dimensions that face the viewer, so a deep cabinet and a
 * shallow one do not look alike.
 *
 * It exists so a report drawing never invents a second, generic loudspeaker
 * symbol. The geometry authority is unchanged: dimensions come from the speaker
 * registry for the model actually installed.
 *
 * Analytical markers (role label, RSP, result circles) stay the caller's: this
 * component draws the loudspeaker and nothing else.
 */

import React from 'react';

import { SpeakerIcon, yHalfExtentM_physical } from '@/components/room/rv/RenderPrimitives';
import { getSpeakerModelMeta } from '@/components/models/speakers/registry';
import { resolveSpeakerYaw, resolveLcrYawDeg } from '@/components/utils/speakerAimResolver';
import { getCanonicalRole } from '@/components/utils/surroundRoleMap';

/**
 * The installed cabinet's plan orientation, in degrees — resolved by the SAME
 * authorities the System Designer's plan draws from, never re-derived here.
 *
 *   · LCR (FL / FR) — the design's own LCR aim: the angle from the cabinet to
 *     the reference seat when the LCR aim mode is angled, and 0° when it is
 *     flat. That is exactly `buildLcrAngleInfo` / RoomVisualisation's memo, so
 *     the report's front stage can never disagree with the plan.
 *   · Wides, side and rear surrounds — `resolveSpeakerYaw`, the one aim
 *     authority the plan view and the P17 engine both call. It resolves the
 *     WALL-RELATIVE default for each role (SL −90°, SR +90°, LW −90°, RW +90°,
 *     SBL / SBR 180°, a rear-wall-mounted side surround 180°) and honours the
 *     design's aim-at-MLP toggles.
 *
 * This is why a saved rotation of zero never means "faces the same way on every
 * wall": a side or rear cabinet's orientation comes from its role and its wall,
 * not from a stored angle. `rotation.y` is deliberately NOT read — the aim
 * authority excludes it as an unreliable default object.
 *
 * @param {Object} speaker
 * @param {{ mlpPos?: {x,y}|null, lcrAngleInfo?: {L:number,R:number}|null, appState?: Object }} [context]
 * @returns {number} yaw in degrees
 */
export function savedSpeakerYawDeg(speaker, { mlpPos = null, lcrAngleInfo = null, lcrAimMode = null, appState = {} } = {}) {
  if (!speaker) return 0;
  const canon = String(getCanonicalRole(speaker?.role) || speaker?.role || '').trim().toUpperCase();

  // LCR: the design's own aim. A page may hand over the resolved pair angles,
  // or the design's aim mode with the reference seat — either way the yaw comes
  // from the one LCR authority, never from a default of "straight".
  if (canon === 'FL' || canon === 'L') {
    return lcrAngleInfo ? (Number(lcrAngleInfo?.L) || 0) : resolveLcrYawDeg({ speaker, mlpPos, lcrAimMode });
  }
  if (canon === 'FR' || canon === 'R') {
    return lcrAngleInfo ? (Number(lcrAngleInfo?.R) || 0) : resolveLcrYawDeg({ speaker, mlpPos, lcrAimMode });
  }

  // Everything else: the one aim authority, including its wall-relative defaults.
  return resolveSpeakerYaw({
    speaker,
    mlpPos: mlpPos && Number.isFinite(Number(mlpPos.x)) && Number.isFinite(Number(mlpPos.y))
      ? { x: Number(mlpPos.x), y: Number(mlpPos.y) }
      : null,
    appState,
    getCanonicalRole,
  });
}

const FALLBACK = { widthM: 0.27, heightM: 0.27, depthM: 0.082 };

/**
 * The installed model's published cabinet dimensions, in metres. The registry
 * is the single authority; an unrecognised model reads as the registry's own
 * not-found defaults rather than an invented size.
 */
export function speakerCabinetDimsM(speaker) {
  const raw = speaker?.model ?? speaker?.speakerModel ?? speaker?.modelKey ?? speaker?.model_key;
  const meta = raw ? getSpeakerModelMeta(raw) : null;
  const known = meta && !meta.notFound;
  const pick = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback);
  const diameterMm = Number(meta?.diameterMm);
  return {
    widthM: pick(known ? meta.widthM : null, FALLBACK.widthM),
    heightM: pick(known ? meta.heightM : null, FALLBACK.heightM),
    depthM: pick(known ? meta.depthM : null, FALLBACK.depthM),
    diameterM: diameterMm > 0 ? diameterMm / 1000 : null,
    round: Boolean(known && meta.round),
  };
}

/**
 * The pair of dimensions that face the viewer in each viewpoint. A round
 * in-ceiling loudspeaker has no cabinet width and height of its own: in plan and
 * in front it is its diameter, and in a section it is that diameter across with
 * its mounting depth into the structure. Nothing here is inferred from a role or
 * a mounting type; only the registry's own figures are used.
 */
export function speakerViewSizeM(speaker, view = 'plan') {
  const dims = speakerCabinetDimsM(speaker);
  const diameter = dims.diameterM || dims.widthM;
  if (view === 'front') {
    return dims.round
      ? { widthM: diameter, heightM: diameter }
      : { widthM: dims.widthM, heightM: dims.heightM };
  }
  if (view === 'side') {
    return dims.round
      ? { widthM: diameter, heightM: dims.depthM }
      : { widthM: dims.depthM, heightM: dims.heightM };
  }
  return { widthM: dims.widthM, heightM: dims.depthM };
}

/**
 * How far the drawn cabinet reaches above (and below) its centre, in drawing
 * pixels. A label placed with this never lands on the artwork, whatever the
 * model's size or the orientation it was saved in.
 */
export function speakerMarkerHalfExtentPx(speaker, scale, view = 'plan', context = {}) {
  const pxPerM = Number(scale);
  if (!(pxPerM > 0)) return 0;
  const dims = speakerCabinetDimsM(speaker);
  if (view !== 'plan') return (speakerViewSizeM(speaker, view).heightM * pxPerM) / 2;
  if (dims.round) return ((dims.diameterM || dims.widthM) * pxPerM) / 2;
  return yHalfExtentM_physical(dims.depthM, dims.widthM, savedSpeakerYawDeg(speaker, context)) * pxPerM;
}

const MIN_BOX_PX = 4;
const TONE = '#3E4349';

function CabinetBox({ cx, cy, widthPx, heightPx, tone }) {
  const w = Math.max(MIN_BOX_PX, widthPx);
  const h = Math.max(MIN_BOX_PX, heightPx);
  return (
    <>
      <rect
        x={cx - w / 2}
        y={cy - h / 2}
        width={w}
        height={h}
        rx={Math.min(2, w / 6, h / 6)}
        fill="#FFFFFF"
        fillOpacity={0.85}
        stroke={tone}
        strokeWidth={1}
      />
      {/* Acoustic centre: the point the drawing measures from. */}
      <circle cx={cx} cy={cy} r={1.1} fill={tone} />
    </>
  );
}

function IsometricCabinet({ cx, cy, widthPx, heightPx, depthPx, tone }) {
  const w = Math.max(MIN_BOX_PX, widthPx);
  const h = Math.max(MIN_BOX_PX, heightPx);
  const d = Math.max(2, depthPx);
  const ox = d * 0.55;
  const oy = -d * 0.45;
  const front = { x: cx - w / 2, y: cy - h / 2 };
  const back = { x: front.x + ox, y: front.y + oy };
  return (
    <>
      <rect
        x={front.x}
        y={front.y}
        width={w}
        height={h}
        fill="#FFFFFF"
        fillOpacity={0.9}
        stroke={tone}
        strokeWidth={1}
      />
      <path
        d={`M ${front.x} ${front.y} L ${back.x} ${back.y} L ${back.x + w} ${back.y} L ${front.x + w} ${front.y}`}
        fill="none"
        stroke={tone}
        strokeWidth={1}
        strokeOpacity={0.75}
      />
      <path
        d={`M ${back.x} ${back.y} L ${back.x} ${back.y + h} L ${front.x} ${front.y + h}`}
        fill="none"
        stroke={tone}
        strokeWidth={1}
        strokeOpacity={0.75}
      />
    </>
  );
}

export default function ReportSpeakerMarker({
  speaker,
  x,
  y,
  scale,
  view = 'plan',
  tone = TONE,
  // The design's own orientation context, supplied by the page that draws it:
  // the reference seat and the design's aim toggles. Absent, the aim authority
  // still resolves each role's wall-relative default, so a side or rear cabinet
  // is never drawn facing the front wall.
  mlpPos = null,
  lcrAngleInfo = null,
  // The design's own LCR aim mode, for a page that has the reference seat but
  // has not resolved the pair angles itself.
  lcrAimMode = null,
  aimState = null,
}) {
  if (!speaker || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return null;
  if (!(Number(scale) > 0)) return null;

  const px = Number(x);
  const py = Number(y);
  const pxPerM = Number(scale);
  const dims = speakerCabinetDimsM(speaker);
  const orientation = { mlpPos, lcrAngleInfo, lcrAimMode, appState: aimState || {} };

  let shape = null;
  if (view === 'front' || view === 'side') {
    const facing = speakerViewSizeM(speaker, view);
    shape = (
      <CabinetBox
        cx={px}
        cy={py}
        widthPx={facing.widthM * pxPerM}
        heightPx={facing.heightM * pxPerM}
        tone={tone}
      />
    );
  } else if (view === 'isometric') {
    shape = (
      <IsometricCabinet
        cx={px}
        cy={py}
        widthPx={dims.widthM * pxPerM}
        heightPx={dims.heightM * pxPerM}
        depthPx={dims.depthM * pxPerM}
        tone={tone}
      />
    );
  }

  return (
    <g data-report-speaker={speaker.role || ''} data-report-speaker-view={view} pointerEvents="none">
      {shape || (
        <SpeakerIcon
          speaker={speaker}
          canvasX={px}
          canvasY_raw={py}
          yawDeg={savedSpeakerYawDeg(speaker, orientation)}
          scale={pxPerM}
        />
      )}
    </g>
  );
}