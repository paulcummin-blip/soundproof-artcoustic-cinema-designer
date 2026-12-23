// positionProvenance.js
// ADI-POS-01B. A position chosen by initial placement is an installed position.
// It is marked 'initial', never 'user', so the design still records that the
// designer has not moved it, while every automatic pass leaves it where it is.

export const INITIAL_POSITION_SOURCE = "initial";

/** True when no automatic pass may choose a different position for this speaker. */
export function holdsPosition(speaker) {
  const source = speaker?.positionSource;
  return source === "user" || source === INITIAL_POSITION_SOURCE;
}