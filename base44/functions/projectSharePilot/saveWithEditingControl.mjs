// All adapters are server-side. writeConditionally must fence each write against
// the saved revision and exact project/account/version scope.
export async function saveWithEditingControl({
  grant, actor, session, fence, saveId, changes, revision,
}, { transition, prepare, writeConditionally, readGrant }) {
  // prepare validates the design-field allowlist and captures both before
  // revisions. Persist the plan with admission so interrupted writes can be
  // investigated without trusting the browser's copy of the payload.
  const plan = await prepare(grant, changes, revision);
  if (!plan) return { status: 'stale' };
  const request = { actor, session, fence, saveId };
  const admitted = await transition(grant, { ...request, action: 'admit', plan });
  if (admitted.status !== 'ok') return admitted;

  // An unsuccessful or uncertain operation leaves the admission in place.
  // A successful save stamps attribution with the version write itself.
  for (const write of plan.writes) {
    if (!await writeConditionally(write, admitted.grant.pending)) {
      return { status: 'recovery_required' };
    }
  }

  // A dealer may have revoked access while the admitted operation was settling.
  // Settlement must preserve the latest revocation state.
  const latest = await readGrant(grant.id);
  const result = await transition(latest, { ...request, action: 'settle' });
  return result.status === 'ok' ? { status: 'saved' } : { status: 'recovery_required' };
}
