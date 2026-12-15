/**
 * Version-scoped Design Review handoff.
 *
 * Room Designer publishes its already-settled ASDR / RP22 result snapshot here.
 * Design Review reads the live same-window value first, then a version-scoped
 * localStorage snapshot for direct/new-tab loads. This is transport only:
 * no grading, seat matching, RSP selection, or analysis is performed here.
 *
 * Identity is projectId :: versionId. Every publish, read, subscribe, and
 * storage key requires BOTH. There is no project-only fallback: if the
 * selected version has no matching publication, readers return null (fail
 * closed). The active version's ID must be supplied explicitly by consumers
 * that intend to read the active version (sidebar, Design Review, reports).
 */

import { assertNotAuthoritativeReadOnly } from "@/components/state/authoritativeReadOnlyMode";
import { isStoredContentUnchanged } from "@/components/utils/localStorageWriteGuard";
import { pruneHandoffCache } from "@/components/state/handoffRetention";

const STORAGE_PREFIX = "soundproof:design-review-handoff:v2:";
const HANDOFF_EVENT = "soundproof:design-review-handoff";
const VERSION_MAP_KEY = "__ROOM_DESIGNER_ASDR_BY_VERSION__";
const ACTIVE_MIRROR_KEY = "__ROOM_DESIGNER_ASDR__";

const normaliseProjectId = (value) => String(value || "").trim();
const normaliseVersionId = (value) => String(value || "").trim();

export const storageKey = (projectId, versionId) =>
  `${STORAGE_PREFIX}${normaliseProjectId(projectId)}::${normaliseVersionId(versionId)}`;

const versionKey = (projectId, versionId) =>
  `${normaliseProjectId(projectId)}::${normaliseVersionId(versionId)}`;

const belongsToVersion = (snapshot, projectId, versionId) =>
  normaliseProjectId(snapshot?.projectId) === normaliseProjectId(projectId) &&
  normaliseVersionId(snapshot?.versionId) === normaliseVersionId(versionId);

// ── Version-scoped in-memory Map accessor ────────────────────────────────
const getVersionMap = () => {
  if (typeof window === "undefined") return null;
  if (!window[VERSION_MAP_KEY] || typeof window[VERSION_MAP_KEY] !== "object") {
    window[VERSION_MAP_KEY] = {};
  }
  return window[VERSION_MAP_KEY];
};

const setVersionEntry = (projectId, versionId, snapshot) => {
  const map = getVersionMap();
  if (!map) return;
  const key = versionKey(projectId, versionId);
  if (snapshot === null) {
    delete map[key];
  } else {
    map[key] = snapshot;
  }
};

const getVersionEntry = (projectId, versionId) => {
  const map = getVersionMap();
  if (!map) return null;
  return map[versionKey(projectId, versionId)] || null;
};

// ── Lightweight project-scoped indicators (NOT engineering publications) ─
// These remain project-scoped: they are transient UI state (pending, flag),
// not version-locked engineering truth. The sidebar reads them for the
// active project regardless of which version is open.

const BASS_PENDING_KEY = "__ROOM_DESIGNER_BASS_PENDING__";

/**
 * Lightweight pending indicator (NOT a rating). Published to a separate
 * window property so the sidebar can show "Calculating bass analysis…"
 * without publishing a pending rating to __ROOM_DESIGNER_ASDR__.
 */
export function publishBassPendingIndicator(projectId, pending, p14TargetUnselected = false) {
  if (typeof window === "undefined") return;
  const pid = normaliseProjectId(projectId);
  if (!pid) return;
  window[BASS_PENDING_KEY] = {
    projectId: pid,
    pending: pending === true,
    p14TargetUnselected: p14TargetUnselected === true,
    ts: Date.now(),
  };
}

export function readBassPendingIndicator(projectId) {
  if (typeof window === "undefined") return false;
  const pid = normaliseProjectId(projectId);
  const indicator = window[BASS_PENDING_KEY];
  if (!indicator || normaliseProjectId(indicator.projectId) !== pid) return false;
  return indicator.pending === true;
}

/**
 * Read the P14-target-unselected flag from the SAME bass-pending indicator
 * object. This is NOT a second indicator — it extends the existing one so
 * the sidebar can distinguish "P14 target not selected" (neutral, no
 * calculation running) from "bass genuinely calculating" (real foreground
 * work in progress).
 */
export function readP14TargetUnselectedIndicator(projectId) {
  if (typeof window === "undefined") return false;
  const pid = normaliseProjectId(projectId);
  const indicator = window[BASS_PENDING_KEY];
  if (!indicator || normaliseProjectId(indicator.projectId) !== pid) return false;
  return indicator.p14TargetUnselected === true;
}

