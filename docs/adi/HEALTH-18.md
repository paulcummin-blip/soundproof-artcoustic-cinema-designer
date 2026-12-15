# HEALTH-18 · Shared editing continuity

## 15 December 2026 · 23:14 GMT · Updated acceptance decision

**HIGH · HOLD.** The authorised role test is now partially complete. See [Commercial-Register-HEALTH-18.md](./Commercial-Register-HEALTH-18.md) for Version 12, all measurements, receipt identities, SHA-256 values, screenshot links and the next tests. This entry supersedes the outstanding items below where results have changed.

- **TEST** · WebGL-capable Chromium on SHARE-01 Test Cinema, using Base44 Act as a user in separate contexts for the two authorised identities.
- **EXPECTED** · Three uninterrupted editing cycles, automatic recovery and matching downloads of three internally issued documents.
- **ACTUAL** · A 10-minute recipient session recovered after an interrupted renewal. The matched handler replay fell from 227 entity reads to 171 with 12 writes. The recipient saved both answers and fictional context. Both accounts downloaded identical new Technical Report and Speaker Design files. One registration each. No completed Client Proposal. No complete Test A cycle.
- **DELTA** · INC-261215-ZKZ19M left one verified empty proposal header despite monitoring claiming no commit. The legacy schema altered the submitted metadata. Reconstructing the exact submitted fields from stored evidence reproduced the original admission digest. Main now preserves those fields and tests the guarded recovery. After Main compiled, the hosted holder response still lacked the recovery protocol emitted by that source. An expired lease and pending proposal operation still block the fixture.
- **SEVERITY** · High. Do not publish. No live project, issued file or grant was manually changed.
- **NEXT TEST** · Establish the serving preview worker revision. Verify the original recipient's receipt, fresh lease, recovery of the same empty draft and internal proposal journey, then three uninterrupted handoffs.

Verified code checkpoint `6b21c949d9d700295b467f2f`, revision `c1f309e6b4ae60badb785bb06381083e2da39fc0`. A subsequent documentation-only checkpoint records this decision.

## Earlier investigation

15 December 2026 · Main only · **HOLD for commercial acceptance**

Preserved HEALTH-17 checkpoint `6b21a53f6d35837c4f14dcce`, PROPOSAL-04 and the existing Main follow-up `da873ba23a2b69eb88f09adf3e0e78872eb8fb64`. No publication. No external distribution or changes to the original Collaboration Test, dealer designs or accepted commercial cinemas and documents.

## TEST

The disposable SHARE-01 Test Cinema only. Separate backend replay, controlled interruptions and hosted use. Three full owner/recipient cycles, ten minutes of continued use, recovery and one shared set of issued documents are required.

## EXPECTED

Open in 3–5 s, switch promptly, preserve verified performance and unsaved work, release cleanly and recover without intervention where authority allows. No stale writes, work loss, duplicate issuance or unexplained reassessment.

## ACTUAL

### Investigation

- Monitoring and projectSharePilot logs show five upstream 429s returning 503 on 15 December GMT. Configuration at 20:35:31 (22 s hint, invocation `99e2b56ebee1441794b0e866472fc68b`) and 20:36:50 (4 s). Pair resolution at 20:35:54 (4 s), 20:36:55 (6 s, `fde3f297fa0643baa48b1ccc5aba9829`) and 20:37:02 (17 s). These included the two reported renewal failures. Repeated seat and project reads increased exposure. The logs do not establish which traffic originally exhausted the platform allowance.
- The 500s were on discoverDesignContextQuestions at 20:35:27 (`040156d251c241aea78e98419a9003ea`) and 20:36:41 (`dce3d48e4ea840778f557c281476739a`). The same endpoint also serves read-back. No failed saveDesignContext or saveSharedReportSnapshot invocation identified. There was no saved context row when checked. The old error handler lost the stage and exception. A failed discovery could present a save retry. The throwing dependency and whether either 500 followed an attempted mutation remain unresolved.
- Separate sharedEngineeringPersistence failures appeared at 20:35:22 (500) and 20:36:41 (503). System Health grouped three 500 and two 503 occurrences under that operation. A prior editing 403 and a narrative failure at 20:25:58 are separate. An earlier writer call reported writer_flag_off. None of these records proves an answer write failed.

