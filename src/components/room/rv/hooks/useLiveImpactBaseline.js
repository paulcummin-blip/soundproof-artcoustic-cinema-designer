import { useCallback, useEffect, useRef, useState } from "react";

const copyP20 = (results) => (Array.isArray(results) ? results.map((result) => ({ ...result })) : []);

export function useLiveImpactBaseline({ dragging, liveRp22, currentP20Results, enabled = true, scope }) {
  const [baselineRp22, setBaselineRp22] = useState(null);
  const [baselineP20Results, setBaselineP20Results] = useState([]);
  const [showLiveImpactCard, setShowLiveImpactCard] = useState(false);
  const activeScope = useRef(scope);
  const postDragTimerRef = useRef(null);

  const acceptBaseline = useCallback(() => {
    setBaselineRp22(liveRp22);
    setBaselineP20Results(copyP20(currentP20Results));
    setShowLiveImpactCard(false);
    if (postDragTimerRef.current) clearTimeout(postDragTimerRef.current);
    postDragTimerRef.current = null;
  }, [liveRp22, currentP20Results]);

  const dismissCard = useCallback(() => {
    setShowLiveImpactCard(false);
    if (postDragTimerRef.current) clearTimeout(postDragTimerRef.current);
    postDragTimerRef.current = null;
  }, []);

  const rebaseline = useCallback(() => {
    setBaselineRp22(liveRp22);
    setBaselineP20Results(copyP20(currentP20Results));
    setShowLiveImpactCard(true);
  }, [liveRp22, currentP20Results]);

  useEffect(() => {
    const changed = scope !== activeScope.current;
    activeScope.current = scope;
    if (postDragTimerRef.current) clearTimeout(postDragTimerRef.current);
    postDragTimerRef.current = null;
    if (!enabled || changed) {
      setBaselineRp22(null);
      setBaselineP20Results([]);
      setShowLiveImpactCard(false);
      if (!enabled || !dragging) return;
    }
    if (dragging) {
      if (changed || !baselineRp22) {
        setBaselineRp22(liveRp22);
        setBaselineP20Results(copyP20(currentP20Results));
      }
      setShowLiveImpactCard(true);
      return;
    }
    if (!showLiveImpactCard) return;
    postDragTimerRef.current = setTimeout(() => {
      setShowLiveImpactCard(false);
      postDragTimerRef.current = null;
    }, 10000);
  }, [dragging, enabled, scope]); // Baseline is intentionally a drag-start snapshot.

  useEffect(() => () => {
    if (postDragTimerRef.current) clearTimeout(postDragTimerRef.current);
  }, []);

  const visible = enabled && scope === activeScope.current;
  return { baselineRp22: visible ? baselineRp22 : null, baselineP20Results: visible ? baselineP20Results : [], showLiveImpactCard: visible && showLiveImpactCard, acceptBaseline, dismissCard, rebaseline };
}