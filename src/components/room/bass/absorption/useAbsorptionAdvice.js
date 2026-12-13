// useAbsorptionAdvice.js — automatic absorption advice for the open design.
//
// Runs once the bass assessment for the current design is complete (never while
// it is calculating or a placement preview is showing), after a short settle, in
// a worker. A result is cached for the session by the exact design identity, so
// reopening the panel or an unchanged design never repeats the search; any change
// to the room, seating, subwoofers, tuning or absorption changes the identity and
// the advice refreshes by itself. Nothing is saved and nothing is applied.

import { useEffect, useMemo, useState } from "react";
import { useSharedBassResults } from "@/components/room/bass/bassResultsStore";
import { canonicalizeNormalizedRoomInputs } from "@/components/room/bass/normalizedRoomInputAdapters";

const SETTLE_MS = 1200;
const CACHE_LIMIT = 24;
const cache = new Map();
const remember = (key, message) => {
  cache.set(key, message);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
};

const validSource = (s) => s && [s.x, s.y, s.z].every((v) => Number.isFinite(Number(v)));

/** The design inputs the search reads, or null when the design cannot be assessed. */
export function buildAbsorptionPayload(authoritative) {
  const physicsOptions = authoritative?.normalizedPhysicsOptions;
  const inputs = canonicalizeNormalizedRoomInputs({
    roomDims: authoritative?.roomDims,
    rspPosition: authoritative?.rspPosition,
    seatingPositions: authoritative?.seatingPositions,
  });
  const sources = (Array.isArray(authoritative?.sources) ? authoritative.sources : []).filter(validSource)
    .map((s) => ({ id: s.id || null, modelKey: s.modelKey || "", x: Number(s.x), y: Number(s.y), z: Number(s.z), tuning: s.tuning || null }));
  if (!physicsOptions?.surfaceAbsorption || !inputs.roomDims || !sources.length || !inputs.seatingPositions.length) return null;
  return { ...inputs, sources, physicsOptions };
}

export const absorptionAdviceKey = (payload) => JSON.stringify([
  payload.roomDims, payload.rspPosition, payload.sources, payload.physicsOptions,
  payload.seatingPositions.map((s) => [s.id, s.x, s.y, s.z, s.priority]),
]);

/** @returns {string|null} the advice sentence, or null when there is none to show */
export default function useAbsorptionAdvice() {
  const shared = useSharedBassResults();
  const authoritative = shared?.authoritative;
  const ready = shared?.hasCurrentResult === true
    && shared?.calculationInProgress !== true && shared?.placementPreviewActive !== true;
  const payload = useMemo(
    () => (ready ? buildAbsorptionPayload(authoritative) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, authoritative?.roomDims, authoritative?.rspPosition, authoritative?.seatingPositions,
      authoritative?.sources, authoritative?.normalizedPhysicsOptions],
  );
  const key = useMemo(() => (payload ? absorptionAdviceKey(payload) : null), [payload]);
  const [result, setResult] = useState({ key: null, message: null });

  useEffect(() => {
    if (!key || typeof Worker === "undefined") return undefined;
    if (cache.has(key)) { setResult({ key, message: cache.get(key) }); return undefined; }
    let worker = null;
    const timer = setTimeout(() => {
      worker = new Worker(new URL("./absorptionAdvice.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = (event) => {
        const data = event.data || {};
        if (data.key !== key) return;
        if (data.type === "complete") {
          const message = data.advice?.message || null;
          remember(key, message);
          setResult({ key, message });
        }
        worker.terminate();
      };
      worker.onerror = () => worker.terminate();
      worker.postMessage({ key, payload });
    }, SETTLE_MS);
    return () => { clearTimeout(timer); worker?.terminate(); };
  }, [key, payload]);

  // Advice for any other design identity is never shown.
  return result.key === key ? result.message : null;
}