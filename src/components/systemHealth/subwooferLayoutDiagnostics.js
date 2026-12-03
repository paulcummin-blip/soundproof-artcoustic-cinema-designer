import { reportClientFailure } from './clientExperienceMonitor.js';

const enabledInstances = (instances = []) => instances.filter(instance => instance && instance.enabled !== false);
const validPosition = instance => Number.isFinite(instance.position?.x) && Number.isFinite(instance.position?.y);

export function inspectLayoutApplication(expectedCount, generated, committed, failure = null) {
  const expected = enabledInstances(generated);
  const actual = enabledInstances(committed);
  const positionsGenerated = expected.length === expectedCount && expected.every(validPosition);
  const expectedById = new Map(expected.filter(validPosition).map(instance => [instance.id, instance]));
  const actualAppliedCount = actual.filter(candidate => {
    const target = expectedById.get(candidate.id);
    return target && candidate.position?.x === target.position.x && candidate.position?.y === target.position.y;
  }).length;
  const positionsApplied = positionsGenerated && actual.length === expectedCount && actualAppliedCount === expectedCount;
  return {
    expectedCount,
    actualAppliedCount,
    enabledCountInDesign: actual.length,
    positionsGenerated,
    positionsApplied,
    outcome: failure || (positionsApplied ? 'applied_in_memory' : 'design_state_mismatch'),
    persistence: 'not_verified',
  };
}

export function recordSubwooferLayoutOutcome(scope, result, error) {
  const { projectId, versionId, layout, product } = scope;
  if (!projectId || !versionId || result.expectedCount <= 0) return;
  const detail = [
    `layout=${layout}`, `product=${product}`, `expected_count=${result.expectedCount}`,
    `actual_applied_count=${result.actualAppliedCount}`, `enabled_count_in_design=${result.enabledCountInDesign}`,
    `positions_generated=${result.positionsGenerated}`, `positions_applied=${result.positionsApplied}`,
    `outcome=${result.outcome}`, `persistence=${result.persistence}`,
    error?.message ? `error=${error.message}` : '',
  ].join(' ');
  if (result.outcome === 'applied_in_memory') {
    console.debug('[System Health] Subwoofer layout', { projectId, versionId, detail });
    return;
  }
  reportClientFailure({
    code: 'SUBWOOFER_LAYOUT_APPLICATION_FAILED',
    operation: 'subwoofer-layout-apply',
    projectId,
    versionId,
    detail,
    error,
  });
}
