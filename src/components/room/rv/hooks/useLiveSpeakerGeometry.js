/**
 * useLiveSpeakerGeometry.js
 *
 * The temporary geometry of a loudspeaker that is being dragged, kept apart from
 * the committed design.
 *
 *   useLiveSpeakerPositionMap — the effective position source for every consumer
 *     of speaker geometry. It reads the Plan View drag draft, or — when the
 *     speaker is being moved in the Side Elevation — the position that gesture
 *     publishes. Null when nothing is being dragged.
 *
 *   useLiveGeometryInput — what the seat HUD needs to read the geometric angles
 *     from that temporary position. Null when nothing is being dragged.
 *
 * Neither hook writes state, persists, or starts a calculation.
 */

import { useMemo } from "react";
import { buildLiveSpeakerPositionMap } from "@/components/room/rv/utils/liveSpeakerPositions";
import { useLiveSpeakerPosition } from "@/components/state/speakerSelectionStore";

const finite = (v) => Number.isFinite(Number(v)) && v !== null && v !== "";

export function useLiveSpeakerPositionMap({
  draftSpeakersRef,
  dragType,
  speakerDragTick,
  placedSpeakers,
  getCanonicalRole,
}) {
  const elevationLive = useLiveSpeakerPosition();

  return useMemo(() => {
    const planMap = buildLiveSpeakerPositionMap(draftSpeakersRef.current, dragType === "speaker");
    if (planMap || !elevationLive?.role) return planMap;

    // Side Elevation drag: the gesture publishes the moving speaker's wall
    // position (y) and acoustic centre height (z). Everything else is committed.
    const map = new Map();
    for (const speaker of Array.isArray(placedSpeakers) ? placedSpeakers : []) {
      if (!speaker?.id || !speaker.position) continue;
      const role = String(getCanonicalRole?.(speaker.role) ?? speaker.role ?? "").toUpperCase();
      if (role !== elevationLive.role && String(speaker.role || "").toUpperCase() !== elevationLive.role) continue;
      map.set(speaker.id, {
        id: speaker.id,
        position: {
          ...speaker.position,
          ...(finite(elevationLive.y) ? { y: Number(elevationLive.y) } : {}),
          ...(finite(elevationLive.z) ? { z: Number(elevationLive.z) } : {}),
        },
      });
    }
    return map.size > 0 ? map : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragType, speakerDragTick, elevationLive, placedSpeakers, getCanonicalRole]);
}

export function useLiveGeometryInput({
  liveSpeakerPositions,
  visiblePlanSpeakers,
  getCanonicalRole,
  getSpeakerModelMeta,
  mlp,
  lcrAimAngled,
  widthM,
}) {
  return useMemo(() => {
    if (!liveSpeakerPositions) return null;
    return {
      speakers: visiblePlanSpeakers,
      getCanonicalRole,
      getSpeakerModelMeta,
      mlp,
      lcrAimMode: lcrAimAngled ? "angled" : "flat",
      roomCenterX: (Number(widthM) || 0) / 2,
    };
  }, [liveSpeakerPositions, visiblePlanSpeakers, getCanonicalRole, getSpeakerModelMeta, mlp, lcrAimAngled, widthM]);
}