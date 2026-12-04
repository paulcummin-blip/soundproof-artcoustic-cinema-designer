// projectEditingStatusStore.js
// -----------------------------
// SHARE-02C: who currently holds editing control on each pilot project, for the
// Projects cards. Reads the existing projectSharePilot "holder" action (one light
// call per pilot project, at most two per user) on a slow cadence, only while the
// Projects page is mounted and the tab is visible, with backoff on any failure
// (including 429). No new endpoints, no entity subscriptions.

import { useEffect, useSyncExternalStore } from "react";
import { base44 } from "@/api/base44Client";

const BASE_INTERVAL_MS = 25_000;
const MAX_INTERVAL_MS = 120_000;

// projectId -> 'owner' | 'recipient' | null
let holders = new Map();
let version = 0;
const listeners = new Set();

function setHolder(projectId, role) {
  const id = String(projectId);
  if ((holders.get(id) ?? null) === role) return;
  holders = new Map(holders).set(id, role);
  version++;
  listeners.forEach((l) => l());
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

async function fetchHolder(projectId) {
  const res = await base44.functions.invoke("projectSharePilot", { action: "holder", project_id: String(projectId) });
  setAvailable(projectId, res?.data?.editing_enabled === true);
  const role = res?.data?.holder_role;
  if (res?.data?.unresolved_save && role !== "owner" && role !== "recipient") { setHolder(projectId, "reconciling"); return; }
  setHolder(projectId, role === "owner" || role === "recipient" ? role : null);
}

// Refreshes the given pilot projects. Resolves true when every read succeeded.
export async function refreshEditingStatus(projectIds) {
  let ok = true;
  for (const id of projectIds) {
    try { await fetchHolder(id); }
    catch { ok = false; setHolder(id, null); }
  }
  return ok;
}

// Subscribes to holder changes and keeps them fresh while mounted and visible.
export function useProjectEditingStatus(projectIds) {
  useSyncExternalStore(subscribe, () => version, () => version);
  const key = projectIds.join("|");

  useEffect(() => {
    if (!projectIds.length) return undefined;
    let stopped = false;
    let timer = null;
    let delay = BASE_INTERVAL_MS;

    const visible = () => typeof document === "undefined" || document.visibilityState === "visible";
    const schedule = () => {
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(tick, delay);
    };
    const tick = async () => {
      if (stopped) return;
      if (!visible()) { schedule(); return; }
      const ok = await refreshEditingStatus(projectIds);
      delay = ok ? BASE_INTERVAL_MS : Math.min(delay * 2, MAX_INTERVAL_MS);
      schedule();
    };
    const onWake = () => { if (visible()) { clearTimeout(timer); tick(); } };

    tick();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

export function resetProjectEditingStatus() {
  holders = new Map();
  availability = new Map();
  version++;
  listeners.forEach((l) => l());
}