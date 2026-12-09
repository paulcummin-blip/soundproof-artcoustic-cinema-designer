// planBinding.js
// ---------------------------------------------------------------------------
// Binds a completed ADI plan to the engineering-input identity it was validated
// against, and decides at the outgoing-payload boundary whether that plan may be
// attached. Pure bookkeeping on the autosave bucket: no calculation, no writes.
//
//   bucket.planBinding  { sig, identity }  identity the run validated
//   bucket.persistedPlan                   last plan known to be stored
//
// The binding is taken when the optimiser writes the plan (completion, validated
// auto-apply result, lever apply/undo) and never again for failure notes, retry
// recovery or lever-decision edits, so an engineering edit made after completion
// can never become the plan's identity.
// ---------------------------------------------------------------------------

const stable = value => JSON.stringify(sort(value));
function sort(value) {
  if (Array.isArray(value)) return value.map(sort);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(k => [k, sort(value[k])]));
  return value;
}

/** What makes a plan a new validated result: its run, its resulting design and its applied levers. */
export function planBindingSig(plan) {
  if (!plan?.run?.runId) return null;
  return [plan.run.runId, plan.designFingerprint || "", stable(plan.appliedLeverRecords || [])].join("|");
}

/** Called on every plan-store change. Binds only a plan result not yet bound. */
export function observePlanBinding(bucket, plan, liveIdentity) {
  if (!bucket) return;
  const sig = planBindingSig(plan);
  if (!sig || bucket.planBinding?.sig === sig) return;
  bucket.planBinding = { sig, identity: liveIdentity || null };
}

/** A plan restored from storage is bound to the stored design it came with. */
export function bindPersistedPlan(bucket, plan, storedIdentity) {
  if (!bucket) return;
  bucket.persistedPlan = plan || null;
  const sig = planBindingSig(plan);
  bucket.planBinding = sig ? { sig, identity: storedIdentity || null } : null;
}

export function readBoundPlanIdentity(bucket, plan) {
  const sig = planBindingSig(plan);
  const binding = bucket?.planBinding;
  return sig && binding?.sig === sig ? binding.identity || null : null;
}

export function planMatchesIdentity(bucket, plan, identity) {
  const bound = readBoundPlanIdentity(bucket, plan);
  return !!bound && bound === identity;
}

/**
 * The plan that may ride on an outgoing design payload. A plan not bound to the
 * payload's engineering inputs is withheld; the previously stored plan stays.
 */
export function selectOutgoingPlan(bucket, plan, outgoingIdentity) {
  if (!plan || !plan.run?.runId) return plan ?? null;
  if (planMatchesIdentity(bucket, plan, outgoingIdentity)) return plan;
  return bucket?.persistedPlan ?? null;
}