### Matched backend replay

Run `bash test/health18-traffic.sh` from the repository root. Same fixture, real handlers with instrumented in-memory entity methods. Includes the configuration read. Excludes authentication, deferred monitoring, transport and work beyond the engineering authority lookup. Each operation returned 200. Peak simultaneous instrumented entity operations was two before and after. No change to the 12 writes.

| Operation | Sharing owner reads | Recipient reads | Writes per role |
|---|---:|---:|---:|
| Projects shared list | — | 35 → 33 | 0 |
| Designer status / shared open | 11 → 8 | 17 → 13 | 0 |
| Current holder | 13 → 9 | 13 → 9 | 0 |
| Acquire | 13 → 10 | 13 → 10 | 1 |
| Renewal | 12 → 9 | 12 → 9 | 1 |
| Save design | 17 → 14 | 17 → 14 | 3 |
| Engineering access | 16 → 10 | 16 → 12 | 0 |
| Release | 11 → 8 | 11 → 8 | 1 |
| Total | 93 → 68 | 134 → 108 | 6 |

227 → 176 reads across these 15 operations (22.5% fewer). Totals cover different entry operations for each role. They are not end-to-end latency comparisons. Ordinary unshared designs keep their direct save path. HEALTH-17 measured seven owned and four shared readiness requests in isolation. No new hosted unshared baseline.

### Corrections and safeguards

- Reuse a project row and membership reads within one scoped backend invocation. Validate caller, account, membership, recipient, owner, version and grant on each operation. Keep fresh conditional grant and saved revision checks. Combine identical pending engineering filters only in the current identity, project, version, query and authority scope. Invalidate on write and on scope change. Keep reassessment and publication checks.
- The generic 15 s queue ceiling could discard a 22 s hint even with time left on the lease. A renewal may wait within the verified deadline. Enforce one renewal episode and expire locally at the original deadline if unconfirmed. No speculative lease extension. Pause edits and prevent saves while verifying. Keep mounted Designer, report and proposal controls. Defer “Reconnecting…” for 1.2 s, offer “Try again” after bounded attempts only with valid time left. On resumption recheck project, version, load generation, session, fence and server revision before a pending design write. Denied, expired or changed control stops editing.
- Separate question retrieval, mutation and verification. Only reads receive a bounded automatic retry. Honour retry hints, prevent owner-probe throttling from starting additional share resolution and record only diagnostic stage/status. Keep the open dialog and scope the submitted retry draft to the tab, identity, project, version and both revisions. An interrupted acknowledgement requires matching read-back. No blind write replay. Shared updates check current control and conditionally match the persisted row. Conflicts stop. The extra idempotent acknowledgement covers an unchanged, already persisted submission.
- Report creation and Design Intent require fresh document editing fields on protected projects. Route cleanup waits for release before the next acquisition. Shared creation, paragraph edits, approval and issuance use the existing document authority and revision controls. This is code and test evidence only. Exact replay after a lost response during hosted issuance is outstanding. No change to ADI, RP22, acoustics or writing.

### Hosted Chrome

**B · Observed for approximately 11 minutes**, 21:33:12–21:44:12 GMT. Signed-in Base44 editor, existing Act as a user recipient. Instrumented Main `6b21b1acd1482d721048f88b`. No independent dealer login. Retained fence 19 and moved from grant revision 82 to 115 including acquire and release. Consistent with 31 renewals. Last observed holder cleared at 21:44:13.526 with no pending operation. Seven Primary seats, three then four. Seating, speakers, subwoofers, Bass Performance, Live RP22 and Documents & Assets visited. Reopened the section to Performance Current, Saved. No editing recovery or reassessment observed. No continuous typing or design mutation claimed.