export function clearBassPendingIndicator(projectId) {
  if (typeof window === "undefined") return;
  const pid = normaliseProjectId(projectId);
  if (!pid) return;
  const indicator = window[BASS_PENDING_KEY];
  if (indicator && normaliseProjectId(indicator.projectId) === pid) {
    window[BASS_PENDING_KEY] = { projectId: pid, pending: false, p14TargetUnselected: false, ts: Date.now() };
  }
}

const SEAT_PRIORITY_FP_KEY = "__ROOM_DESIGNER_SEAT_PRIORITY_FP__";

/**
 * Publish the current live seat-priority fingerprint so the sidebar can
 * detect when a published scoped rating was calculated from a different
 * priority set than the current one. This is a lightweight indicator (NOT a
 * rating) published to a separate window property.
 */
export function publishSeatPriorityFingerprint(projectId, fingerprint) {
  if (typeof window === "undefined") return;
  const pid = normaliseProjectId(projectId);
  if (!pid) return;
  window[SEAT_PRIORITY_FP_KEY] = { projectId: pid, fingerprint: fingerprint || '', ts: Date.now() };
}

export function readSeatPriorityFingerprint(projectId) {
  if (typeof window === "undefined") return null;
  const pid = normaliseProjectId(projectId);
  const indicator = window[SEAT_PRIORITY_FP_KEY];
  if (!indicator || normaliseProjectId(indicator.projectId) !== pid) return null;
  return indicator.fingerprint || '';
}

export function clearSeatPriorityFingerprint(projectId) {
  if (typeof window === "undefined") return;
  const pid = normaliseProjectId(projectId);
  if (!pid) return;
  const indicator = window[SEAT_PRIORITY_FP_KEY];
  if (indicator && normaliseProjectId(indicator.projectId) === pid) {
    window[SEAT_PRIORITY_FP_KEY] = { projectId: pid, fingerprint: '', ts: Date.now() };
  }
}

const ASDR_UNAVAILABLE_KEY = "__ROOM_DESIGNER_ASDR_UNAVAILABLE__";

/**
 * Lightweight minimum-system indicator (NOT a rating). Published to a
 * separate window property so the sidebar can show the ASDR unavailable
 * message before the minimum 5.1 system exists, without publishing any
 * rating to __ROOM_DESIGNER_ASDR__.
 */
export function publishAsdrUnavailableIndicator(projectId, unavailable) {
  if (typeof window === "undefined") return;
  const pid = normaliseProjectId(projectId);
  if (!pid) return;
  window[ASDR_UNAVAILABLE_KEY] = { projectId: pid, unavailable: unavailable === true, ts: Date.now() };
}

export function readAsdrUnavailableIndicator(projectId) {
  if (typeof window === "undefined") return false;
  const pid = normaliseProjectId(projectId);
  const indicator = window[ASDR_UNAVAILABLE_KEY];
  if (!indicator || normaliseProjectId(indicator.projectId) !== pid) return false;
  return indicator.unavailable === true;
}

export function clearAsdrUnavailableIndicator(projectId) {
  if (typeof window === "undefined") return;
  const pid = normaliseProjectId(projectId);
  if (!pid) return;
  const indicator = window[ASDR_UNAVAILABLE_KEY];
  if (indicator && normaliseProjectId(indicator.projectId) === pid) {
    window[ASDR_UNAVAILABLE_KEY] = { projectId: pid, unavailable: false, ts: Date.now() };
  }
}

const ROOM_DIMS_MISSING_KEY = "__ROOM_DESIGNER_ROOM_DIMS_MISSING__";

/**
 * Lightweight room-dimensions-missing indicator (NOT a rating). Published to
 * a separate window property so the sidebar can show "Room dimensions
 * required" when an established project has missing or invalid saved
 * dimensions, without publishing any rating to __ROOM_DESIGNER_ASDR__.
 */
export function publishRoomDimsMissingIndicator(projectId, missing) {
  if (typeof window === "undefined") return;
  const pid = normaliseProjectId(projectId);
  if (!pid) return;
  window[ROOM_DIMS_MISSING_KEY] = { projectId: pid, missing: missing === true, ts: Date.now() };
}

export function readRoomDimsMissingIndicator(projectId) {
  if (typeof window === "undefined") return false;
  const pid = normaliseProjectId(projectId);
  const indicator = window[ROOM_DIMS_MISSING_KEY];
  if (!indicator || normaliseProjectId(indicator.projectId) !== pid) return false;
  return indicator.missing === true;
}

