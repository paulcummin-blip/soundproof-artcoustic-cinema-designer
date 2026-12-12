// reviewCaptureLedger.js
// ---------------------------------------------------------------------------
// Remembers which engineering assessments this browser has already sent to the
// private Engineering Review archive, so reopening the same unchanged design
// never sends the same set again. The archive itself still de-duplicates by its
// own set key (the authority); this only avoids the needless request.
//
// A convenience copy, never authority: losing it costs at most one request that
// the server answers with "exists". Bounded, memory first, one small
// localStorage value written only when it changes.
// ---------------------------------------------------------------------------

import { writeLocalUnlessUnchanged } from "@/components/utils/localStorageWriteGuard";

const STORAGE_KEY = "b44_engineering_review_capture_v1";
export const LEDGER_MAX_ENTRIES = 80;

const memory = new Map();
let loaded = false;

function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
    const rows = raw ? JSON.parse(raw) : [];
    if (Array.isArray(rows)) rows.forEach((row) => { if (Array.isArray(row) && typeof row[0] === "string") memory.set(row[0], row[1] ?? true); });
  } catch { /* an unreadable ledger is simply empty */ }
}

/** Short stable key from the identities that decide whether an assessment is distinct. */
export function ledgerKey(...parts) {
  const text = parts.map((p) => String(p ?? "")).join("|");
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${hash.toString(36)}:${text.length}`;
}

export const ledgerGet = (key) => { load(); return memory.get(key); };
export const ledgerHas = (key) => { load(); return memory.has(key); };

export function ledgerRemember(key, value = true) {
  load();
  memory.delete(key);
  memory.set(key, value);
  while (memory.size > LEDGER_MAX_ENTRIES) memory.delete(memory.keys().next().value);
  try { writeLocalUnlessUnchanged(STORAGE_KEY, JSON.stringify([...memory.entries()])); } catch { /* best effort */ }
}

/** Test hook: forget everything held in memory. */
export function resetLedgerForTests() { memory.clear(); loaded = false; }