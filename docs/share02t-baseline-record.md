# SHARE-02T baseline record

## Delayed ADI autosave assertion (pre-existing, intermittent)

Test: `test/share02-editing-control-integration.test.mjs`, "delayed ADI autosave, occupied publication, exact cold read and renewed editing".
Failure: `TypeError: Cannot read properties of null (reading 'saved')`.

Ten consecutive runs of that file each, same machine, 2026-12-08:

| Code | Failures |
| --- | --- |
| 2c8b7e1f6 (before the revocation correction) | 3/10 |
| 4e30bed11 (revocation correction only) | 2/10 |
| 2c1c2053c plus shared proposal issuance | 3/10 |

The failure rate is the same before and after both corrections, so it is an
intermittent timing defect in the delayed-autosave path and is not caused by
either change. It has not been fixed here and is left for independent investigation.

## Backend compile checks

`projectSharePilot`, `readSharedProposalDocument`, `readIssuedProjectDocuments`
and `manageMonitoredOperation` each load and return structured responses when
invoked (403, 404, 404, 400), with no error logs.
