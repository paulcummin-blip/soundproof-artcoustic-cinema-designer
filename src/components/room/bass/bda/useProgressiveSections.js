// useProgressiveSections.js
// Owns which of the three Subwoofer Design sections is open. Purely a view
// state: opening or closing a section never touches the design, the evidence
// or any calculation.
//
//  - Layout stays open until the designer explicitly collapses it.
//  - Manual Subwoofer Selection stays open by default, including after products
//    are selected or ADI completes. Bass Performance still needs a layout.
//  - A designer's own toggle always wins for the rest of the session, so a
//    section is never folded away under them.

import { useCallback, useMemo, useState } from "react";
import { SECTION, SECTION_STATE } from "./progressiveWorkflow";

export default function useProgressiveSections(states) {
  const [override, setOverride] = useState({});

  const derived = useMemo(() => ({
    [SECTION.LAYOUT]: true,
    [SECTION.SELECTION]: true,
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

  return {
    open,
    toggle,
    set,
  };
}