// useInitialPlacement.js
// ADI-POS-01B. Connects initial placement to the live design inputs. The returned
// function is stable and pure for one design state; React may call a state updater
// twice, so the last answer is reused instead of being searched for again.

import { useCallback, useRef } from "react";
import { resolveCanonicalRsp } from "./initialSpeakerPlacement";
import { applyInitialPlacement, newlyInstalledRoles } from "./applyInitialPlacement";

export function useInitialPlacement(appState, dims, fallbackMlp) {
  const inputs = useRef(null);
  inputs.current = { appState, dims, fallbackMlp };
  const last = useRef(null);

  return useCallback((previous, next) => {
    if (!newlyInstalledRoles(previous, next).length) return next;
    const { appState: app, dims: room, fallbackMlp: mlp } = inputs.current;
    const seats = (Array.isArray(app?.seatingPositions) ? app.seatingPositions : [])
      .map((s, i) => ({ ...s, id: s.id || `seat-${i}` }));
    const rsp = resolveCanonicalRsp({ roomDims: room, mlpX_m: app?.mlpX_m, mlpY_m: app?.mlpY_m, fallbackMlp: mlp });
    if (!rsp) return next;
    // Same listening height the live assessment uses: the bound seat's, else 1.20 m.
    const bound = app?.rspMode === "seat_bound" ? seats.find((s) => s.id === app.designatedRspSeatId) : null;
    rsp.z = Number.isFinite(Number(bound?.z)) ? Number(bound.z) : 1.2;

    const key = JSON.stringify([next, rsp, room, seats, app?.roomElements, app?.splConfig]);
    if (last.current?.previous === previous && last.current.key === key) return last.current.result;
    const result = applyInitialPlacement(previous, next, {
      dims: { widthM: room.widthM, lengthM: room.lengthM, heightM: room.heightM },
      rsp, seats, aimState: app, splConfig: app?.splConfig, getEffectiveSplInputs: app?.getEffectiveSplInputs,
      roomElements: app?.roomElements, enableFrontWides: app?.enableFrontWides,
      screen: app?.screen, screenFrontPlaneM: app?.screenFrontPlaneM,
    });
    last.current = { previous, key, result };
    return result;
  }, []);
}