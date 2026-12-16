# Sound Proof Commercial Register v14

**HEALTH-18 · 16 December 2026 · Private Main · HOLD**

Three handovers passed with simulated accounts and in-memory storage. The desktop connection closed before the first authenticated role switch. No hosted cycle started and no change was made to the saved project.

## TEST

Check automatic saving, collaboration, recovery and responsiveness on SHARE-01 Test Cinema, Original Design. The owner is the salesuk test account and the recipient is the paul test account.

## EXPECTED

Each editor must see the other’s last change. Saved must follow confirmation of the latest design. On reopening, the room, seven seat priorities, speakers and electronic settings must be correct, with Performance Current restored for that design. Aim for usable controls in 3–5 seconds and ten minutes of uninterrupted editing alongside ADI.

## ACTUAL

Times below are milliseconds from committing the border field to **dispatch / acknowledgement / Saved**. The test mounted the actual field, autosave logic and badge and ran the projectSharePilot handler against in-memory records. Equal times reflect rounding. The test also checked event order. These figures include the one-second autosave delay and exclude hosted network latency and browser paint.

| Check | Owner | Recipient | Result |
| --- | --- | --- | --- |
| Cycle 1 | 71 mm · 1003 / 1005 / 1006 | 72 mm · 1001 / 1002 / 1002 | Owner reopened at 72 mm in the controlled test |
| Cycle 2 | 73 mm · 1001 / 1001 / 1002 | 74 mm · 1002 / 1003 / 1003 | Owner reopened at 74 mm in the controlled test |
| Cycle 3 | 75 mm · 1001 / 1002 / 1002 | 70 mm · 1001 / 1002 / 1002 | Owner reopened at 70 mm in the controlled test |
| Saved | Six acknowledged writes | Nine mounted opens across both roles | Median 1,002 ms and worst 1,006 ms to Saved. No early confirmation |
| Hosted collaboration | 0 of 3 cycles started | 0 of 6 hosted writes attempted | Browser access interrupted before role selection |
| Opening and release | Owner times unavailable | Recipient times unavailable | No hosted samples for controls, editing, engineering or release |
| Sustained editing and ADI | Ten-minute session outstanding | Concurrent editing outstanding | No on-screen workload or customer demonstration observed |
| Interruption recovery | 429, 503, delayed renewal and lost replies | Unverified writes, expired authority and revocation | Controlled checks passed. Unconfirmed changes remained unsaved |
| System Health | 08:01:54–08:21 GMT | No new project incidents or monitored operations | Five preview log queries returned no entries. No hosted load to assess |

The saved project remained at 70 mm in a 5 × 7 × 2.8 m room with three plus four Primary seats. Speaker roles, subwoofer models, gains, delays and polarities were unchanged. Grant revision 453, fence 61, no holder and no pending action. The three issued PDFs remain intact at 40, 1 and 10 pages. Their earlier engineering revision is expected.

## DELTA

Reverting to 70 mm during a 71 mm save could leave 71 mm in storage while the badge showed Saved. A rapid 71 → 70 → 71 mm edit could also skip dispatch. Leaving after a lost reply could send the request a second time. The corrected queue retains the latest change, checks the original receipt and editing authority, and prevents automatic replay of the same unconfirmed change.

All 147 checks in the focused regression run passed, along with 20 renewal race cases. The mounted tests also checked reverts, superseded edits, lost responses, rejected writes and mismatched evidence. Run `bash test/health18-save-indicator.sh` to repeat the controlled sequence.

One separate legacy assertion in `save-ordering-terminal-boundary.test.mjs` still expects ADI completion to wait for history logging. Both that assertion and the ADI code were unchanged from the starting checkpoint. Current behaviour waits for the verified plan save and allows history to follow.

## SEVERITY

**High.** The false Saved result was material. Its correction passed controlled tests. Authenticated browser confirmation and sustained use under load remain release requirements. The desktop disconnection was an execution restriction.

## NEXT TEST

Reconnect the signed-in Base44 editor and use Act as a user for the two authorised roles. Start fresh at 70 mm. Complete 71 → 72, 73 → 74 and 75 → 70 mm without manual recovery. Record the badge against the actual save response and capture each cold reopen, engineering result and release. Measure the ten-minute ADI session and review the same System Health window.

Project `6b0ff86fd92c4be615ed8710` · Version `6b0ff8d86845fe0870c707bb` · Saved engineering `eng:v1:90df1ce59648eae3`.

Starting Main `6b21f2820b898a807a9ceb90`. Compiled application checkpoint `6b2249cdd9eb820d907fa407` at revision `9c158e02ae4d0e4e345149d066fa406329a4a512`. Vite build and lint on changed application files passed. Production unchanged.

**HOLD — complete the authenticated three-cycle test and the sustained ADI session before release.**