export function clearRoomDimsMissingIndicator(projectId) {
  if (typeof window === "undefined") return;
  const pid = normaliseProjectId(projectId);
  if (!pid) return;
  const indicator = window[ROOM_DIMS_MISSING_KEY];
  if (indicator && normaliseProjectId(indicator.projectId) === pid) {
    window[ROOM_DIMS_MISSING_KEY] = { projectId: pid, missing: false, ts: Date.now() };
  }
}

// ── Version-scoped Live Partial Design Rating indicator ─────────────────
// A lightweight, version-scoped partial rating (NOT a completed publication).
// Published from Room Designer whenever the completed rating is not
// publishable but current valid RP22 evidence exists. The sidebar reads it to
// show a live "Partial" Design Index with coverage and unavailable groups
// (bass) while the design is incomplete. It never carries completed-rating
// authority: reports and Design Review read the completed handoff, not this.

const PARTIAL_RATING_MAP_KEY = "__ROOM_DESIGNER_PARTIAL_RATING_MAP__";
const PARTIAL_RATING_EVENT = "soundproof:partial-design-rating";

const getPartialMap = () => {
  if (typeof window === "undefined") return null;
  if (!window[PARTIAL_RATING_MAP_KEY] || typeof window[PARTIAL_RATING_MAP_KEY] !== "object") {
    window[PARTIAL_RATING_MAP_KEY] = {};
  }
  return window[PARTIAL_RATING_MAP_KEY];
};

export function publishPartialDesignRating(projectId, versionId, partial) {
  if (typeof window === "undefined") return;
  const pid = normaliseProjectId(projectId);
  const vid = normaliseVersionId(versionId);
  if (!pid || !vid) return;
  const map = getPartialMap();
  if (!map) return;
  const key = versionKey(pid, vid);
  if (partial == null) {
    delete map[key];
  } else {
    map[key] = { projectId: pid, versionId: vid, partial, ts: Date.now() };
  }
  window.dispatchEvent(new CustomEvent(PARTIAL_RATING_EVENT, {
    detail: { projectId: pid, versionId: vid, partial: partial || null },
  }));
}

export function readPartialDesignRating(projectId, versionId) {
  if (typeof window === "undefined") return null;
  const pid = normaliseProjectId(projectId);
  const vid = normaliseVersionId(versionId);
  if (!pid || !vid) return null;
  const map = getPartialMap();
  if (!map) return null;
  const entry = map[versionKey(pid, vid)];
  if (!entry) return null;
  return entry.partial || null;
}

export function clearPartialDesignRating(projectId, versionId) {
  publishPartialDesignRating(projectId, versionId, null);
}

export function subscribePartialDesignRating(projectId, versionId, callback) {
  if (typeof window === "undefined" || typeof callback !== "function") return () => {};
  const pid = normaliseProjectId(projectId);
  const vid = normaliseVersionId(versionId);
  if (!pid || !vid) return () => {};
  const onPublish = (event) => {
    if (
      normaliseProjectId(event?.detail?.projectId) === pid &&
      normaliseVersionId(event?.detail?.versionId) === vid
    ) {
      callback(event.detail.partial || null);
    }
  };
  window.addEventListener(PARTIAL_RATING_EVENT, onPublish);
  return () => window.removeEventListener(PARTIAL_RATING_EVENT, onPublish);
}

// ── Version-scoped Live RP22 Performance Summary ────────────────────────
// A lightweight, version-scoped live RP22 summary (NOT a completed
// publication). Published from the Room Designer controls panel whenever the
// live compliance summary (a read-only projection of the live RP22 analysis
// result + verified bass authority) is available. The sidebar reads it to show
// the compact pillar-grouped RP22 Performance Summary below the Artcoustic
// System Design Rating, updating live as the design changes — including when
// the speaker system is incomplete, no subwoofers are installed, bass analysis
// has not been performed, or some parameters remain unavailable. It never
// carries completed-rating authority and never invents a combined pillar level.

const LIVE_RP22_MAP_KEY = "__ROOM_DESIGNER_LIVE_RP22_SUMMARY__";
const LIVE_RP22_EVENT = "soundproof:live-rp22-summary";

const getLiveRp22Map = () => {
  if (typeof window === "undefined") return null;
  if (!window[LIVE_RP22_MAP_KEY] || typeof window[LIVE_RP22_MAP_KEY] !== "object") {
    window[LIVE_RP22_MAP_KEY] = {};
  }
  return window[LIVE_RP22_MAP_KEY];
};

