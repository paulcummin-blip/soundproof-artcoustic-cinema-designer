// useStage1SelectionPresentation.js
// Owns whether the full Stage 1 comparison is open or folded into the compact
// summary. Purely a view state: opening or closing never touches the design,
// the evidence or any calculation.
//
//  - Existing design with a valid applied layout: compact by default.
//  - Just applied: stays open (the confirmation is shown) until the designer moves
//    on to Subwoofer Selection or scrolls beyond the section.
//  - Never folds on a timer, while a layout is being chosen, or just after the
//    designer worked inside the section.
//  - Auto-folds hold the page still: whatever is below the section stays where it
//    was on screen.

import { useCallback, useEffect, useRef, useState } from "react";
import { mayAutoCollapse, sectionScrolledBeyond, SELECTION_STATE } from "./stage1SelectionPresentation";

const ACTIVE_MS = 1500;
const HOLD_MS = 420;

function findScroller(el) {
  for (let node = el?.parentElement; node; node = node.parentElement) {
    const overflowY = window.getComputedStyle(node).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement || document.documentElement;
}

function viewportTopOf(scroller) {
  return scroller === document.scrollingElement || scroller === document.documentElement
    ? 0 : scroller.getBoundingClientRect().top;
}

// Keep the section's bottom edge fixed on screen while it changes height.
function holdBottomEdge(root, scroller) {
  const top = viewportTopOf(scroller);
  const target = root.getBoundingClientRect().bottom - top;
  const started = performance.now();
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    ["wheel", "touchstart", "keydown"].forEach((t) => window.removeEventListener(t, stop));
  };
  const step = () => {
    const diff = root.getBoundingClientRect().bottom - top - target;
    if (Math.abs(diff) > 0.5) scroller.scrollTop += diff;
    if (performance.now() - started < HOLD_MS) frame = requestAnimationFrame(step);
    else stop();
  };
  ["wheel", "touchstart", "keydown"].forEach((t) => window.addEventListener(t, stop, { passive: true }));
  frame = requestAnimationFrame(step);
}

export default function useStage1SelectionPresentation({ rootRef, summaryState, choosing, moveOnToken, settled, justApplied }) {
  const [expanded, setExpanded] = useState(true);
  const [instant, setInstant] = useState(true);
  const decided = useRef(false);
  const lastActive = useRef(0);

  // First settled assessment of an existing design: compact when a valid layout is installed.
  useEffect(() => {
    if (decided.current || !settled) return;
    decided.current = true;
    if (summaryState === SELECTION_STATE.VALID && !justApplied.current) setExpanded(false);
    const later = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (fn) => setTimeout(fn, 0);
    later(() => setInstant(false));
  }, [settled, summaryState, justApplied]);

  const markActive = useCallback(() => { lastActive.current = Date.now(); }, []);

  const toggle = useCallback((next) => {
    markActive();
    setExpanded((current) => (typeof next === "boolean" ? next : !current));
  }, [markActive]);

  // A layout was just applied: the comparison folds into its compact summary so
  // the designer moves on to Subwoofer Selection. The applied confirmation and
  // the full comparison stay one click away through "Compare layouts".
  const fold = useCallback(() => { justApplied.current = true; decided.current = true; setInstant(false); setExpanded(false); markActive(); }, [justApplied, markActive]);

  const autoCollapse = useCallback(() => {
    const root = rootRef.current;
    if (root) holdBottomEdge(root, findScroller(root));
    setExpanded(false);
  }, [rootRef]);

  const guard = useCallback(() => mayAutoCollapse({
    expanded, summaryState, choosing, recentlyActive: Date.now() - lastActive.current < ACTIVE_MS,
  }), [expanded, summaryState, choosing]);

  // The designer moved on to Subwoofer Selection.
  const firstToken = useRef(moveOnToken);
  useEffect(() => {
    if (moveOnToken === firstToken.current) return;
    firstToken.current = moveOnToken;
    if (mayAutoCollapse({ expanded, summaryState, choosing, recentlyActive: false })) autoCollapse();
  }, [moveOnToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // The designer scrolled beyond the section.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !expanded || summaryState !== SELECTION_STATE.VALID) return undefined;
    const scroller = findScroller(root);
    const target = scroller === document.scrollingElement || scroller === document.documentElement ? window : scroller;
    let pending = false;
    const check = () => {
      pending = false;
      if (!guard()) return;
      if (sectionScrolledBeyond(root.getBoundingClientRect().bottom, viewportTopOf(scroller))) autoCollapse();
    };
    const onScroll = () => { if (!pending) { pending = true; requestAnimationFrame(check); } };
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => target.removeEventListener("scroll", onScroll);
  }, [rootRef, expanded, summaryState, guard, autoCollapse]);

  return { expanded, instant, toggle, fold, markActive };
}