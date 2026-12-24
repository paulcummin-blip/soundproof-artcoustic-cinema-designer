# HEALTH-23 | Cable Smart · Leigh · Level 2 design
24 December 2026, UTC. Preview Test Data only. No publication or live project writes.
Restore point 6b2d1f6b2026f403d1e5115d at 4d3e859f327c5ba712609a92c42e37cf3836b61f. Production code inspected at d3227d2be2575db36100a36b3fd5b7c8a241d62b. Application changes tested at dd54b2a48552b0519cec24cb4372f4ab01ff39f1.

## TEST — Reopen the active version
**EXPECTED** The dealer can open existing files and create replacements once the saved engineering has been verified.
**ACTUAL** Preview project 6b2c6dab3629e02b9abacbbc, version 6b2c6da93629e02b9abacb21. The result selection failed on the cache account at 14:13:58. Project, version, selection, design and publication evidence otherwise agreed. The reports only offered Open. Client Proposal had no action.
**DELTA** A different owner was presented as a version mismatch. Reopening could not repair that.
**SEVERITY** High for an affected dealer. No design loss demonstrated.
**CONFIRMED ROOT CAUSE** Test cache 6b2c6dad3629e02b9abacc08 named account 6b2c6dab3629e02b9abacbbd instead of 6b2c6dab3629e02b9abacbc6. The process that assigned it was not established. Other copied assets and the other version also showed ownership discrepancies. No general migration was run.
**CORRECTION** Preserve the refusal, distinguish account conflict and give a support action. Explain paused creation. Allow explicit Speaker Design regeneration when verified, retaining automatic reuse.
**VERIFICATION** A temporary master-only tool checked the exact copied identities, timestamp, engineering and selection, conditionally aligned this one account, then compared the remaining fields. Performance Current returned. Speaker Design stored at 14:18 with original retained.
**OUTSTANDING RISK** The other version and unrelated assets were not repaired. Test copies can still arrive inconsistent.
**NEXT TEST** Check the next Test Data refresh for cross-record consistency before relying on copied results.

## TEST — Generate a new Technical Report
**EXPECTED** Refresh stale report evidence from verified saved engineering before writing.
**ACTUAL** At 14:19 the writer rejected the copied stale snapshot 6b2c6da93629e02b9abacb25. With the refresh enabled, the save gate then found a matching bass pointer and valid in-memory result, but zero matching complete cache rows. The one copied row was marked uncalculated.
**DELTA** Matching fingerprints concealed a stale status. The copied bass status independently prevented a save.
**SEVERITY** High for regeneration.
**CONFIRMED ROOT CAUSE** The explicit update used derived freshness while the writer also required stored current status. The bass gate correctly refused incomplete metadata.
**CORRECTION** Check stored stale status on explicit updates and wait for a confirmed refresh before writing or exporting. The test cache alone was reconciled after checking version, publication, current bass fingerprint, completed result and retained evidence. Readback compared all fields apart from the corrected status and update timestamp. Both temporary tools and diagnostics were removed. No calculated value was edited. The normal snapshot save uses the parent project account.
**VERIFICATION** The first draft failed the unsupported change-claim check at 14:30:43. One supported retry passed at 14:31:39. New designed PDF opened with 44 pages, Leigh, Level 2 design and 24 December on the cover. Library at 14:32 showed nine assets including both original PDFs. No extra automatic Speaker Design.
**OUTSTANDING RISK** First-pass writing can fail. No validation bypass. No page-by-page editorial or acoustic acceptance implied.
**NEXT TEST** Exercise a stale snapshot with a current, unmodified cache in a separate dealer session.

## TEST — Production exposure
**EXPECTED** Same project, version, account, published design and document evidence.
**ACTUAL** Read-only. Project 6b2a78b894cc355226573672, version 6b2aa4801129821ed5595f86, cache 6b2aa49867b41eed8d91f7b5 complete, snapshot 6b2aa89e621b7fae60af7989 current. Version last saved 22 December 16:40:58. Engineering eng:v1:bb38781c74781276. Technical Report 6b2be0020f9f66ab2c25d64b and Speaker Design 6b2bdfe2e1f7af37fd812ca9 remain the two 23 December exports.
**DELTA** Production contains the affected logic. Leigh's returned live records do not exhibit the copied inconsistencies.
**SEVERITY** Potential dealer blocker, no confirmed live Leigh incident.
**CONFIRMED ROOT CAUSE** No Production data fault established. No evidence the designer moved anything.
**CORRECTION** None in Production.
**VERIFICATION** Of 240 returned caches, 112 linked to both returned project and version. All 75 with three populated account IDs matched. 37 lacked cache account IDs and 128 could not be fully joined. All 81 returned snapshots were current. Of 89 cache rows with a pointer and linked published version, 15 had stale metadata. Those rows alone do not prove an affected active design.
**OUTSTANDING RISK** No Production browser generation or exhaustive account clearance.
**NEXT TEST** Check any reported live occurrence against its exact active version and current cache before considering repair.

## TEST — Client Proposal and final reopen
**EXPECTED** Recognise both current documents, use the saved brief and save a reviewable proposal without sending it.
**ACTUAL** The copy had no previous proposal. Created System Design Summary 6b2d2d46fb2d6e9debda74c5 using the saved brief. Review & Edit opened, Final review reported 11 pages. Used Approve & save PDF solely in Test Data. The app verified the library copy and showed Saved at 14:35.
**DELTA** First creation and availability of Create New confirmed. A second proposal was not issued. Five uploaded images were counted by the project but no images appeared in the editor tray.
**SEVERITY** Document creation passed. Image selection remains a separate usability issue.
**CONFIRMED ROOT CAUSE** The blocked document actions followed verification failure. Why the editor offered zero usable photographs is unconfirmed. Four copied image account mismatches alone do not explain the entire tray.
**CORRECTION** No asset changes. No client contact.
**VERIFICATION** From Projects reopened the active version and refreshed Preview. Performance Current, 3 of 3 created, 10 assets versus 7 before. Open, Download PDF and Create New for each. No separate download integrity or page-by-page image review.
**OUTSTANDING RISK** Master Admin session only. No independent dealer login, client delivery, Production generation or second proposal replacement test.
**NEXT TEST** Compare image eligibility and file access with the five scoped uploads. Preserve ownership checks.

## Regression evidence
48 of 49 focused checks passed. Four HEALTH-23 checks include one source wiring assertion. Coverage also included verification recovery, candidate verification, conflicting bass records, snapshot persistence, atomic writes, authority, canonical selection and Speaker Design reuse. In a temporary copy, Vitest test imports were mapped to node:test for three suites. E2 in report-canonical-selection failed identically on the starting revision. Its source assertion expects a technical snapshot where the reader selects a project snapshot. The Speaker Design reuse assertion was updated to require automatic reuse by default and allow explicit regeneration. The report and workflow bundles compiled with an explicit ReportPrintHeader.jsx alias to disambiguate similarly named files. Three warnings remained (two filename case warnings and a duplicate property). This was a targeted run, not a full app build. Code checkpoints do not restore Test Data.
