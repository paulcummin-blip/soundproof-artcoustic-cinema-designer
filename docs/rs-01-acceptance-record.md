# RS-01 Acceptance Record

**Status:** Hosted reconciliation and conditional lock-release acceptance — accepted within its tested scope.
**Date:** 2026-11-28
**Commercial release gate:** CLOSED (unchanged).
**Turnover scheduler:** INACTIVE (unchanged).
**Automatic hosted transaction resumption:** validated through simulations only.

---

## 1. Hosted Recovery Acceptance (Tested Scope)

The hosted Test Data recovery inspection and conditional lock-release test is accepted.
What was validated, using isolated Test Data records under a Master Admin identity:

- `reconcileProjectCreation` read-only inspection of a synthetic
  `ProjectCreationReceipt` at stage `PROJECT_CREATED`, reporting real
  `Project` / `CapacityLedger` / `PromotionUsage` existence.
- Conditional force-release of a held per-account creation lock
  (`force_release_lock: true`), clearing the exact held token on the
  Account and confirming the released state on a subsequent read.
- No activation ledger and no promotion usage were created during the test.

### Limitation explicitly retained

Automatic hosted transaction resumption (the `reconcilePendingReceipt`
path that completes a missing ledger or usage row and re-marks the receipt
`COMPLETED`) has only been validated through simulations (the offline test
suite) and through inspection of the source. The live hosted path was not
exercised end-to-end because the commercial release gate is closed and
`createProfessionalProject` exits before the recovery path is reached in
both Production and Test Data.

---

## 2. ProjectVersion Initialisation — Explanation Recorded

During the hosted recovery test, the synthetic Test Project's
`active_version_id` changed from blank to a generated version id, and its
`updated_date` advanced. The `ProjectCreationReceipt` remained unchanged and
no activation ledger or promotion usage appeared.

**Cause:** Normal automatic ProjectVersion initialisation, not a write by
`reconcileProjectCreation`.

Evidence from source:

- `reconcileProjectCreation` (`base44/functions/reconcileProjectCreation/entry.ts`)
  reads the Project, ledger and usage state, and its only optional write is
  a conditional clear of the Account creation lock. It does not create a
  ProjectVersion or set `Project.active_version_id`.
- `migrateProjectVersions` (`base44/functions/migrateProjectVersions/entry.ts`)
  creates a V1 ProjectVersion for any project without `active_version_id`,
  links it by updating `Project.active_version_id`, and that Project update
  advances `updated_date`.
- The lazy migration is invoked from the frontend on project load
  (`src/components/hooks/useProjectLoader.jsx`) and on the Projects page
  batch load (`src/components/versions/useProjectVersionsBatched.js`).
- No Project-triggered entity workflow was found in `base44/workflows/`.

### Remaining provenance limitation

The available function logs for the test window show three successful
`reconcileProjectCreation` calls (22:44:18, 22:44:27, 22:44:38 UTC,
28 November 2026) but contain only HTTP status lines, so they cannot prove
which caller initiated the version migration. No `migrateProjectVersions`
or `createProfessionalProject` log lines were returned for the queried
window. The source supports normal initialisation as the explanation, but
the logs alone do not confirm the exact initiating invocation. A fully
clean provenance check would repeat the recovery inspection with a Test
Data Project that already has a valid `active_version_id`; that repeat is
not required for this acceptance and is not to be performed now.

---

## 3. Custom Install - 93 Activation

Normal Custom Install - 93 Sound Proof access activation is approved to
proceed while the commercial release gate stays closed.

Rationale from source:

- `manageSoundProofAccess` exempts Custom Install - 93 from the RS-01
  dual-approval requirement (it is not an "ordinary Richer Sounds store")
  and does not consult the `rsCommercialReleaseOpen` flag. Activation,
  restore and reconcile therefore do not require RS commercial release.
- RS commercial actions (`manageRicherSoundsApproval`,
  `transferRicherSoundsCredits`, `createProfessionalProject` for RS
  accounts, `syncUkTurnoverRewards`) remain blocked by the closed
  commercial gate and the inactive turnover scheduler.

Dean will complete activation using his own nominated identity.

---

## 4. Next Acceptance Milestone — Genuine Authenticated Session

After Dean's first genuine login, verify against his authenticated session:

1. Restricted Richer Sounds Admin Centre access (93 admin route reachable,
   no broader admin surface).
2. Shared account information and approval statuses visible to Dean.
3. Correct central capacity information for Custom Install - 93.
4. Denial of access to other stores' private projects and documents.
5. Denial of unrelated dealer accounts and Master Admin functionality.
6. Effective restriction of commercial mutations (RS approval, credit
   transfer, project creation, turnover sync all still closed).

The next acceptance milestone is Dean's genuine authenticated session.
Until then: no manual activation, no further implementation, no
publication, no gate opening.
