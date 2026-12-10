// useUserQuiet — reactive "the designer has stopped interacting" signal.
// Re-evaluates when the shared interaction store reports activity and again
// when its idle deadline passes, so effects gated on quiet fire exactly once the
// designer is idle. Reads the existing userInteractionStore; adds no listeners
// of its own beyond one timer.
import { useEffect, useState } from "react";
import { isUserInteracting, getIdleResumeDeadline, subscribe } from "./userInteractionStore.js";

export function useUserQuiet() {
  const [quiet, setQuiet] = useState(() => !isUserInteracting());
  useEffect(() => {
    let timer = null;
    const evaluate = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      if (!isUserInteracting()) { setQuiet(true); return; }
      setQuiet(false);
      const wait = Math.max(50, getIdleResumeDeadline() - Date.now() + 25);
      timer = setTimeout(evaluate, wait);
    };
    evaluate();
    const unsubscribe = subscribe(evaluate);
    return () => { unsubscribe(); if (timer) clearTimeout(timer); };
  }, []);
  return quiet;
}