/**
 * useGenerationClock
 * ------------------
 * REPORT-05A. The elapsed clock of one real generation attempt, and how long its
 * current stage has been active. It reads the system clock only: no network, no
 * polling of any service, no simulated progress.
 *
 *   running  true while the attempt is in progress (working, confirming or awaiting
 *            one action). It stops, and the elapsed time freezes, when the attempt
 *            ends in a failure or in the verified completion. A new attempt after a
 *            failure starts the clock again from zero.
 *   stageKey identifies the current stage; the stage clock restarts when it changes.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export default function useGenerationClock({ running, stageKey }) {
  const startRef = useRef(Date.now());
  const endRef = useRef(null);
  const stageRef = useRef({ key: stageKey, at: startRef.current });
  const wasRunning = useRef(running);
  const runningRef = useRef(running);
  runningRef.current = running;
  const [now, setNow] = useState(() => Date.now());

  if (stageRef.current.key !== stageKey) stageRef.current = { key: stageKey, at: Date.now() };

  useEffect(() => {
    if (running) {
      if (!wasRunning.current) {
        // A new attempt after a failure: its own clock.
        startRef.current = Date.now();
        endRef.current = null;
        stageRef.current = { key: stageKey, at: startRef.current };
      }
      wasRunning.current = true;
      setNow(Date.now());
      const timer = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(timer);
    }
    if (wasRunning.current) {
      endRef.current = Date.now();
      setNow(endRef.current);
    }
    wasRunning.current = false;
    return undefined;
    // stageKey is read only to label a restarted attempt's first stage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const end = running ? now : (endRef.current ?? now);
  const elapsedSeconds = Math.max(0, Math.floor((end - startRef.current) / 1000));
  const stageSeconds = Math.max(0, Math.floor((end - stageRef.current.at) / 1000));

  /** The exact elapsed whole seconds at this moment (or frozen at the end of the attempt). */
  const getElapsedSeconds = useCallback(() => {
    const stop = runningRef.current ? Date.now() : (endRef.current ?? Date.now());
    return Math.max(0, Math.floor((stop - startRef.current) / 1000));
  }, []);

  return { elapsedSeconds, stageSeconds, getElapsedSeconds };
}