- First Designer request sample at 19.968 s including the quiet period showed 36 calls, 4,565,290 transfer bytes and peak 13 concurrent. Complete route grouping through navigation showed 82 calls, 4,751,863 bytes, peak 13. 38 projectSharePilot, 12 getAccountAccessContext, six sharedEngineeringPersistence, four readPublishedEngineering, four ProposalAsset, three each User and ProjectAssetExport, two each BrandAsset, ProjectVersion and readIssuedProjectDocuments, and six other calls. A typical renewal added one request and 388 bytes. One document verification retry was deliberate. The older report remained unconfirmed.
- One HTTP error in that group. At 21:33:20 recordClientExperienceIncident returned 403, invocation `ba1ae6f13f30472c9d358561ca4f3bc7`. No pilot error or 429 recorded in this interval. No new IncidentOccurrence in the scoped window. A rejected monitoring call limits inferences from the incident list. No access policy relaxed.
- Visible Projects link to heading and Loading in 541 ms including automation. Loaded list observed by 4.27 s. 13 requests, 139,734 bytes, peak nine, no failures in that sample. A prior attempted interaction with the collapsed, offscreen link was excluded. Sampled section action plus automation and accessibility inspection took 486–614 ms. Neither measure is a browser paint benchmark.
- Resource Timing counted completed function and entity fetches in the embedded preview grouped by active route when observed. It excludes JS, assets and other SDK requests. Summary timers included 1.8 s quiet time. Preview, network, service and app time cannot be separated reliably from these records. No matching live pre-change trace or hosted per-entity counters. Temporary observer removed. A subsequent editor preview remained on its startup screen after a rebuild and reload. Keep startup delay separate from project-opening and server timings.

**A · 0/3** complete paired cycles. No owner session. Account switching requires explicit authority for Base44 impersonation. **C · Controlled** only. 248 automated test entries passed including the collaboration, renewal, recovery, report, approval, Richer Sounds and revocation suites. Ten account tests with an isolated runtime stub and 96 context checks via the project adapter passed separately. Stale account fixtures were reproduced on the baseline, then supplied verified logins and the existing ambiguous membership reason, with a separate unverified denial. Seven server entry points bundled. A controlled Chromium fixture using the application components retained paragraph text, blocked saves while paused and confirmed one simulated write after retry. Photograph position stayed at 27%. Screenshots in the commercial evidence. No real outage induced.

**D · Incomplete.** Cloud Chrome failed WebGL and WebGL2 checks. Three existing export records remained, the 10 December report and Speaker Design, and the 15 December Speaker Design at 20:25:58. No new issued document. The previous engineering identity is different from the current one. Do not substitute these files for the new matching set. No new shared proposal, approval, signed download or two-party checksum evidence.

## DELTA

The measured backend reduction and one sustained recipient session are established. Ordinary and shared opening times, full automatic save handoffs, live ADI workload, answer persistence, proposal and issuance traffic, two-party retrieval, duplicate prevention and change retention across full commercial journeys remain unverified. No inference of zero lost changes or duplicates from unexecuted tests.

## SEVERITY

**High · HOLD.** The user-facing disruption and unresolved document evidence remain release blockers. No publication.

## NEXT TEST

Open the compiled candidate with authenticated WebGL-capable Chrome. Trace question discovery and read-back independently before generation. Confirm the monitoring scope for the rejected incident. Run three paired editing cycles with matched timings and ADI, then issue the Technical Report, matching Speaker Design and one approved fictional Client Proposal with text and photo changes. Reopen the draft and verify both accounts retrieve identical IDs, bytes and SHA-256 values, with exactly one new record per document. Keep EP-21, ADI-L024 and M-017 in force.
