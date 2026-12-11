// primaryLedLiveInputs.js
// ---------------------------------------------------------------------------
// Freeze ONE run of the Primary-led commissioned recommendation from the live
// design (handover section 2, step 1).
//
// Pure. It reads the design as the Room Designer holds it and returns the run
// context consumed by the validated commissioning modules, or the reason the
// run cannot be constructed. It evaluates nothing.
//
// Frozen for the run: room, RSP (actual coordinates), occupied seats with their
// resolved priority, the ACTIVE subwoofer inventory (source id, model,
// front/rear group, orientation, bottom height), the actual LCR sources, the
// crossover normalised against those speakers' limits, the amplifier power, the
// requested operating target and the room physics.
//
// Baseline tuning: the engine's auto-align vector. A verified effective vector
// is not bound here (see `savedEffectiveTuning`), so no `saved` recipe is
// produced in the application until a verified effective vector is supplied.
// ---------------------------------------------------------------------------

import { buildLcrIntegrationSources } from "@/components/room/bass/lcrIntegrationSources";
import {
  resolveSharedCrossoverLimits,
  normaliseCrossoverConfig,
  DEFAULT_MODEL_CROSSOVER_LIMITS,
} from "@/components/room/bass/crossoverAuthority";
import { deriveRequestedCalibrationConfig } from "@/components/room/bass/requestedCalibrationConfig";
import { MODELS, normaliseModelKey } from "@/components/models/speakers/registry";
import { freezeOccupiedSeats } from "./occupiedSeatAssessment";
import { alternateCrossover } from "./primaryLedRecipes";
import { PRIMARY } from "@/components/utils/seatPriorityAuthority";

const isFinitePositive = (value) => Number.isFinite(Number(value)) && Number(value) > 0;
const fail = (reason) => ({ ok: false, reason });

// The same transition frequency and usable-LF inputs the Stage 2 hook gives the
// requested-calibration authority, so the operating target is identical.
const transitionHzOf = (roomDims) => {
  const volume = Number(roomDims.widthM) * Number(roomDims.lengthM) * Number(roomDims.heightM);
  return volume > 0 ? 2000 * Math.sqrt(0.4 / volume) : 120;
};
const usableLfHzOf = (modelKey) =>
  MODELS.find((model) => model.key === normaliseModelKey(modelKey))?.approvedUsableLfHzMinus6dB ?? null;

/** Active inventory in the design's saved instance order. */
export function buildActiveInventory({ subwooferInstances, frontSubsCfg, rearSubsCfg, roomDims }) {
  const length = Number(roomDims?.lengthM);
  return (Array.isArray(subwooferInstances) ? subwooferInstances : [])
    .filter((instance) => instance && instance.enabled !== false && instance.model)
    .map((instance, index) => {
      const y = Number(instance.position?.y);
      const group = instance.legacyGroup === "front" || instance.legacyGroup === "rear"
        ? instance.legacyGroup
        : (Number.isFinite(y) && Number.isFinite(length) && y > length / 2 ? "rear" : "front");
      const cfg = group === "front" ? frontSubsCfg : rearSubsCfg;
      const bottom = Number.isFinite(Number(instance.bottomHeightM))
        ? Number(instance.bottomHeightM)
        : (Number.isFinite(Number(cfg?.bottomHeightM)) ? Number(cfg.bottomHeightM) : 0);
      return {
        id: String(instance.id || `sub-${index + 1}`),
        model: instance.model,
        group,
        orientation: cfg?.orientation ?? instance.orientation ?? null,
        bottomHeightM: bottom,
      };
    });
}

/**
 * @param {object} p live design context
 * @returns {{ok:true, inputs:object}|{ok:false, reason:string}}
 */
export function buildPrimaryLedInputs({
  appState, roomDims, rspPosition, seatingPositions, frontSubsCfg, rearSubsCfg,
  subwooferInstances, amplifierPowerPerSubW, physics,
}) {
  if (!isFinitePositive(roomDims?.widthM) || !isFinitePositive(roomDims?.lengthM) || !isFinitePositive(roomDims?.heightM)) {
    return fail("room-dimensions-unavailable");
  }
  if (!Number.isFinite(Number(rspPosition?.x)) || !Number.isFinite(Number(rspPosition?.y))) return fail("rsp-unavailable");

  const seats = freezeOccupiedSeats(seatingPositions);
  if (!seats.length) return fail("no-occupied-seats");
  if (!seats.some((seat) => seat.priority === PRIMARY)) return fail("no-primary-seat");

  const inventory = buildActiveInventory({ subwooferInstances, frontSubsCfg, rearSubsCfg, roomDims });
  if (!inventory.length) return fail("no-active-subwoofers");
  const models = new Set(inventory.map((item) => normaliseModelKey(item.model)));
  if (models.size !== 1) return fail("mixed-subwoofer-models");

  const speakerSources = buildLcrIntegrationSources(appState?.speakerSystem?.placedSpeakers);
  if (!speakerSources.length) return fail("no-lcr-sources");
  const limits = resolveSharedCrossoverLimits(speakerSources.map((source) => source.modelKey)) || { ...DEFAULT_MODEL_CROSSOVER_LIMITS };
  const nominal = normaliseCrossoverConfig(appState?.splConfig?.crossover, limits);

  const requested = deriveRequestedCalibrationConfig({
    splConfig: appState?.splConfig,
    optimisationTransitionHz: transitionHzOf(roomDims),
    designEqSystemLimits: { usableLfHz: usableLfHzOf(inventory[0].model) },
  });
  if (!requested.p14TargetBasis || !requested.requestedLevel || !Number.isFinite(requested.selectedP14TargetDb)) {
    return fail("p14-target-unselected");
  }

  const obstructions = (Array.isArray(appState?.roomElements) ? appState.roomElements : [])
    .filter((element) => element && typeof element === "object");

  return {
    ok: true,
    inputs: {
      roomDims: { widthM: Number(roomDims.widthM), lengthM: Number(roomDims.lengthM), heightM: Number(roomDims.heightM) },
      inventory,
      obstructions,
      quantity: inventory.length,
      run: {
        roomDims,
        rspPosition,
        seatingPositions,
        seats,
        amplifierPowerPerSubW,
        integration: {
          speakerSources,
          crossover: nominal,
          alternateCrossover: alternateCrossover(nominal, limits),
          physics,
        },
        // No verified effective vector is bound in the application yet.
        savedEffectiveTuning: null,
        operating: {
          p14TargetBasis: requested.p14TargetBasis,
          p14TargetLevel: requested.requestedLevel,
          p14TargetDb: requested.selectedP14TargetDb,
          p18TargetBasis: requested.p18TargetBasis || "minimum",
        },
        correctabilityAssessment: null,
        probeDelayMs: 0,
      },
    },
  };
}