// primaryLedStore.js
// ---------------------------------------------------------------------------
// Runtime presentation bridge for the commissioned (Primary-led) recommendation,
// keyed exactly like evaluatedRecommendationsStore (`projectId::versionId`).
// Memory only; it persists nothing and owns no acoustic logic. The background
// owner publishes here and the Engineering panel reads it.
// ---------------------------------------------------------------------------

import { useSyncExternalStore } from "react";

import { PRIMARY_LED_STATUS } from "./primaryLedConstants";

export { PRIMARY_LED_STATUS };

const EMPTY = Object.freeze({ status: PRIMARY_LED_STATUS.IDLE, identity: null, reason: null, progress: null, result: null });
const entries = new Map();
const listeners = new Set();

const same = (a, b) => a && b && a.status === b.status && a.identity === b.identity && a.reason === b.reason
  && a.result === b.result && a.progress?.done === b.progress?.done && a.progress?.total === b.progress?.total;

export function publishPrimaryLed(key, payload) {
  const next = { ...EMPTY, ...payload };
  if (same(entries.get(key), next)) return;
  entries.set(key, next);
  listeners.forEach((listener) => { try { listener(); } catch { /* listener errors are non-fatal */ } });
}

export function clearPrimaryLed(key) {
  if (!entries.delete(key)) return;
  listeners.forEach((listener) => { try { listener(); } catch { /* listener errors are non-fatal */ } });
}

export const getPrimaryLed = (key) => entries.get(key) || EMPTY;

const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

export function usePrimaryLed(key) {
  return useSyncExternalStore(subscribe, () => getPrimaryLed(key), () => EMPTY);
}

// The engineering panel still receives every progress event. A placement
// card only consumes a completed choice, and capture only needs settlement.
export function useCompletedPrimaryLed(key) {
  return useSyncExternalStore(subscribe, () => {
    const state = getPrimaryLed(key);
    return state.status === PRIMARY_LED_STATUS.COMPLETE ? state : EMPTY;
  }, () => EMPTY);
}

export function usePrimaryLedStatus(key) {
  return useSyncExternalStore(subscribe, () => getPrimaryLed(key).status, () => EMPTY.status);
}
