# Step 3: replaceable cache writes (record)

Scope: Stage 1 and Stage 2 placement caches only. Document issuance, publication and Step 4 are untouched.

## Behaviour now

A placement-cache write is one conditional write.

- Project authority (owner or stored grant) is checked as before.
- On a controlled project the live lease (session + fence + unexpired holder + active grant) is checked at the start and **again immediately before the row is mutated**, after any evidence upload. Handover, expiry or revocation during the upload therefore refuses the write; an orphaned evidence file is never referenced.
- A controlled-project `update` replaces a row only if the row is unchanged since it was read (`CACHE_SUPERSEDED` otherwise), so newer evidence written by another session is kept.
- `update_many` keeps the caller's own predicate (record id, fingerprint, current bucket), so a superseded fingerprint matches nothing.
- Ordinary dealer-owned projects are unchanged (no lease check, no row-unchanged check).

## Operations eliminated for placement caches

Admit, pending operation, readback, settle, acceptance stamp (except the evidence-file binding `cache_op_id`/`cache_accepted_op_id` written in the same write), pending-grant lookup on cache reads, per-write success monitoring record, per-write quarantine. Only a failed write records one bounded System Health entry.

## Kept

- Full admission, readback and settlement for completed bass evidence (`ProjectAnalysisCache`) and optimiser run history.
- Historical pending cache operations remain recoverable through the existing quarantine path; historical quarantine markers still bar their rows.

## Residual window (stated honestly)

The platform has no atomic compare-and-write across entities. Between the final lease check and the row mutation there is one database call. A cache row written in that window is still a self-consistent, fingerprint-keyed, replaceable cache and is validated by fingerprint on read; it can never become authoritative evidence.

## Tests

- New: `test/share-step3-cache-write-simplification.test.mjs` (stale session, expiry, handover, revocation, loss of authority during evidence upload, superseded row, guarded update_many, authoritative writes still admitted, historical pending recovery).
- Updated earlier in Step 3 to assert the simpler behaviour: share02q3, share02q4a, share02r2, share02r3, adi-storage01.

## Unrelated failures (not caused by Step 3)

- `test/stage1-dispatch-reuse.test.mjs` (7 failing cases): stubs the persistence module and does not import the server persistence code.
- `test/stage2-empty-queue-and-three-sub-handoff.test.mjs`: module-format error (`require` with top-level `await`).
- `src/test/*` suites in the sweep: runner/environment errors (every case fails at load).
- Many `test/adi-*`, `test/proposal-*`, `test/stage11*` and similar suites fail at load in this runner; none import the changed modules.
