# ADI Methodology History

Accepted improvements only, newest first. Each entry states the rationale, the supporting evidence and the regression coverage. Proposed or unfinished changes do not belong here; they stay in the register as `confirmed_finding` or `outstanding_investigation`.

To add an entry: give it the next `M-nnn` id, link it from the register lesson(s) it resolves, and list the regression tests.

## M-001 · Stage 1 buildable, level-independent placement

- **Accepted:** 2026-12-11 (algorithm `stage1-placement-v10-buildable-level-independent`)
- **Lessons:** ADI-L001, ADI-L002
- **Change:** Stage 1 offers only layouts that SUB3-12 cabinets (600 x 255 mm) can actually be built in the room, and ranks placements without the absolute RSP transfer level.
- **Rationale:** The earlier search recommended a four-on-one-wall row with overlapping cabinets, and a level-based tie-break favoured more sources by output alone. Physical feasibility is a prerequisite, and level is a Stage 2 matter.
- **Evidence:** `experiments/stage1-four-vs-two/rerun.mjs` and `compare.mjs`. After the change every finalist, refinement and recommendation is buildable, and the four-on-one-wall layout (6 dB higher in absolute level) is ranked purely on acoustic merit.
- **Regression:** `test/stage1-physical-feasibility.test.mjs`, `test/stage1-added-coverage.test.mjs`, `test/stage1-ranking-transitivity-and-placement-defects.test.mjs`
- **Not changed:** RP22 grading, thresholds, Stage 2, Primary-led methodology.

## M-002 · Primary seat protection (recorded retrospectively)

- **Recorded:** 2026-12-12 (change predates this register)
- **Lessons:** ADI-L004
- **Change:** Seat priority is a descriptive Primary/Secondary classification. Secondary seats stay evaluable, Primary seats are protected individually, and the Primary-led selection is the dealer-facing recommendation for its quantity.
- **Evidence:** the decisions recorded as PRIMARY-LED-AUTHORITY-DECOUPLING and seat-priority authority.
- **Regression:** `test/primary-led-dealer-authority.test.mjs`, `test/primary-seating-guidance.test.mjs`
- **Note:** two architecture-guard tests in `test/primary-led-methodology.test.mjs` currently fail because of this earlier change. This is a known issue, not an acoustic regression.

## M-003 · Broad Primary-null markers (recorded retrospectively)

- **Recorded:** 2026-12-12 (change predates this register)
- **Lessons:** ADI-L006
- **Change:** The Stage 1 graph marks broad Primary cancellations (minimum 10 Hz bandwidth, severity at 15 dB). Narrow dips and Secondary-only nulls are not marked.
- **Regression:** `test/stage1-primary-null-markers.test.mjs`, `test/stage1-response-graph-presentation.test.mjs`
