# ADI Methodology History

Accepted improvements only, newest first. Each entry states the rationale, the supporting evidence and the regression coverage. Proposed or unfinished changes do not belong here; they stay in the register as `confirmed_finding` or `outstanding_investigation`.

To add an entry: give it the next `M-nnn` id, link it from the register lesson(s) it resolves, and list the regression tests.

## M-004 · Preference for the simpler layout when acoustic performance is materially equivalent

- **Accepted:** 2026-12-12 (`adi-simpler-layout-2`, which supersedes `adi-simpler-layout-1` the same day; the Stage 1 placement algorithm stays v10 and the Stage 1 cache stays v3, because no placement, candidate, qualification or ranking input changed and the preference is derived at presentation, never persisted in the cache)
- **Lessons:** ADI-L003, ADI-L005
- **Change:** After the tiers are set, ADI compares the arrangements in the best qualification state (recommended, then Primary only, then further optimisation). Starting from the fewest locations, a more complex arrangement replaces the current preference only if it improves the worst individual Primary seat or the worst Secondary seat by at least 2 dB on unrounded evidence. Approved conditions (`adi-simpler-layout-2`): an RSP-only improvement never earns an additional location (the RSP still counts in the qualification state); a Secondary improvement never justifies a Primary deterioration of 1 dB or more (the "practically equivalent at the precision shown" band, provisional); the worst individual Primary seat stays protected; the RP22 qualification hierarchy is unchanged. No tier, rank, verdict, threshold or RP22 grade changes.
- **Presentation:** the dealer reads the conclusion in plain language ("ADI recommends 2 subwoofers. Four subwoofers offer no significant acoustic improvement in this room."), with a worthwhile benefit explained in client-friendly terms and no figures. The measures, improvements, the 2 dB threshold and the reason a location was not earned are in the Detailed acoustic analysis, and the full preference record is part of the recommendation evidence kept for Engineering Review. The summary no longer repeats the metric-by-metric differences the comparison table shows, and states nothing about per-seating-group state beyond the conclusion, so a future seating assessment can carry that without duplication.
- **Rationale:** An extra location must earn its place through meaningful acoustic improvement, not a marginal numerical difference or added output. There is no fixed quantity penalty, a simpler layout is never preferred over one in a better state (so Primary seating and RP22 qualification come first), and four or more locations stay recommendable when they earn their place. The 2 dB threshold is a provisional Artcoustic preference, not an RP22 requirement. It matches the difference the assessment summary already names, and sits within normal prediction uncertainty at a seat.
- **First reference case (single room, not a universal rule):** in the 4.4 x 6 x 2.4 m, one-row test room, four closely grouped sources produced a level-normalised response within 0.1 dB of two sources. The recommended four-source arrangement improved no measure (P19 +/-2.66 vs +/-2.47 dB, Primary P20 0.91 vs 0.82 dB, Secondary P20 4.34 vs 3.58 dB). Source count gave no meaningful benefit there. It is evidence for this room only.
- **Evidence:** `experiments/stage1-four-vs-two/rerun.mjs`, `compare.mjs`
- **Regression:** `test/stage1-simpler-layout-preference.test.mjs`, `test/adi07-stage1-presentation.test.mjs`; ranking invariance in `test/adi04-acoustic-ranking-policy.test.mjs`
- **Also recorded:** the two Primary-led architecture guards were updated for the dealer-authority implementation (the dealer recommendation hook is a named third importer, and the pure bridge's own imports are pinned), and Rooms B and C are now permanent regression tests (`test/primary-led-benchmark-rooms-bc.test.mjs`).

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
- **Regression:** `test/primary-led-dealer-authority.test.mjs`, `test/primary-led-methodology.test.mjs`, `test/primary-led-benchmark-rooms-bc.test.mjs`, `test/primary-seating-guidance.test.mjs`
- **Guards (updated 2026-12-12):** the status constant now lives in the pure constants module, so the dealer-authority bridge imports no store. The importer guard names the dealer recommendation hook as a deliberate importer and pins what it and the bridge may import. The Room response, preview and background assessment remain barred.

## M-003 · Broad Primary-null markers (recorded retrospectively)

- **Recorded:** 2026-12-12 (change predates this register)
- **Lessons:** ADI-L006
- **Change:** The Stage 1 graph marks broad Primary cancellations (minimum 10 Hz bandwidth, severity at 15 dB). Narrow dips and Secondary-only nulls are not marked.
- **Regression:** `test/stage1-primary-null-markers.test.mjs`, `test/stage1-response-graph-presentation.test.mjs`
