import { useState, useCallback, useRef, useEffect } from "react";

/**
 * useProjectorThrowToggle
 *
 * Display-only Plan View state: whether the projector throw-distance line and
 * label are visible. Off by default, and off again each time the System
 * Designer mounts. A click on the projector (a press and release with no
 * meaningful movement) toggles it; a drag does not. The existing mouse-down
 * handler is still called unchanged, so dragging and selection are untouched.
 */
const CLICK_MOVE_TOLERANCE_PX = 4;

export function useProjectorThrowToggle(handleMouseDown) {
  const [throwVisible, setThrowVisible] = useState(false);
  const cleanupRef = useRef(null);

  useEffect(() => () => { cleanupRef.current?.(); }, []);

  const handleMouseDownWithToggle = useCallback((e, id, type, ...rest) => {
    if (type === "projector" && e) {
      cleanupRef.current?.();
      const startX = e.clientX;
      const startY = e.clientY;
      const onUp = (up) => {
        cleanupRef.current?.();
        const moved = Math.hypot((up.clientX ?? startX) - startX, (up.clientY ?? startY) - startY);
        if (moved <= CLICK_MOVE_TOLERANCE_PX) setThrowVisible((v) => !v);
      };
      window.addEventListener("mouseup", onUp);
      cleanupRef.current = () => {
        window.removeEventListener("mouseup", onUp);
        cleanupRef.current = null;
      };
    }
    return handleMouseDown(e, id, type, ...rest);
  }, [handleMouseDown]);

  return { throwVisible, handleMouseDownWithToggle };
}