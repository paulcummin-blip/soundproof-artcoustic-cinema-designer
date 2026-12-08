# Step 5: document generation and issuance (record)

Scope: Technical Report, Speaker Design, Client Proposal and Project Library issuance. Page capture, PDF quality, document content, report styling and engineering calculations are untouched. Steps 1 to 4 are preserved. Nothing is published and no Production data was changed.

## Rule

Same as Step 4: an authoritative acknowledgement settles a successful write; extra verification is kept only where the outcome is genuinely uncertain (a retry, a reload, a lost response, a recovered storage reference).

## Unnecessary operations eliminated

| # | Operation removed from the successful path | Why it proved nothing |
| --- | --- | --- |
| 1 | Full PDF download from storage and two SHA-256 digests of it, after every upload | The receipt upload hashes the bytes on the server before storing and stores a receipt with that digest and size; a direct upload returns an acknowledged reference. |
| 2 | Search for an existing asset record before creating a fresh one | The file reference belongs to an upload made seconds earlier; no record can carry it. The server's atomic claim, not this search, prevents a duplicate. |
| 3 | `report_record_status` call before the first record write | No record save had started. |
| 4 | `report_upload_status` call before the first upload preparation | An attempt that never started an upload has no earlier receipt. Prepare is idempotent and returns any existing receipt for the same PDF. |
| 5 | `report_upload_status` (and recover) call before each record call | This attempt's own upload had just returned a stored receipt matching the PDF. The server still refuses a record whose file is not that stored receipt. |
| 6 | Server search for an existing record before the first `report_record_put` | No claim exists yet. |
| 7 | Server and client readback after a record create | The create returns the record. It settles the write when it carries exactly the intended row. An absent or different response is still read back. |
| 8 | Admission, pending operation, settlement and readback of a collaborator's issued-document row | The row is an append-only Project Library record of a PDF already stored. It needs the live lease, not design authority. |
| 9 | Speaker Design project and version reads (a backend call for a collaborator, two reads for an owner) | They only supplied names the export already carries. They are read when something is missing. |
| 10 | Shared-only serialisation of the Technical Report and Speaker Design | It existed only because both wrote through the single pending operation. Owner and collaborator now run the same workflow. |

A clean owner issuance is now exactly three server calls: prepare, upload, record write (was status, prepare, upload, record status, upload status, record write, plus a record search before and after and a full download).

## Independent document operations no longer block design or ADI saves

An issued-document row no longer occupies the grant's single pending slot. A design or ADI save in flight does not refuse a document record, and a document record does not refuse a design or ADI save. ReportSnapshot and Proposal writes still take the admitted path.

## Kept unchanged

- Live editing lease on every collaborator record write, checked before and again immediately before the write. Wrong session, wrong fence, expiry and revocation write nothing.
- Current publication fingerprint, unchanged-design and Design Context revision checks.
- Engineering publication verification, proposal validation and per-section approvals, snapshot and proposal admissions.
- Duplicate prevention: atomic operation claims, one upload per operation, one record per claim, record found by file reference on every retry.
- Originating dealer ownership: the record carries the project's account, never the collaborator's. Files stay private; Open and Download sign a short-lived URL.
- Every retry, reload and recovered reference still reconciles the receipt, verifies the stored file and reads the record.

## Ready, not Failed

The document status gave an earlier attempt's error priority over a stored matching document, so an issued Speaker Design could read Failed. A stored export matching the current design now reads Ready. The error shows only while no matching stored document exists. Two causes of a false failure after a successful issue are also gone: a failed confirming download and a failed confirming readback.

## Progress and recovery

The existing stage list and Retry storage action are unchanged. While the PDF is being saved, the screen now says that a large report can take a minute or more, to keep the page open, and that Retry storage resumes without creating a duplicate.

## The 47 to 60 second gap between upload preparation and storage claim

Not established, and no processing step in the gap can account for it. Between the prepare response and the claim there is: sending the PDF in the request body, the platform parsing the multipart body, sign-in, four small reads, and one digest of the received bytes. Everything except the body transfer and parse is milliseconds. The PDF was also crossing the network three times (to the function, to storage, and back down for verification); the third is removed above.

Retained as a focused measurement for hosted testing, with no behaviour change:

- Server: the claim now records `report_upload.received_at` (when the handler began) and logs `[ReportUpload] claimed` with `bytes`, `prepared_to_received_ms` (client work plus body transfer and parse) and `received_to_claimed_ms` (the handler's own work). If the first is large and the second is small, the delay is transfer, and the fix is to upload directly to storage and register the receipt with the existing recover action.
- Browser: the export timing record now includes `upload_bytes` beside `upload_ms`.

`received_at` is stored without a schema declaration (conditional updates take no schema validation), so no entity change was made.

## Tests

- New: `test/share-step5-document-issuance.test.mjs` (8): clean issuance is exactly prepare, upload, record write; unacknowledged create read back once and never written twice; a lost upload response still reconciles and verifies; collaborator record written during a pending design save with no grant write; lease, session, fence, expiry and revocation refused; changed design and different publication refused; lost create response recovered by operation id; stored document Ready over an earlier error.
- Updated: `test/issued-export-recovery.test.mjs`. The fresh path asserts no confirming reads. A new case and the unreadable-file case use a retried reference, which still verifies.
- Unchanged and passing: report-storage-pending, report-storage-finalization, report-upload-receipt, share02t-shared-proposal-issuance, report-export-stage, document-verification-recovery, share02-editing-control-integration, share02k, share02s, share-step1 to step4, speaker-design-lifecycle-corrections, proposal-export-identity, proposal-export-only-action, project-assets-refresh, project-assets-identity.

Pre-existing failures, identical before and after: `speaker-design-issued-document` (filename), `holborn-document-workflow` (stale proposal), `technical-report-workflow-completion`, `technical-report-runtime-unblock`, `technical-report-create-current-evidence`, `technical-report-project-authority`, and `durable-bass-persistence` under the plain runner.
