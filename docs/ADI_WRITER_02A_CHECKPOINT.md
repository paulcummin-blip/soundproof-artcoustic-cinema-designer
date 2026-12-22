# ADI-WRITER-02A — completion checkpoint

**Status:** complete and restorable. No live comparison has been run, no chargeable
writing request has been made by this workstream, and the Production writer is untouched.

## What this is

An internal, master-administrator-only comparison of commercial writing approaches. Six
candidates write the same six-section narrative from one cinema's frozen, verified
evidence. The reviewer scores them blind, exports the drafts anonymously, and only then
reveals which writer produced which version.

It creates no project, proposal, report, narrative record or issued document. Its only
durable record is `AdiWriterEvaluationRound`.

## Files

### Shared authority (pure, no React, no SDK)

| File | Responsibility |
| --- | --- |
| `base44/shared/adiWriter/comparisonFixtures.js` | The four frozen fixtures, including the verified Osprey House evidence, its customer brief and its recorded design decisions (`fixtureBriefing`). |
| `base44/shared/adiWriter/writerEvaluationCatalogue.js` | The six candidates, their prompt profiles, providers and models; the Production writer's model read as the control; `verifyCandidate`. |
| `base44/shared/adiWriter/writerEvaluationRunner.js` | One candidate, one injected transport, the real validator, the editorial pass, and the sections actually accepted. Makes no call of its own. |
| `base44/shared/adiWriter/blindAcceptance.js` | The randomised order, the blinded view, the nine criteria, sheet validation, aggregation, and the anonymous export document. |
| `base44/shared/adiWriter/evaluationRound.js` | The round lifecycle: order fixed before generation, per-candidate state, the duplicate-call gate, progress, scoring, reveal, retention. |
| `base44/shared/adiWriter/evaluationAccess.js` | The single master-administrator rule, used by both the server and the page. |

### Server

| File | Responsibility |
| --- | --- |
| `base44/functions/runWriterEvaluation/entry.ts` | `plan`, `start`, `run_candidate`, `round`, `score`, `export`, `reveal`, `purge`. The only writer of a round. |

### Interface

| File | Responsibility |
| --- | --- |
| `src/pages/AdminWriterEvaluation.jsx` | The page: readiness, briefing, run control, version cards, review, export, reveal. |
| `src/components/adiWriter/useWriterEvaluation.js` | Browser state: resumes a round from the URL, one candidate per request, stop via ref. |
| `src/components/adiWriter/EvaluationReadiness.jsx` | Credential presence, resolved premium model, Production control, usable candidates. |
| `src/components/adiWriter/FixtureBriefing.jsx` | The verified facts, the customer's brief and the recorded design decisions, before generation. |
| `src/components/adiWriter/RunComparisonPanel.jsx` | Explicit confirmation before the first chargeable request; then one version at a time, or the rest. |
| `src/components/adiWriter/VersionDraftCard.jsx` | One anonymous version: six sections, engineering validity, retry of a failed version. |
| `src/components/adiWriter/VersionScoreSheet.jsx` | Nine criteria, comments, stated disqualification. |
| `src/components/adiWriter/ExportPanel.jsx` | The anonymous document: preview, download, copy. |
| `src/components/adiWriter/RevealTable.jsx` | The answer key and what each version actually was. |

Route: `/admin/writer-evaluation`, behind `AccessGate masterAdmin` (`src/App.jsx:194`).
Navigation: **Writer Comparison**, master administrators only (`src/Layout.jsx:648`).

## Guarantees

1. **Anonymity until the reveal.** The blinded view contains a version number, its six
   sections, whether the engineering held, and its own state. It contains no candidate,
   provider, model, brief type, prompt size, timing, cost or editorial-pass identity. The
   key is stored server-side and returned only by `reveal`.
2. **No duplicate chargeable request.** A completed version is never regenerated, not even
   with a retry asked for. A version still running is refused until it is stale (8 min).
   A failed version is retried only when the reviewer asks for that one version.
3. **Recovery.** The round identifier lives in the URL. Reopening it returns the same
   order, the same drafts, the reviewer's own sheets and the next unattempted version.
4. **Engineering judged separately.** A draft that fails the evidence validator is kept,
   marked, and disqualified from scoring rather than averaged.
5. **Nothing else is written.** No project, proposal, report or document. The Production
   writer's model is read from its own authority and used as the control, never changed.

## Verification (2026-12-22)

`node --test test/adi-writer-02a-blind-round.test.mjs` — 11 of 11 pass:

- order fixed before generation and stable for the round
- the blinded view carries no candidate, provider, model or editorial identity
- a completed version is never generated a second time
- a failed version costs only itself and is retried only on request
- reopening a round never repeats a completed version
- an editorial version is not offered before the draft it reviews exists
- a half-filled sheet is never averaged, and a disqualification is stated
- the anonymous export identifies nobody and carries the brief
- the reveal is the only thing that names a version
- each candidate costs exactly one provider request, through a mock transport
- with no transport supplied nothing is generated at all

`node --test test/adi-writer-02-premium-writer.test.mjs` — 35 of 35 pass, after two
corrections to stale expectations in that suite: it now reads the blinded set through
`versionOrder` + `blindRound` (the current authority) and counts the verified design's
four subwoofers across their front and rear deployment rows.

`test/natural-writing-standard.test.mjs` and `test/proposal-writer-prompt-version.test.mjs`
cannot run here: both import `vitest`, which is not installed in this workspace. This
predates this workstream and is unrelated to it.

The production build is produced by the platform at the end of the turn; no build step is
run from the workspace.

## Running the Osprey House comparison

1. Open `/admin/writer-evaluation` as a master administrator.
2. Confirm **Provider readiness** shows the OpenAI credential configured and a resolved
   premium model, and that at least two candidates are ready.
3. Read **The comparison**: Osprey House — dedicated 9.4.6 cinema (verified), with the
   customer's brief and the recorded design decisions. This is exactly what the writers
   receive.
4. Press **Run blind comparison**, confirm the dialog. The order is fixed and nothing has
   been generated yet.
5. Press **Run the rest** to generate the six versions in sequence, or **Run Version N**
   one at a time. Each version is one chargeable request.
6. Read each version blind: six sections, engineering validity. Score the nine criteria,
   comment, disqualify where the engineering did not hold.
7. Choose **Preferred version**, then **Save scores**.
8. Press **Build anonymous document** and download it, if an independent opinion is wanted.
9. Press **Reveal writers** and confirm. The table states the candidate, provider, model,
   brief, editorial pass, score, time and cost for each version.

A refresh at any point reopens the same round without repeating a completed version.

## Restore

This checkpoint is the file set above plus the route and navigation entries. To restore,
reinstate those files at these paths, keep the `/admin/writer-evaluation` route inside
`LayoutWrapper` in `src/App.jsx`, and keep the `FlaskConical` navigation entry in
`src/Layout.jsx`. No entity schema change is required beyond `AdiWriterEvaluationRound`,
which is already defined. No data migration is involved: rounds are disposable internal
records retained for 90 days.
