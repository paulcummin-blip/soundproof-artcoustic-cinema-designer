// useSurroundModelInheritance.js
// SPEAKER-01: when the USER changes the channel configuration or the 7-bed
// rears/wides layout, newly required surround roles inherit the existing
// Surround Model (All), are positioned by the existing placement logic in the
// same update, and removed roles leave the design. Project loads never trigger
// this (only an explicit user layout change raises the intent flag).

import { useEffect, useRef } from "react";
import {
  SURROUND_BED_ROLES,
  applyLayoutChangeInheritance,
  findMissingRequiredRoles,
  isValidModel,
  resolveInheritedSurroundModel,
} from "@/components/room/placement/surroundModelInheritance";
import { recordMissingSpeakerRoles } from "@/components/systemHealth/speakerRoleDiagnostics";

const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

export function useSurroundModelInheritance({
  allowedRoles, layout, enabled, intentRef, setSpeakers, speakers,
  config, fallbackModel, place, canon,
  overheadTargets = [], overheadModelFor = () => null,
}) {
  const prevRef = useRef(null);
  const prevOverheadsRef = useRef(null);
  const speakersRef = useRef(speakers);
  speakersRef.current = speakers;
  const key = [...allowedRoles].sort().join(",") + "|" + overheadTargets.join(",");

  useEffect(() => {
    const surroundNow = new Set([...allowedRoles].filter((r) => SURROUND_BED_ROLES.includes(r)));
    const overheadsNow = new Set(overheadTargets);
    const prev = prevRef.current;
    const prevOverheads = prevOverheadsRef.current;
    prevRef.current = surroundNow;
    prevOverheadsRef.current = overheadsNow;
    if (!prev || !enabled || !intentRef.current) return;
    if (sameSet(prev, surroundNow) && prevOverheads && sameSet(prevOverheads, overheadsNow)) return;
    intentRef.current = false;

    const master = isValidModel(config?.value?.master) ? config.value.master : fallbackModel;
    const effective = { ...config, value: { ...(config?.value || {}), master } };
    const modelKey = isValidModel(master) ? String(master) : null;

    if (modelKey && !sameSet(prev, surroundNow)) {
      setSpeakers((current) => {
        const result = applyLayoutChangeInheritance({ speakers: current, prevAllowed: prev, allowed: surroundNow, config: effective, canon });
        if (!result.changed) return current;
        const placed = place(result.speakers, modelKey);
        return Array.isArray(placed) && placed.length ? placed : result.speakers;
      });
    } else if (!sameSet(prev, surroundNow)) {
      // No global model: only drop roles the layout no longer requires.
      setSpeakers((current) => {
        const result = applyLayoutChangeInheritance({ speakers: current, prevAllowed: prev, allowed: surroundNow, config: { value: { master: null } }, canon });
        return result.changed ? result.speakers : current;
      });
    }

    // Outcome validation once the committed design has settled.
    const introducedSurround = new Set([...surroundNow].filter((r) => !prev.has(r)));
    const introducedOverheads = new Set([...overheadsNow].filter((r) => !(prevOverheads || new Set()).has(r)));
    const timer = setTimeout(() => {
      const list = speakersRef.current;
      const surroundMissing = findMissingRequiredRoles({
        speakers: list, required: surroundNow, introduced: introducedSurround,
        modelFor: (role) => resolveInheritedSurroundModel(role, effective), canon,
      });
      recordMissingSpeakerRoles({ layout, missing: surroundMissing, kind: "surround" });
      const overheadMissing = findMissingRequiredRoles({
        speakers: list, required: overheadsNow, introduced: introducedOverheads,
        modelFor: overheadModelFor, canon,
      });
      recordMissingSpeakerRoles({ layout, missing: overheadMissing, kind: "overhead" });
    }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
}