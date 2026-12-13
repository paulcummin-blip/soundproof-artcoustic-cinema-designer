// useAbsorptionAdvice.js — automatic absorption advice for the open design.
//
// Two roles share one design identity and one session cache:
//   • useAbsorptionAdviceOwner — the SINGLE owner of the search. Mounted for the
//     whole Room Designer session (see PersistentBackgroundAnalysis), so the
//     search runs whichever workspace view or accordion is open. It runs once the
//     bass assessment for the current design is complete (never while it is
//     calculating or a placement preview is showing), after a short settle, in a
//     worker, and stores the result by the exact design identity.
//   • useAbsorptionAdvice — the reader the Bass Response panel renders. It starts
//     no worker; it shows the cached advice for the current design identity the
//     moment it exists, and updates when the owner finishes.
// Any change to the room, seating, subwoofers, tuning or absorption changes the
// identity and the advice refreshes by itself. Nothing is saved and nothing is applied.

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useSharedBassResults } from "@/components/room/bass/bassResultsStore";
import { useEngineeringMode } from "@/components/state/useEngineeringMode";
import { canonicalizeNormalizedRoomInputs } from "@/components/room/bass/normalizedRoomInputAdapters";
import {
  abfuserSurfaceUplift, applyAbfuserUplift, buildAbfuserSuggestion, composeTreatmentAdvice,
} from "./abfuserTreatmentAdvice";

const SETTLE_MS = 1200;
const CACHE_LIMIT = 24;
const cache = new Map();
const listeners = new Set();
const remember = (key, message) => {
  cache.set(key, message);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
  listeners.forEach((listener) => listener());
};
const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

const validSource = (s) => s && [s.x, s.y, s.z].every((v) => Number.isFinite(Number(v)));

/**
 * The design inputs the search reads, or null when the design cannot be assessed.
 * `abfuser` ({ includedQuantity, recommendation }) lets the included Abfusers count
 * at their net published low-frequency absorption, never on top of the existing room
 * absorption; the room's own coefficients are not altered.
 */
export function buildAbsorptionPayload(authoritative, abfuser = null) {
  const physicsOptions = authoritative?.normalizedPhysicsOptions;
  const inputs = canonicalizeNormalizedRoomInputs({
    roomDims: authoritative?.roomDims,
    rspPosition: authoritative?.rspPosition,
    seatingPositions: authoritative?.seatingPositions,
  });
  const sources = (Array.isArray(authoritative?.sources) ? authoritative.sources : []).filter(validSource)
    .map((s) => ({ id: s.id || null, modelKey: s.modelKey || "", x: Number(s.x), y: Number(s.y), z: Number(s.z), tuning: s.tuning || null }));
  if (!physicsOptions?.surfaceAbsorption || !inputs.roomDims || !sources.length || !inputs.seatingPositions.length) return null;
  const surfaceAbsorption = applyAbfuserUplift(physicsOptions.surfaceAbsorption, abfuserSurfaceUplift({
    includedQuantity: abfuser?.includedQuantity,
    quantityByZone: abfuser?.recommendation?.quantityByZone,
    roomDims: inputs.roomDims,
    surfaceAbsorption: physicsOptions.surfaceAbsorption,
  }));
  return {
    ...inputs, sources,
    physicsOptions: surfaceAbsorption === physicsOptions.surfaceAbsorption ? physicsOptions : { ...physicsOptions, surfaceAbsorption },
  };
}

export const absorptionAdviceKey = (payload) => JSON.stringify([
  payload.roomDims, payload.rspPosition, payload.sources, payload.physicsOptions,
  payload.seatingPositions.map((s) => [s.id, s.x, s.y, s.z, s.priority]),
]);

// The design identity both roles derive: the search payload and its key.
function useAdviceIdentity(abfuser) {
  const shared = useSharedBassResults();
  const authoritative = shared?.authoritative;
  const ready = shared?.hasCurrentResult === true
    && shared?.calculationInProgress !== true && shared?.placementPreviewActive !== true;
  const includedQuantity = abfuser?.includedQuantity ?? 0;
  const zoneKey = JSON.stringify(abfuser?.recommendation?.quantityByZone || {});
  const payload = useMemo(
    () => (ready ? buildAbsorptionPayload(authoritative, abfuser) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, authoritative?.roomDims, authoritative?.rspPosition, authoritative?.seatingPositions,
      authoritative?.sources, authoritative?.normalizedPhysicsOptions, includedQuantity, zoneKey],
  );
  const key = useMemo(() => (payload ? absorptionAdviceKey(payload) : null), [payload]);
  return { payload, key, includedQuantity };
}

/**
 * The single owner of the automatic search. Renders nothing; call it once, from
 * the persistent Room Designer lifecycle.
 * @param {{includedQuantity:number, recommendation:object}|null} abfuser
 */
export function useAbsorptionAdviceOwner(abfuser = null) {
  const { payload, key } = useAdviceIdentity(abfuser);
  useEffect(() => {
    if (!key || typeof Worker === "undefined" || cache.has(key)) return undefined;
    let worker = null;
    const timer = setTimeout(() => {
      worker = new Worker(new URL("./absorptionAdvice.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = (event) => {
        const data = event.data || {};
        if (data.key !== key) return;
        if (data.type === "complete") remember(key, data.advice?.message || null);
        worker.terminate();
      };
      worker.onerror = () => worker.terminate();
      worker.postMessage({ key, payload });
    }, SETTLE_MS);
    return () => { clearTimeout(timer); worker?.terminate(); };
  }, [key, payload]);
}

/**
 * @param {{includedQuantity:number, recommendation:object}|null} abfuser  the design's Abfuser treatment
 * @returns {string|null} the advice paragraph, or null when there is none to show
 */
export default function useAbsorptionAdvice(abfuser = null) {
  const { key, includedQuantity } = useAdviceIdentity(abfuser);
  // Advice for any other design identity is never shown.
  const lowFrequencyMessage = useSyncExternalStore(
    subscribe,
    () => (key && cache.has(key) ? cache.get(key) : null),
    () => null,
  );

  // The outstanding Abfuser suggestion is never displayed here (it lives in the
  // Options acoustic treatment section); it only tells Engineering Mode whether
  // Abfusers are involved.
  const suggestion = useMemo(
    () => buildAbfuserSuggestion({ recommendation: abfuser?.recommendation, includedQuantity }),
    [abfuser?.recommendation, includedQuantity],
  );
  const { engineeringMode } = useEngineeringMode();
  return composeTreatmentAdvice({ lowFrequencyMessage, suggestion, includedQuantity, engineeringMode });
}