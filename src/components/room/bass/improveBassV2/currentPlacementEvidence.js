// Preserve the canonical placement evaluator's terminal verdict at the V2 handoff.
// No geometry is reinterpreted and no acoustic evidence is manufactured here.
export function currentPlacementFailure(rawTransfer) {
  if (rawTransfer?.physicalRejection?.passed !== false) return null;
  const rejection = rawTransfer.physicalRejection;
  const reason = (rejection.violations || []).filter(Boolean).join(", ")
    || rejection.reason || "cabinet-boundary-violation";
  return {
    status: "error",
    code: "CURRENT_PLACEMENT_REJECTED",
    error: `Current subwoofer placement was rejected (${reason}). Check the saved subwoofer positions and room dimensions before re-testing.`,
    physicalRejection: rejection,
  };
}

// Compare the ordered physical sources used by the worker, not the finalist's
// normalized wall references. A cache miss re-enters canonical evaluation.
export function findCurrentRawTransfer(transfers, expectedSources, product) {
  if (!expectedSources?.length) return null;
  for (const transfer of transfers.values()) {
    if (transfer?.selectedProduct !== product ||
        transfer.sources?.length !== expectedSources.length ||
        !transfer.perSourcePerSeatComplexTransfers?.length) continue;
    if (expectedSources.every((expected, index) => {
      const actual = transfer.sources[index];
      return actual?.id === expected.id &&
        actual.modelKey === expected.modelKey &&
        actual.orientation === expected.orientation &&
        actual.subwooferAmplifierPowerW === expected.subwooferAmplifierPowerW &&
        ['x', 'y', 'z'].every(axis => Number.isFinite(actual[axis]) &&
          Number.isFinite(expected[axis]) && Math.abs(actual[axis] - expected[axis]) <= 1e-6);
    })) return transfer;
  }
  return null;
}
