/**
 * speakerDragIntent.js
 * --------------------
 * HEALTH-20B — physical design integrity for Plan View speaker interaction.
 *
 * A drawing transformation is a presentation change. It must never become a
 * physical design change. Three defects followed from treating every pointer
 * frame as movement:
 *
 *   1. A stationary pointer moved a speaker when the drawing transformation
 *      changed, because the frozen room offset was applied to a freshly
 *      converted room point.
 *   2. Pressing a manually positioned speaker could move its partner, because
 *      the constraint solver ran on a frame in which the designer had not
 *      moved anything (and its pairing rule mirrors the opposite speaker).
 *   3. Cancellation committed a draft, because every termination ran the same
 *      commit path.
 *
 * This module owns the one decision those paths need: has this gesture become
 * a genuine physical movement? It is pure — no React, no DOM writes, no
 * persistence — and it never snaps, rounds or quantises a saved coordinate.
 *
 * The threshold is measured in SCREEN pixels, so it distinguishes a selection
 * from a drag identically at every zoom level, and once a gesture is active the
 * designer keeps full fine positioning precision.
 */

/** Screen-space travel that separates a selection from an intentional drag. */
export const DRAG_INTENT_THRESHOLD_PX = 3;

/**
 * Float-noise guard only. Two resolved positions closer than this are the same
 * physical position — this is not a movement threshold and never limits
 * precision (it is one micrometre).
 */
export const SPEAKER_GEOMETRY_EPS_M = 1e-6;

/**
 * Capture the interaction state a speaker gesture is judged against.
 * @returns {{startClientX:number,startClientY:number,lastClientX:number,lastClientY:number,transformKey:string|null,active:boolean}|null}
 */
export function createSpeakerDragIntent({ clientX, clientY, transformKey = null }) {
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
  return {
    startClientX: clientX,
    startClientY: clientY,
    lastClientX: clientX,
    lastClientY: clientY,
    transformKey,
    active: false,
  };
}

/**
 * Evaluate one pointer frame against the captured intent.
 *
 * - `move: false` — this frame must produce no physical displacement.
 * - `rebase: true` — the drawing transformation changed, so the caller must
 *   re-anchor the gesture on the speaker's current position before any further
 *   movement is measured.
 * - `move: true` — a genuine intentional movement: existing constraints,
 *   pairing rules and precision apply exactly as before.
 */
export function evaluateSpeakerDragFrame(intent, { clientX, clientY, transformKey = null }) {
  // No intent captured (a non-speaker gesture, or a caller that does not supply
  // one): preserve the established behaviour untouched.
  if (!intent) return { intent: null, move: true, rebase: false };
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
    return { intent, move: false, rebase: false };
  }

  const stationary = clientX === intent.lastClientX && clientY === intent.lastClientY;
  const transformChanged = transformKey !== intent.transformKey;
  const next = { ...intent, lastClientX: clientX, lastClientY: clientY, transformKey };

  // A stationary pointer is never a physical movement, whatever the drawing did.
  if (stationary) return { intent: next, move: false, rebase: transformChanged };

  // A changed transformation is absorbed, never applied as displacement.
  if (transformChanged) return { intent: next, move: false, rebase: true };

  if (intent.active) return { intent: next, move: true, rebase: false };

  const dx = clientX - intent.startClientX;
  const dy = clientY - intent.startClientY;
  if (Math.hypot(dx, dy) < DRAG_INTENT_THRESHOLD_PX) {
    return { intent: next, move: false, rebase: false };
  }
  return { intent: { ...next, active: true }, move: true, rebase: false };
}

/**
 * Whether a committed speaker draft states a different physical geometry from
 * the saved design. A draft that resolves back to the saved position — or a
 * cancelled, stationary or incidental gesture — changes nothing.
 */
export function speakerDraftGeometryChanged(placedSpeakers, draftSpeakers, keyOf) {
  if (!Array.isArray(placedSpeakers) || !Array.isArray(draftSpeakers)) return false;
  const key = typeof keyOf === 'function' ? keyOf : (speaker) => speaker?.id ?? speaker?.role;
  const draftByKey = new Map(draftSpeakers.map((speaker) => [key(speaker), speaker]));
  return placedSpeakers.some((speaker) => {
    const draftPosition = draftByKey.get(key(speaker))?.position;
    if (!draftPosition) return false;
    const dx = Number(draftPosition.x) - Number(speaker?.position?.x);
    const dy = Number(draftPosition.y) - Number(speaker?.position?.y);
    return !(Math.abs(dx) <= SPEAKER_GEOMETRY_EPS_M && Math.abs(dy) <= SPEAKER_GEOMETRY_EPS_M);
  });
}