export function publishLiveRp22Summary(projectId, versionId, summary) {
  if (typeof window === "undefined") return;
  const pid = normaliseProjectId(projectId);
  const vid = normaliseVersionId(versionId);
  if (!pid || !vid) return;
  const map = getLiveRp22Map();
  if (!map) return;
  const key = versionKey(pid, vid);
  if (summary == null) {
    delete map[key];
  } else {
    map[key] = { projectId: pid, versionId: vid, summary, ts: Date.now() };
  }
  window.dispatchEvent(new CustomEvent(LIVE_RP22_EVENT, {
    detail: { projectId: pid, versionId: vid, summary: summary || null },
  }));
}

export function readLiveRp22Summary(projectId, versionId) {
  if (typeof window === "undefined") return null;
  const pid = normaliseProjectId(projectId);
  const vid = normaliseVersionId(versionId);
  if (!pid || !vid) return null;
  const map = getLiveRp22Map();
  if (!map) return null;
  const entry = map[versionKey(pid, vid)];
  if (!entry) return null;
  return entry.summary || null;
}

export function clearLiveRp22Summary(projectId, versionId) {
  publishLiveRp22Summary(projectId, versionId, null);
}

export function subscribeLiveRp22Summary(projectId, versionId, callback) {
  if (typeof window === "undefined" || typeof callback !== "function") return () => {};
  const pid = normaliseProjectId(projectId);
  const vid = normaliseVersionId(versionId);
  if (!pid || !vid) return () => {};
  const onPublish = (event) => {
    if (
      normaliseProjectId(event?.detail?.projectId) === pid &&
      normaliseVersionId(event?.detail?.versionId) === vid
    ) {
      callback(event.detail.summary || null);
    }
  };
  window.addEventListener(LIVE_RP22_EVENT, onPublish);
  return () => window.removeEventListener(LIVE_RP22_EVENT, onPublish);
}

// ── Version-scoped engineering publication ───────────────────────────────

/**
 * Clear a published Design Review ASDR snapshot for a specific project +
 * version. Used when the minimum 5.1 system is not present so a partial
 * ASDR cannot leak into Design Review via the live window property or the
 * persistent localStorage cache.
 *
 * Requires both projectId and versionId. If versionId is omitted, no
 * project-only fallback is used — the clear is a no-op (fail closed).
 */
export function clearDesignReviewHandoff(projectId, versionId) {
  if (typeof window === "undefined") return;
  const pid = normaliseProjectId(projectId);
  const vid = normaliseVersionId(versionId);
  if (!pid || !vid) return;

  setVersionEntry(pid, vid, null);

  // Clear the active mirror only if it belongs to this version.
  if (belongsToVersion(window[ACTIVE_MIRROR_KEY], pid, vid)) {
    window[ACTIVE_MIRROR_KEY] = null;
  }

  try {
    window.localStorage.removeItem(storageKey(pid, vid));
  } catch {
    // Storage may be unavailable or blocked — live same-window handoff is
    // already cleared above.
  }

  window.dispatchEvent(new CustomEvent(HANDOFF_EVENT, {
    detail: { projectId: pid, versionId: vid, snapshot: null },
  }));
}

