// useProgressiveSections.js
// Owns which of the three Subwoofer Design sections is open. Purely a view
// state: opening or closing a section never touches the design, the evidence
// or any calculation.
//
//  - A section is open by default while its own outcome does not exist, and
//    folds to its compact summary once it does (a layout installed, the
//    products selected).
//  - Dependent sections stay closed until their input exists.
//  - A designer's own toggle always wins for the rest of the session, so a
//    section is never folded away under them.
//  - Applying a layout folds the layout section and opens Subwoofer Selection.
//  - Subwoofer Selection can be unlocked deliberately, so a designer who wants
//    to configure the subwoofers before choosing a layout is never blocked.

import { useCallback, useMemo, useState } from "react";
import { SECTION, SECTION_STATE } from "./progressiveWorkflow";

export default function useProgressiveSections(states) {
  const [override, setOverride] = useState({});
  const [unlocked, setUnlocked] = useState({});

  const derived = useMemo(() => ({
    [SECTION.LAYOUT]: states?.[SECTION.LAYOUT] !== SECTION_STATE.COMPLETE,
    [SECTION.SELECTION]: states?.[SECTION.SELECTION] === SECTION_STATE.ACTIVE,
    // Bass Performance opens as soon as a layout exists: the live room response
    // depends on geometry alone, so it is available before the products are
    // chosen or the formal RP22 result exists.
    [SECTION.PERFORMANCE]: states?.[SECTION.PERFORMANCE] !== SECTION_STATE.LOCKED,
  }), [states]);

  const open = useMemo(() => ({
    [SECTION.LAYOUT]: override[SECTION.LAYOUT] ?? derived[SECTION.LAYOUT],
    [SECTION.SELECTION]: override[SECTION.SELECTION] ?? derived[SECTION.SELECTION],
    [SECTION.PERFORMANCE]: override[SECTION.PERFORMANCE] ?? derived[SECTION.PERFORMANCE],
  }), [derived, override]);

  const set = useCallback((patch) => setOverride((previous) => ({ ...previous, ...patch })), []);

  const toggle = useCallback((key) => {
    setOverride((previous) => ({
      ...previous,
      [key]: !(previous[key] ?? derived[key]),
    }));
  }, [derived]);

  const focusSelection = useCallback(() => set({
    [SECTION.LAYOUT]: false,
    [SECTION.SELECTION]: true,
  }), [set]);

  // Deliberate unlock of a dependent section: it opens and stops being locked.
  const unlock = useCallback((key) => {
    setUnlocked((previous) => ({ ...previous, [key]: true }));
    set({ [key]: true });
  }, [set]);

  return {
    open,
    toggle,
    set,
    focusSelection,
    unlock,
    unlockedSelection: unlocked[SECTION.SELECTION] === true,
  };
}