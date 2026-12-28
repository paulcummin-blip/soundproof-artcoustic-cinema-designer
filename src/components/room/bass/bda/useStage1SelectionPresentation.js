// Stage 1 comparison visibility belongs to the designer. Applying a layout,
// recalculating, or moving through other sections never closes it.
import { useCallback, useState } from "react";

export default function useStage1SelectionPresentation() {
  const [expanded, setExpanded] = useState(true);
  const toggle = useCallback((next) => {
    setExpanded(current => typeof next === "boolean" ? next : !current);
  }, []);
  return { expanded, instant: false, toggle };
}
