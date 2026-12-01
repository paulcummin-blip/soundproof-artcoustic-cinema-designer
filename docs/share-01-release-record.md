# SHARE-01 — Release Record & Rollback

**Restricted project-sharing pilot.** Single disposable grant, two existing
authorised participants, read-only shared view of one project version.

## Enablement mechanism

The pilot master switch is the boolean `SystemConfig.share_pilot_enabled`,
defaulting to `false`. It is read server-side from the singleton on every
pilot request by `base44/shared/pilotShareFlag.js → readSharePilotEnabled`
and passed into the handler as `enabled`. The handler returns its existing
`PILOT_DISABLED` (404) response when `enabled !== true`, before any
participant, account, project, version, grant-generation or service-role
check runs.

This replaces the `SOUND_PROOF_SHARE_PILOT_ENABLED` environment variable,
which required environment propagation and republication to change.

### Fail-closed behaviour
- No SystemConfig record → disabled.
- Record present, field missing → disabled.
- Field `false` → disabled.
- Field not strictly `true` → disabled.
- Any retrieval error (caught) → disabled.
- Field `true` → enabled, subject to all existing handler restrictions.

### Control surface
- Written only by a master admin through `manageSharePilotFlag`.
- Surfaced in the Admin Dashboard ("Controlled tools") via `SharePilotFlagCard`.
- RLS on SystemConfig is admin-only; the function additionally enforces master
  admin. No dealer, client or account admin can read or change it.

## What did not change
- `ProjectSharePilotGrant` entity permissions (`__SHARE_PILOT_SERVICE_ONLY__`).
- Handler participant, account, project, version, grant-generation, service-role
  and read-only restrictions (`base44/functions/projectSharePilot/handler.js`).
- All authentication and commercial rules.
- ACCESS-05 correction (unchanged).

## Rollback procedure
1. Open the Admin Dashboard → "Controlled tools" → SHARE-01 project-sharing pilot.
2. Press **Switch off**. `share_pilot_enabled` becomes `false`.
3. Every subsequent pilot request is denied immediately. No republication
   required, because the handler reads the live record on each request.
4. (Optional) Revert the code: restore `SOUND_PROOF_SHARE_PILOT_ENABLED` in
   `entry.ts`. Not required for disabling the pilot in production.

To re-enable: press **Switch on** in the same card.

## Acceptance
- `test/share-pilot-enablement.test.mjs` — fail-closed resolver behaviour
  (missing / false / missing field / non-true / read error / true).

## Participants (unchanged, immutable)
Owner and recipient identities are bound in the handler; the master switch
does not alter them.

## Release
Initial state: `share_pilot_enabled = false` (pilot disabled at publish).
After publication, verify the disabled response, then switch on via the
authorised configuration mechanism.
