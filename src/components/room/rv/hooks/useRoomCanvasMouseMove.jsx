import { useCallback } from "react";
import { clientToRoom, computeDragTargetRoom, readPointerTransformKey } from "@/components/room/rv/utils/rvPointerToRoom";
import { isDragPointer, primaryButtonHeld } from "@/components/room/rv/utils/rvDragGesture";
import { evaluateSpeakerDragFrame } from "@/components/room/rv/utils/speakerDragIntent";

/** One screen → room conversion. All constraint handlers receive room metres. */
export function useRoomCanvasMouseMove({
  activeDragRef,
  setDragState,
  setDragWarning,
  svgRef,
  scale,
  viewOffsetPx,
  dragOffsetRoomRef,
  roomRect,
  handleSpeakerDrag,
  handleSeatDrag,
  handleSubDrag,
  handleProjectorDrag,
  handleRoomElementDrag,
  handleMlpDrag,
  handleCustomWallDrag,
  mlpDragActiveRef,
  // HEALTH-20B: speaker gestures only become physical movement on genuine
  // pointer travel, and a drawing transformation change is absorbed.
  speakerDragIntentRef,
  rebaseSpeakerDragAnchor,
}) {
  const handleMouseMove = useCallback((e) => {
    const gesture = activeDragRef.current;
    const isMlpDragging = mlpDragActiveRef?.current === true;
    if (!gesture && !isMlpDragging) return;
    // A stale release can never produce a movement frame. RSP placement is a
    // separate explicit mode, not an object or seating drag.
    if (gesture && (!isDragPointer(gesture, e) || !primaryButtonHeld(e))) return;
    const dragType = gesture?.type;
    const draggedItemId = gesture?.id;
    setDragWarning({ show: false });

    const pointerRoom = clientToRoom({
      svgElement: svgRef.current, clientX: e.clientX, clientY: e.clientY,
      roomRect, scale, viewOffsetPx,
    });
    if (!pointerRoom) return;

    // A drawing transformation is presentation, never a physical design change.
    // A stationary pointer frame, and any frame in which the drawing moved,
    // produce no displacement: the gesture is re-anchored on the speaker's
    // current position instead, so resuming the drag cannot apply the shift.
    if (dragType === 'speaker') {
      const decision = evaluateSpeakerDragFrame(speakerDragIntentRef?.current ?? null, {
        clientX: e.clientX,
        clientY: e.clientY,
        transformKey: readPointerTransformKey(svgRef.current),
      });
      if (speakerDragIntentRef) speakerDragIntentRef.current = decision.intent;
      if (decision.rebase) rebaseSpeakerDragAnchor?.(draggedItemId, pointerRoom);
      if (!decision.move) {
        setDragWarning({ show: false });
        return;
      }
    }

    const targetRoomPos = computeDragTargetRoom({
      pointerRoom, dragOffsetRoom: dragOffsetRoomRef.current,
    });
    const boundedRoomPos = {
      x: Math.max(0, Math.min(roomRect.width / scale, targetRoomPos.x)),
      y: Math.max(0, Math.min(roomRect.height / scale, targetRoomPos.y)),
    };

    if (dragType === 'mlpMarker' || isMlpDragging) {
      handleMlpDrag?.(draggedItemId || 'mlp-marker-dot', targetRoomPos);
    } else if (dragType === 'speaker') {
      handleSpeakerDrag(draggedItemId, boundedRoomPos);
    } else if (dragType === 'seat') {
      handleSeatDrag(draggedItemId, targetRoomPos);
    } else if (dragType === 'sub') {
      handleSubDrag(draggedItemId, targetRoomPos);
      setDragState(s => (s && s.dragging ? { ...s } : s));
    } else if (dragType === 'projector') {
      handleProjectorDrag?.(draggedItemId, targetRoomPos);
    } else if (dragType === 'roomElement') {
      handleRoomElementDrag?.(draggedItemId, targetRoomPos);
    } else if (dragType === 'customWall' || dragType === 'customWallEndpoint1' || dragType === 'customWallEndpoint2') {
      handleCustomWallDrag?.(draggedItemId, targetRoomPos, dragType);
    }
  }, [
    activeDragRef, setDragWarning, svgRef, scale, viewOffsetPx, dragOffsetRoomRef,
    roomRect, handleSpeakerDrag, handleSeatDrag, handleSubDrag, handleProjectorDrag,
    handleRoomElementDrag, handleCustomWallDrag, handleMlpDrag, setDragState, mlpDragActiveRef,
    speakerDragIntentRef, rebaseSpeakerDragAnchor,
  ]);
  return { handleMouseMove };
}