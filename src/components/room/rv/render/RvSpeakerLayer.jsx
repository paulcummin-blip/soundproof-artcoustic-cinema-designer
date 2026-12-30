import React from "react";
import { SpeakerIcon, isRenderableSpeaker, getSpeakerDims } from "@/components/room/rv/RenderPrimitives";
import { getCanonicalRole as defaultGetCanonicalRole } from "@/components/utils/surroundRoleMap";
import { getPlanAimDeg } from "@/components/room/rv/utils/rvAiming";
import { sideWallX, rearWallY } from "@/components/room/rv/utils/rvGeometry";
import { getSpeakerModelMeta } from "@/components/models/speakers/registry";
import { resolveSoundbarCabinetLengthMm } from "@/components/models/speakers/soundbarCabinetVariant";
import {
  isCentreCabinetRole,
  resolveCentreCabinetFootprintM,
} from "@/components/utils/frontStageModeAuthority";
import { useAppState } from "@/components/AppStateProvider";
import { usePlacementWarnings } from "@/components/room/placementZone/usePlacementWarnings";

/**
 * RvSpeakerLayer — renders all bed-layer draggable speaker icons onto the SVG canvas.
 */
export default function RvSpeakerLayer({
  speakers = [],
  toPx,
  scale,
  mlp,
  aimAtMLP,
  aimFrontWidesAtMLP,
  aimSideSurroundsAtMLP,
  aimRearSurroundsAtMLP,
  widthM,
  lengthM,
  lcrAngleInfo,
  keepLcrCentres,
  getCanonicalRole,
  bedLayerSpeakerMouseDownHandler,
  onSpeakerAimToggle,
  handleIconEnter,
  handleIconMove,
  handleIconLeave,
  handleIconClick,
  screen,
}) {
  // Read screen from appState directly — RvPlanCanvas does not pass screen prop to RvSpeakerLayer,
  // so the prop is always undefined. Reading from appState ensures tvPresetKey is always current.
  const appState = useAppState();
  const resolvedScreen = appState?.screen || screen || {};
  const warnedSpeakerIds = usePlacementWarnings();

  if (!toPx || !scale) return null;
  const resolveRole = getCanonicalRole || defaultGetCanonicalRole;
  const tvPresetKey = resolvedScreen?.tvPresetKey || null;
  const fcSpeaker = (speakers || []).find((speaker) => resolveRole(speaker?.role) === 'FC');
  const fcMeta = fcSpeaker?.model ? getSpeakerModelMeta(fcSpeaker.model, tvPresetKey || undefined) : null;
  const hideDiscreteFronts = fcMeta?.frontStageType === 'integrated_lcr';

  return (
    <g data-layer="bed-speakers">
      {(speakers || []).map((speaker) => {
        if (!isRenderableSpeaker(speaker)) return null;

        const role = resolveRole(speaker.role);
        if (hideDiscreteFronts && (role === 'FL' || role === 'FR')) return null;

        // A TV-linked soundbar is measured at its INSTALLED cabinet length, so
        // the plan footprint is the cabinet the Front Elevation draws.
        const speakerMeta = getSpeakerModelMeta(speaker.model, tvPresetKey || undefined, {
          cabinetLengthMm: resolveSoundbarCabinetLengthMm({
            modelKey: speaker.model,
            screen: resolvedScreen,
            explicitMm: speaker.cabinetLengthMm,
          }),
        });
        const { widthM: metaWidthM, depthM: speakerDepthM } = speakerMeta?.notFound
          ? getSpeakerDims(speaker.model, tvPresetKey || null)
          : speakerMeta;

        // A dual-centre cabinet is drawn from its INSTALLED footprint: mounted
        // vertically it is the same cabinet rotated, so its plan width is the
        // cabinet's own height while its depth is unchanged.
        const cabinetFootprint = isCentreCabinetRole(role)
          ? resolveCentreCabinetFootprintM(speaker.model, speaker.orientation, tvPresetKey || null, { cabinetLengthMm: speaker.cabinetLengthMm })
          : null;
        const speakerWidthM = cabinetFootprint ? cabinetFootprint.widthM : metaWidthM;

        // Compute yaw first — wall-mounted position derivation depends on it
        const speakerForAim = { ...speaker, x: speaker.position.x, y: speaker.position.y };
        const yawDeg = getPlanAimDeg(
          speakerForAim,
          mlp,
          widthM,
          lengthM,
          aimAtMLP,
          aimFrontWidesAtMLP,
          aimSideSurroundsAtMLP,
          aimRearSurroundsAtMLP,
          lcrAngleInfo,
        );

        // For front-wall LCR (FL/FC/FR) and the dual-centre cabinets (FCL/FCR):
        // anchor the rear edge to the front wall. The stored position is the wall
        // anchor; shift the render centre into the room by the yaw-projected
        // half-depth so the cabinet stays flush to the front wall regardless of
        // rotation angle. A dual-centre cabinet is a front-wall mounted cabinet,
        // so it takes exactly this rule and no separate wall-locking path.
        const LCR_ROLES = ['FL', 'FC', 'FR'];
        const isSideSurroundRole =
          role === 'SL' || role === 'SR' ||
          /^SL\d+$/.test(role) || /^SR\d+$/.test(role);

        const rearWallTargetY = rearWallY(
          lengthM,
          { widthM: speakerWidthM, depthM: speakerDepthM }
        );
        const sideSurroundIsOnRearWall =
          isSideSurroundRole &&
          Math.abs(speaker.position.y - rearWallTargetY) <= 0.02;

        const isLeftWallMounted =
          !sideSurroundIsOnRearWall && (
            role === 'LW' ||
            role === 'SL' ||
            /^SL\d+$/.test(role)
          );

        const isRightWallMounted =
          !sideSurroundIsOnRearWall && (
            role === 'RW' ||
            role === 'SR' ||
            /^SR\d+$/.test(role)
          );

        const isRearWallMounted =
          role === 'SBL' ||
          role === 'SBR' ||
          sideSurroundIsOnRearWall;

        const FRONT_WALL_GAP_M = 0.01; // matches frontWallY in drag solver

        let renderX = speaker.position.x;
        let renderY = speaker.position.y;

        if (LCR_ROLES.includes(role) || isCentreCabinetRole(role)) {
          const yawRad = (yawDeg || 0) * (Math.PI / 180);
          const halfDepth = speakerDepthM / 2;
          const halfWidth = speakerWidthM / 2;
          const projectedHalfExtentY =
            halfDepth * Math.abs(Math.cos(yawRad)) +
            halfWidth * Math.abs(Math.sin(yawRad));

          if (!keepLcrCentres || !LCR_ROLES.includes(role)) renderY = FRONT_WALL_GAP_M + projectedHalfExtentY;
          renderX = speaker.position.x;
        } else if (isLeftWallMounted || isRightWallMounted) {
          renderX = sideWallX(
            widthM,
            { widthM: speakerWidthM, depthM: speakerDepthM },
            isLeftWallMounted ? 'L' : 'R',
            yawDeg || 0
          );
          renderY = speaker.position.y;
        } else if (isRearWallMounted) {
          renderX = speaker.position.x;
          renderY = rearWallY(
            lengthM,
            { widthM: speakerWidthM, depthM: speakerDepthM },
            yawDeg || 0
          );
        }

        const [canvasX, canvasY] = toPx(renderX, renderY);

        // The grab reference is the icon the designer actually grabbed. For
        // wall-mounted roles the drawn centre is derived from the stored anchor,
        // so it is handed to the drag start: one coordinate reference for the
        // rendering and for the initial pointer-to-speaker offset.
        const onMouseDown = bedLayerSpeakerMouseDownHandler
          ? (e) => bedLayerSpeakerMouseDownHandler(e, speaker.id, { x: renderX, y: renderY })
          : undefined;

        return (
          <g key={speaker.id || speaker.role}>
            <SpeakerIcon
              speaker={speaker}
              canvasX={canvasX}
              canvasY_raw={canvasY}
              yawDeg={yawDeg}
              widthM={speakerWidthM}
              depthM={speakerDepthM}
              scale={scale}
              speakerMouseDownHandler={onMouseDown}
              onSpeakerAimToggle={onSpeakerAimToggle}
              onIconEnter={handleIconEnter}
              onIconMove={handleIconMove}
              onIconLeave={handleIconLeave}
              onIconClick={handleIconClick}
              tvPresetKey={tvPresetKey}
              placementWarning={warnedSpeakerIds.has(speaker.id || resolveRole(speaker.role))}
            />
          </g>
        );
      })}
    </g>
  );
}