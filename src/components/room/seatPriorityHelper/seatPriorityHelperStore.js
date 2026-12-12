// seatPriorityHelperStore.js
// ---------------------------------------------------------------------------
// Remembered state for the "Which seats matter most?" helper.
//
// - Per design: that the helper has been dealt with is remembered on this device
//   for the project, so it appears once and never again when seats are added or
//   adjusted. No project data is written.
// - Per user: "Don't show this helper again" is kept on the user's own profile
//   (hide_seat_priority_helper, via base44.auth.updateMe) so it follows them
//   across projects, sessions and devices. A device cache makes it immediate.
// ---------------------------------------------------------------------------

const seenKey = (projectId) => `soundproof.seatPriorityHelper.seen.${projectId}`;
const OPT_OUT_KEY = "soundproof.seatPriorityHelper.optOut";

const read = (key) => {
  try { return window.localStorage.getItem(key); } catch { return null; }
};
const write = (key, value) => {
  try { window.localStorage.setItem(key, value); } catch { /* storage unavailable */ }
};

export function hasSeenSeatPriorityHelper(projectId) {
  return !!projectId && read(seenKey(projectId)) === "1";
}

export function markSeatPriorityHelperSeen(projectId) {
  if (projectId) write(seenKey(projectId), "1");
}

/** Device cache of the user's choice; true = never show. */
export function readCachedHelperOptOut() {
  return read(OPT_OUT_KEY) === "1";
}

/** The user's saved choice (profile first, device cache if the profile is unavailable). */
export async function loadHelperOptOut() {
  try {
    const { base44 } = await import("@/api/base44Client");
    const me = await base44.auth.me();
    const saved = me?.hide_seat_priority_helper === true;
    write(OPT_OUT_KEY, saved ? "1" : "0");
    return saved;
  } catch {
    return readCachedHelperOptOut();
  }
}

/** Remember "Don't show this helper again" for this user, across projects and sessions. */
export async function saveHelperOptOut(optOut) {
  write(OPT_OUT_KEY, optOut ? "1" : "0");
  try {
    const { base44 } = await import("@/api/base44Client");
    await base44.auth.updateMe({ hide_seat_priority_helper: !!optOut });
    return { saved: true };
  } catch {
    return { saved: false }; // the device cache still holds it
  }
}