export function publishDesignReviewHandoff(snapshot) {
  if (typeof window === "undefined") return null;

  const projectId = normaliseProjectId(snapshot?.projectId);
  const versionId = normaliseVersionId(snapshot?.versionId);
  // Authoritative Read-Only Mode guard — warn if the Technical Report
  // (or any read-only consumer) attempts to publish authoritative state.
  assertNotAuthoritativeReadOnly('publishDesignReviewHandoff', 'publish-design-review-handoff');
  if (!projectId || !versionId) return null;

  // Previously, a pending-bass rating was blocked from publication entirely.
  // That left a STALE scoped rating visible when seat priorities changed while
  // bass was pending. Now we always publish the current rating so the non-bass
  // seat-scoped categories (Spatial Resolution, Screen/Viewing) reflect the
  // current priority scope. The separate bass-pending indicator
  // (publishBassPendingIndicator) lets the sidebar show "Calculating bass
  // analysis…" independently. The isPendingBass flag remains on the rating for
  // consumers that need it, but it no longer gates publication.
  const published = {
    ...snapshot,
    projectId,
    versionId,
    publishedAt: Date.now(),
  };

  // Version-scoped in-memory Map is the authoritative live store.
  setVersionEntry(projectId, versionId, published);

  // Backward-compat active mirror: the last published snapshot in this
  // window. Direct readers (RP22ClientReport, Layout stale-scope check) read
  // this. It represents the version that was last active in this window.
  window[ACTIVE_MIRROR_KEY] = published;

  // Keep the persistent handoff intentionally compact. Recommendations can
  // contain full scenario reruns and remain a live same-window authority; the
  // direct-load cache carries only the settled report/result fields.
  const storedRating = published.rating
    ? Object.fromEntries(Object.entries(published.rating).filter(([key]) => key !== "engineeringSummary"))
    : null;
  const stored = {
    projectId,
    versionId,
    calculationRevision: published.calculationRevision ?? null,
    calculationFingerprint: published.calculationFingerprint ?? null,
    showAsdr: published.showAsdr,
    rating: storedRating,
    engineeringSummary: published.engineeringSummary ?? published.rating?.engineeringSummary ?? null,
    p19SeatAuthority: published.p19SeatAuthority ?? published.engineeringSummary?.p19SeatAuthority ?? published.rating?.p19SeatAuthority ?? null,
    seatPriorityFingerprint: published.rating?.seatPriorityFingerprint ?? null,
    seatDesignRatings: published.seatDesignRatings ?? null,
    analysisResult: published.analysisResult,
    seatingPositions: published.seatingPositions,
    placedSpeakers: published.placedSpeakers,
    frontSubs: published.frontSubs,
    rearSubs: published.rearSubs,
    screen: published.screen,
    dolbyLayout: published.dolbyLayout,
    mlpPoint: published.mlpPoint,
    priceData: published.priceData,
  };

  try {
    // publishedAt is the only part that changes on a republish of the same result, so it
    // is written last and left out of the comparison: an identical settled result does not
    // replace the stored copy. A changed result is always written.
    const key = storageKey(projectId, versionId);
    const contentJson = JSON.stringify(stored).slice(0, -1);
    const stampFragment = `,"publishedAt":`;
    if (!isStoredContentUnchanged(key, { startsWith: contentJson + stampFragment, endsWith: '}' })) {
      const isNewEntry = window.localStorage.getItem(key) === null;
      const value = `${contentJson}${stampFragment}${published.publishedAt}}`;
      // This is a rebuildable transport copy. Do not evict any existing
      // copy for a single oversize snapshot that cannot fit our budget.
      const budget = 3 * 1024 * 1024;
      if (key.length + value.length <= budget) {
        pruneHandoffCache(key, { incomingChars: key.length + value.length, budget });
        window.localStorage.setItem(key, value);
      } else window.localStorage.setItem(key, value);
      if (isNewEntry) pruneHandoffCache(key);
    }
  } catch {
    // Live same-window handoff remains authoritative if storage is unavailable
    // or the browser quota cannot hold the snapshot.
  }

  window.dispatchEvent(new CustomEvent(HANDOFF_EVENT, {
    detail: { projectId, versionId, snapshot: published },
  }));

  return published;
}

export function subscribeDesignReviewHandoff(projectId, versionId, callback) {
  if (typeof window === "undefined" || typeof callback !== "function") return () => {};
  const pid = normaliseProjectId(projectId);
  const vid = normaliseVersionId(versionId);
  if (!pid || !vid) return () => {};

  const expectedKey = storageKey(pid, vid);
  const onPublish = (event) => {
    if (
      normaliseProjectId(event?.detail?.projectId) === pid &&
      normaliseVersionId(event?.detail?.versionId) === vid
    ) {
      callback(event.detail.snapshot, false);
    }
  };
  const onStorage = (event) => {
    if (event.key === expectedKey) callback(null, true);
  };
  window.addEventListener(HANDOFF_EVENT, onPublish);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(HANDOFF_EVENT, onPublish);
    window.removeEventListener("storage", onStorage);
  };
}

export function readDesignReviewHandoff(
  projectId,
  versionId,
  { allowStored = true, preferStored = false } = {}
) {
  if (typeof window === "undefined") return null;

  const requestedProjectId = normaliseProjectId(projectId);
  const requestedVersionId = normaliseVersionId(versionId);
  if (!requestedProjectId || !requestedVersionId) return null;

  if (!preferStored) {
    const live = getVersionEntry(requestedProjectId, requestedVersionId);
    if (live) return live;
  }

  if (!allowStored) return null;

  try {
    const raw = window.localStorage.getItem(storageKey(requestedProjectId, requestedVersionId));
    if (!raw) return null;

    const stored = JSON.parse(raw);
    if (!belongsToVersion(stored, requestedProjectId, requestedVersionId)) return null;

    // The publication carries its own version/fingerprint authority. Project
    // autosave timestamps are not an engineering invalidation signal and must
    // never cause reports to silently discard the last settled result.
    return stored;
  } catch {
    return null;
  }
}