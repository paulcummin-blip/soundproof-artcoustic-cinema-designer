# Step 4: save acknowledgement (record)

Scope: successful-save confirmation for engineering writes only. Document issuance, Step 5 and publication of the app are untouched.

## Rule

An acknowledgement settles a write only when it establishes the **exact intended saved result**, not merely a successful HTTP response. For a create or update the platform's returned record must be the targeted record (same id for an update), in the exact project/version scope, and must carry the planned fields with the planned digest. Anything less is read back exactly as before.

## Where reads were removed

- **Shared engineering writes** (completed bass evidence, run history): an exact returned record settles directly. Deletes, a bare count, a partial record, a different record, different content or a different scope are never acknowledged and keep the targeted readback. An unverifiable write stays admitted and pending (`WRITE_UNVERIFIED`) for recovery.
- **Completed bass save and recommendation save:** accept the exact returned record; an empty or partial response is read back once.
- **ADI plan save and electronic apply:** the version write's own acknowledgement is used; a lost or failed acknowledgement is read back, and electronic apply still reads back on its failure and rollback path.
- **Engineering publication:** the records returned by this request's own writes are audited first. If they show the complete intended publication (fingerprint, published_at, publication entry, and for a same-key compatibility write the exact provenance stamp and report snapshot) no further read is made. Otherwise the stored version and cache are read fresh and audited again, so a partial publication is never reported durable and a shared admitted save is not settled on it.

## Cleanup in this step

The `update_many` count acknowledgement was removed. `update_many` is only reachable for the replaceable Stage 1/2 placement caches, which since Step 3 take no pending operation, so the count was dead code, and a count is not proof of saved content.

## Safeguards verified unchanged

- A newer design change cannot be overwritten: completed-plan save still refuses a stale plan and checks design compatibility before any write (`plan-design-compatibility`, `completed-plan-save`).
- ADI results stay bound to their calculation inputs through the engineering-input identity check at the payload boundary (`plan-binding`, `hydrated-engineering-projection`, `landed-plan-recovery`).
- A superseded session never writes, and revoked, expired or handed-over authority is refused (`share02s`, `share-step3`, `share02-editing-control-integration`).

## Tests

- New: `test/share-step4-save-acknowledgement.test.mjs`. Exact-record acknowledgement settles with no confirming read; partial acknowledgement takes exactly one readback; a write that stored nothing stays unverified and pending; the owner takes the same path as a collaborator; deletes are always verified; a replaceable-cache conditional update leaves nothing pending and a superseded one changes nothing.
- The old `update_many` acknowledgement assertion was replaced (not removed) with the simplified behaviour above.
- Updated for the acknowledgement path: `completed-plan-save`, `durable-bass-persistence`, `combined-electronic-auto-apply`, `adi-calibration-handoff-parity` (recommendation retry), `plan-design-compatibility`.

## Unrelated test-environment failures (recorded separately, not caused by Step 4)

- `adi-arch01-recovery-identity`, `adi-arch01-release-blockers`: `vitest` is not installed (`ERR_MODULE_NOT_FOUND`).
- `adi-calibration-handoff-parity`, test "scoped bass flush completes before publication without flushing other versions": the test builds `bassAuthorityWriteQueue.js` through `new Function` with a fixed parameter list, so the file's `OUTCOME` import alias (and a shared-project helper reached from it) is undefined. Neither the source file nor that test case was changed in this step.
- `health13a-access-failure-handling` UI-mount tests: `react-router-dom` does not resolve in the test environment.
