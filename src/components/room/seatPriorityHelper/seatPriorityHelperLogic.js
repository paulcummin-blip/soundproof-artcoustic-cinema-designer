// seatPriorityHelperLogic.js
// ---------------------------------------------------------------------------
// When the "Which seats matter most?" helper is offered. Pure, no React.
//
// The helper belongs to a NEW design: seats that were just generated and so all
// start as Secondary. A design that already has a Primary seat (every design
// saved before this default, and any design the designer has started to
// classify) never qualifies, so existing seating priorities are never touched
// or questioned. The helper never changes a seat's priority.
// ---------------------------------------------------------------------------

import { SECONDARY, PRIMARY, resolveSeatPriority } from "@/components/utils/seatPriorityAuthority";
import { dimsDifferFromGeneric } from "@/components/utils/roomDimensionsEditedAuthority";

const hasSeats = (seats) => Array.isArray(seats) && seats.length > 0;

/** Every seat carries an explicit Secondary priority (a freshly generated design). */
export function allSeatsStartSecondary(seats) {
  return hasSeats(seats) && seats.every((s) => s?.priority === SECONDARY);
}

/** At least one seat is Primary (so the designer is already classifying). */
export function hasPrimarySeat(seats) {
  return hasSeats(seats) && seats.some((s) => resolveSeatPriority(s) === PRIMARY);
}

/**
 * @param {object} p
 * @param {Array<object>} p.seats
 * @param {string|null} p.projectId   helper is per design: needs a saved project
 * @param {boolean} p.seen            already shown / dealt with for this design
 * @param {boolean} p.optedOut        user chose "Don't show this helper again"
 * @param {boolean} p.preferenceLoaded the user's preference has been read
 * @param {boolean} p.readOnly        a shared view the user cannot edit
 */
export function shouldOfferSeatPriorityHelper({
  seats, projectId, seen, optedOut, preferenceLoaded, readOnly = false,
}) {
  if (!projectId || !preferenceLoaded) return false;
  if (readOnly || seen || optedOut) return false;
  return allSeatsStartSecondary(seats);
}

/**
 * Valid room dimensions have been established: the designer has supplied real
 * dimensions (any differing from the generic starting room) or has changed them
 * in this session. A brand-new project still on its starting room is not.
 */
export function roomDimensionsEstablished(dims, changedThisSession = false) {
  if (changedThisSession) return true;
  const w = Number(dims?.widthM), l = Number(dims?.lengthM), h = Number(dims?.heightM);
  if (!(w > 0 && l > 0 && h > 0)) return false;
  return dimsDifferFromGeneric(w, l, h);
}