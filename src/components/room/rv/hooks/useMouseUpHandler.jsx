"use client";

import { useCallback } from "react";
import { sideWallX } from "@/components/room/rv/utils/rvGeometry";
import { recordTemporaryP18P19DragEnd } from "@/components/hooks/useRP22AnalysisEngine";
import { clearSubDragLive } from "@/components/state/subDragLiveStore";
import { clearSeatDragLive } from "@/components/state/seatDragLiveStore";
import { clearRspDragLive } from "@/components/state/rspDragLiveStore";

let temporaryRSPDragEndCount = 0;

export function useMouseUpHandler({
  dragType: renderedDragType,
  draggedItemId: renderedDraggedItemId,
  byId,
  getCanonicalRole,
  overheadZones,
  onSetSpeakers,
  setDragState,
  setDragWarning,
  setTooltip,
  rsDragLockRef,
  isDraggingRearRef,
  isDraggingFW,
  isDraggingSubRef,
  isAnyDraggingRef,
  isDraggingSpeakerRef,
  dragOffsetRoomRef,
  draggedSubWallRef,
  draggedSubTypeRef,
  draftFrontSubsRef,
  draftRearSubsRef,
  idleCommitTimerRef,
  isDraggingRef, // props.isDraggingRef
  widthM,
  getModelDimsM,
  commitDraftSubPositions,
  _lastValidDraftFrontSubsRef,
  _lastValidDraftRearSubsRef,
  // Seat draft commit
  isDraggingSeatRef,
  draftSeatsRef,
  commitDraftSeatPositions,
  // Speaker draft commit
  isDraggingSpeakerDraftRef,
  draftSpeakersRef,
  commitDraftSpeakerPositions,
  // HEALTH-20B: whether the speaker gesture ever became a genuine movement.
  speakerDragIntentRef,
  // RSP marker draft commit
  mlpDragInfo,
  onSetManualRspY_m,
  onSetManualRspX_m,
  onSetRspMode,
  onClearDesignatedRspSeatId,
  // Sub snap guide cleanup
  setSubSnapState,
}) {
  const handleMouseUp = useCallback((e, gesture, options) => {
    const dragType = gesture?.type ?? renderedDragType;
    const draggedItemId = gesture?.id ?? renderedDraggedItemId;
    // A cancelled gesture — pointer cancellation, lost capture, window blur, an
    // interrupted interaction or an unmount — commits nothing. The draft is
    // discarded and the saved design keeps the geometry it already had.
    const commit = options?.commit !== false;
    // RSP marker drag: commit the final draft Y once on release.
    // RSP drag is Y-AXIS ONLY — X is never persisted; it always derives from
    // the room centreline via useEffectiveRsp. On first committed drag from
    // AUTO, switch to manual_position so the persisted Y becomes canonical.
    if (dragType === "mlpMarker" && commit) {
      const finalY = mlpDragInfo?.y;
      const hasY = Number.isFinite(finalY);
      if (hasY && typeof onSetManualRspY_m === "function") {
        onSetManualRspY_m(finalY);
      }
      // Clear any stale off-centre manual X so old project data is ignored.
      if (hasY && typeof onSetManualRspX_m === "function") {
        onSetManualRspX_m(null);
      }
      // Switch to manual_position on first committed drag so the persisted
      // Y becomes the canonical RSP authority (X stays centreline).
      if (hasY && typeof onSetRspMode === "function") {
        onSetRspMode("manual_position");
      }
      // Moving the RSP green dot independently breaks any seat binding —
      // the RSP is now a free-floating point, not bound to a designated seat.
      if (hasY && typeof onClearDesignatedRspSeatId === "function") {
        onClearDesignatedRspSeatId();
      }
      recordTemporaryP18P19DragEnd({
        dragEndCount: ++temporaryRSPDragEndCount,
        committedRspCoordinate: hasY ? { x: null, y: finalY, z: 1.2 } : null,
        exactStateSetter: "onSetManualRspY_m (Y-only commit on release)",
      });
    }
    // The advisory preview is cleared on every termination. On a commit the
    // canonical RSP value above has already been set, so the preview reverts to
    // the committed coordinate without a jump; on a cancel it reverts to the
    // last committed coordinate, which is the one that still stands.
    if (dragType === "mlpMarker") clearRspDragLive();

    // Signal to RoomDesigner that dragging ended
    if (isDraggingRef) {
      isDraggingRef.current = false;
    }

    // Commit draft sub positions if sub was being dragged (BEFORE clearing drag state)
     if (isDraggingSubRef.current) {
       // Cancel idle timer
       if (idleCommitTimerRef.current) {
         clearTimeout(idleCommitTimerRef.current);
         idleCommitTimerRef.current = null;
       }

       // Commit final positions immediately on release. A cancelled gesture
       // discards the draft: the subwoofer keeps its saved position.
        if (commit) commitDraftSubPositions();

        // Clear the advisory room-response preview live store
        clearSubDragLive();

        // Clear drag-time snap guide (coordinate + symmetry)
        if (typeof setSubSnapState === "function") {
          setSubSnapState(null);
        }

       // Snapshot final draft positions into held refs before clearing drafts.
       // Only a committed move is a valid draft for the next interaction.
       if (commit && draftFrontSubsRef.current) {
         _lastValidDraftFrontSubsRef.current = draftFrontSubsRef.current.map(s => ({
           ...s,
           position: { ...s.position }
         }));
       }

       if (commit && draftRearSubsRef.current) {
         _lastValidDraftRearSubsRef.current = draftRearSubsRef.current.map(s => ({
           ...s,
           position: { ...s.position }
         }));
       }

       // Signal BassResponse that dragging ended
       if (typeof window !== 'undefined' && typeof window.__B44_setIsDraggingSub === 'function') {
         window.__B44_setIsDraggingSub(false);
       }

       isDraggingSubRef.current = false;
       draftFrontSubsRef.current = null;
       draftRearSubsRef.current = null;
       }

       // Commit draft seat positions if seats were being dragged
        if (isDraggingSeatRef?.current) {
        if (commit && typeof commitDraftSeatPositions === 'function') {
          commitDraftSeatPositions();
        }
        clearSeatDragLive();
        if (draftSeatsRef) draftSeatsRef.current = null;
        isDraggingSeatRef.current = false;
        }

     // Stable SVG pointer capture is released by the shared end path.

     // Commit draft speaker positions if speakers were being dragged.
     // Apply final release constraints (overhead zones, front-wide side walls) and
     // positionSource: "user" to the draft, then commit once — no second onSetSpeakers call.
     // A speaker commits only a gesture that genuinely moved. Cancellation, a
     // stationary press, incidental jitter and a draft that resolves back to the
     // saved geometry leave the design exactly as it is: no position written, no
     // positionSource change, and therefore no save, no engineering invalidation
     // and no document invalidation.
     const speakerIntent = speakerDragIntentRef?.current ?? null;
     const speakerMoved = speakerDragIntentRef ? speakerIntent?.active === true : true;
     if (commit && speakerMoved && isDraggingSpeakerDraftRef?.current) {
       if (dragType === 'speaker' && draggedItemId && Array.isArray(draftSpeakersRef?.current)) {
         const draftSpk = draftSpeakersRef.current.find(s => s.id === draggedItemId);
         if (draftSpk) {
           const canonicalRole = getCanonicalRole(draftSpk.role);
           const isOverhead = typeof canonicalRole === "string" && canonicalRole.startsWith("T");
           const isFrontWide = canonicalRole === 'LW' || canonicalRole === 'RW';

           let finalPosition = draftSpk.position;

           if (isOverhead && overheadZones?.status === 'ok') {
             let zone = null;
             if (['TFL', 'TFR', 'TFC'].includes(canonicalRole)) zone = overheadZones.front;
             else if (['TML', 'TMR'].includes(canonicalRole)) zone = overheadZones.mid;
             else if (['TRL', 'TRR', 'TRC'].includes(canonicalRole)) zone = overheadZones.rear;

             if (zone && Number.isFinite(finalPosition?.x) && Number.isFinite(finalPosition?.y)) {
               const clampedX = Math.min(Math.max(finalPosition.x, zone.xMin), zone.xMax);
               const clampedY = Math.min(Math.max(finalPosition.y, zone.yMin), zone.yMax);
               finalPosition = { ...finalPosition, x: clampedX, y: clampedY };
             }
           } else if (isFrontWide) {
             const W = widthM || 0;
             const dims = getModelDimsM(draftSpk.model);
             const targetX = sideWallX(W, dims, canonicalRole === 'LW' ? 'L' : 'R');
             if (Number.isFinite(targetX)) {
               finalPosition = { ...finalPosition, x: targetX };
             }
           }

           // Write final position + positionSource into the draft, then commit once
           draftSpeakersRef.current = draftSpeakersRef.current.map(s =>
             s.id === draggedItemId
               ? { ...s, position: finalPosition, positionSource: 'user' }
               : s
           );
         }
       }

       if (typeof commitDraftSpeakerPositions === 'function') {
         commitDraftSpeakerPositions();
       }
     }

     // Clear speaker draft ref after commit
     if (isDraggingSpeakerDraftRef) isDraggingSpeakerDraftRef.current = false;
     if (draftSpeakersRef) draftSpeakersRef.current = null;

      isAnyDraggingRef.current = false;

    setDragState({
      dragging: false,
      draggedItemId: null,
      dragType: null,
    });
    setDragWarning({ show: false });
    setTooltip({ show: false });
    rsDragLockRef.current = null;
    isDraggingRearRef.current = 0;
    isDraggingFW.current = false;
    isDraggingSpeakerRef.current = false;
    dragOffsetRoomRef.current = { x: 0, y: 0 };
    draggedSubWallRef.current = null;
    draggedSubTypeRef.current = null;

  }, [renderedDragType, renderedDraggedItemId, byId, getCanonicalRole, overheadZones, onSetSpeakers, setDragState, setDragWarning, setTooltip, rsDragLockRef, isDraggingRearRef, isDraggingFW, isDraggingRef, widthM, getModelDimsM, commitDraftSubPositions, isDraggingSeatRef, draftSeatsRef, commitDraftSeatPositions, isDraggingSpeakerDraftRef, draftSpeakersRef, commitDraftSpeakerPositions, speakerDragIntentRef,     mlpDragInfo, onSetManualRspY_m, onSetManualRspX_m, onSetRspMode, onClearDesignatedRspSeatId, setSubSnapState]);

  return { handleMouseUp };
}