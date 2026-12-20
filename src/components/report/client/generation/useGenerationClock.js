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
 *
 * REPORT-06: the clock holds NO ticking state. It used to keep the current time in
 * a state of the generation page, so every second re-rendered that page — and with
 * it the entire mounted report — while the export was already occupying the main
 * thread. The values are read on demand instead (getElapsedSeconds,
 * getStageSeconds), and the one small component that displays them ticks on its
 * own, outside the report composition. The clock still reads the real system
 * clock: nothing catches up, and nothing is simulated.
 */

import { useCallback, useEffect, useRef } from 'react';

export default function useGenerationClock({ running, stageKey }) {
  const startRef = useRef(Date.now());
  const endRef = useRef(null);
  const stageRef = useRef({ key: stageKey, at: startRef.current });
  const wasRunning = useRef(running);
  const runningRef = useRef(running);
  runningRef.current = running;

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
      return undefined;
    }
    if (wasRunning.current) {
      endRef.current = Date.now();
    }
    wasRunning.current = false;
    return undefined;
    // stageKey is read only to label a restarted attempt's first stage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  /** The exact elapsed whole seconds at this moment (or frozen at the end of the attempt). */
  const getElapsedSeconds = useCallback(() => {
    const stop = runningRef.current ? Date.now() : (endRef.current ?? Date.now());
    return Math.max(0, Math.floor((stop - startRef.current) / 1000));
  }, []);

  /** The whole seconds the current stage has been active (frozen with the attempt). */
  const getStageSeconds = useCallback(() => {
    const stop = runningRef.current ? Date.now() : (endRef.current ?? Date.now());
    return Math.max(0, Math.floor((stop - stageRef.current.at) / 1000));
  }, []);

  return { getElapsedSeconds, getStageSeconds, running };
}