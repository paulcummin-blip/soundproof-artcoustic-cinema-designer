// projectEditingStatusStore.js
// -----------------------------
// SHARE-02C: who currently holds editing control on each pilot project, for the
// Projects cards. Reads the existing projectSharePilot "holder" action (one light
// call per pilot project, at most two per user) on a slow cadence, only while the
// Projects page is mounted and the tab is visible, with backoff on any failure
// (including 429). No new endpoints, no entity subscriptions.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { base44 } from "@/api/base44Client";
import { newCorrelationId } from "@/components/state/correlationId";
import { invokePilotRequest } from "@/components/state/pilotRequestCoordination";

const BASE_INTERVAL_MS = 25_000;
const MAX_INTERVAL_MS = 120_000;

// projectId -> 'owner' | 'recipient' | null
let holders = new Map();
let version = 0;
let pendingHolders = new Map();
const listeners = new Set();

function setHolder(projectId, role) {
  const id = String(projectId);
  if ((holders.get(id) ?? null) === role) return;
  holders = new Map(holders).set(id, role);
  version++;
  listeners.forEach((l) => l());
}

export function observeUnsharedOwnerStatus(projectId, status) {
  if (status?.active === false) setHolder(projectId, ["owner","recipient"].includes(status.holder_role) ? status.holder_role : null);
}

export function getProjectEditingHolder(projectId) {
  return holders.get(String(projectId)) ?? null;
}

function subscribe(l) { listeners.add(l); return () => listeners.delete(l); }

// projectId -> boolean: server-authoritative "collaborative editing is available"
// (switch on, grant active, controlled save ready). Unknown until first read.
let availability = new Map();
export function getProjectEditingAvailable(projectId) {
  return availability.has(String(projectId)) ? availability.get(String(projectId)) : null;
}
function setAvailable(projectId, value) {
  const id = String(projectId);
  if (availability.get(id) === value) return;
  availability = new Map(availability).set(id, value);
  version++;
  listeners.forEach((l) => l());
}

// A card may still show the other participant until the next 25 s poll.
// An explicit Open can read once now, without taking over or recovering a save.
// The designer still performs the authoritative acquisition and version read.
export async function recheckEditingAvailable(projectId, isCurrent) {
  const generation = pendingHolders;
  const valid = () => generation === pendingHolders && isCurrent();
  try {
    const response = await invokePilotRequest(base44, {
      action: "holder", project_id: String(projectId), correlation_id: newCorrelationId(),
    }, { priority: 0, isCurrent: valid });
    const data = response?.data;
    return valid() && data?.active === true && data.editing_enabled === true &&
      data.unresolved_save === false && data.holder_role === null &&
      data.holder === null && data.pending === null;
  } catch {
    return false;
  }
}

function fetchHolder(projectId, pending) {
  const id = String(projectId);
  if (pending.has(id)) return pending.get(id);
  const request = (async () => {
    try {
      const readHolder = () => invokePilotRequest(base44, { action: "holder", project_id: id, correlation_id: newCorrelationId() }, { background: true });
      let res = await readHolder();
      if (!res || pending !== pendingHolders) return false;
      const receipt = res.data?.verify_cache_operation || res.data?.verify_proposal_operation || res.data?.verify_publication_operation;
      if (res.data?.unresolved_save && receipt) {
        setHolder(id, "reconciling");
        const checked = await invokePilotRequest(base44, { action: "recover", project_id: id,
          save_id: receipt, correlation_id: newCorrelationId() }, { background: true });
        if (!checked || pending !== pendingHolders) return false;
        // Another participant may already hold a new fence. Refresh the
        // ordinary status before enabling Open.
        res = await readHolder();
        if (!res || pending !== pendingHolders) return false;
      }
      setAvailable(id, res?.data?.editing_enabled === true);
      const role = res?.data?.holder_role;
      setHolder(id, role === "owner" || role === "recipient" ? role
        : res?.data?.unresolved_save ? "reconciling" : null);
      return true;
    } catch {
      // A failed refresh cannot establish that an observed designer has left.
      return false;
    }
  })().finally(() => pending.delete(id));
  pending.set(id, request);
  return request;
}

// Resolve false for a failed request or a scope that has been replaced.
export async function refreshEditingStatus(projectIds, isCurrent = () => true) {
  const pending = pendingHolders;
  let ok = true;
  for (const id of projectIds) {
    if (pending !== pendingHolders || !isCurrent()) return false;
    if (!await fetchHolder(id, pending)) ok = false;
  }
  return ok;
}

// Subscribes to holder changes and keeps them fresh while mounted and visible.
// Only the initial paint of this exact list can consume its card status.
// Later polls and focus events still re-read every holder.
export function initialCardReads(projectIds, list) {
  const verified = new Set(list?.availableCards || []);
  return projectIds.filter(id => {
    if (!verified.has(id)) return true;
    setAvailable(id, true);
    setHolder(id, null);
    return false;
  });
}

export function useProjectEditingStatus(projectIds, scope, waitForRelease, list = null) {
  const consumed = useRef(null);
  useSyncExternalStore(subscribe, () => version, () => version);
  const key = projectIds.join("|");

  useEffect(() => {
    if (!projectIds.length) return undefined;
    let stopped = false;
    let timer = null;
    let delay = BASE_INTERVAL_MS;
    let running = false;

    const visible = () => typeof document === "undefined" || document.visibilityState === "visible";
    const schedule = () => {
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(tick, delay);
    };
    const tick = async (initial = false) => {
      if (stopped || running) return;
      if (!visible()) { schedule(); return; }
      running = true;
      try {
        await waitForRelease();
        if (stopped || !visible()) return;
        const first = initial && list && consumed.current !== list && !list.stale;
        if (list) consumed.current = list;
        const ids = first ? initialCardReads(projectIds, list) : projectIds;
        const ok = await refreshEditingStatus(ids, () => !stopped && visible());
        delay = ok ? BASE_INTERVAL_MS : Math.min(delay * 2, MAX_INTERVAL_MS);
      } finally {
        running = false;
        schedule();
      }
    };
    const onWake = () => { if (visible()) { clearTimeout(timer); tick(); } };

    tick(true);
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, scope, waitForRelease, list]);
}

export function resetProjectEditingStatus() {
  pendingHolders = new Map();
  holders = new Map();
  availability = new Map();
  version++;
  listeners.forEach((l) => l());
}