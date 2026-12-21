# REPORT-07C.3 — completion record

Single authoritative RP22 design result and consumer parity.

Status: implemented and behaviourally guarded. Visual and numerical acceptance of
the next complete Technical Report is pending.

---

## 1. Single source of truth — confirmed

There are **not** two competing definitions of any parameter result.

- The engineering engine remains the only authority for a result, its grade, its
  assessment basis and its performance level.
- `src/components/utils/rp22/publishedResultPresentation.js` is a *statement*
  authority, not a calculation authority. It takes the authoritative design
  value and delegates every quantisation decision to the existing parameter
  authority, `src/components/utils/rp22/resolveRp22DesignValue.js`. It never
  grades, never recomputes, and never converts a formatted display string back
  into a number.
- Where a formatted result already exists (P16, P17, P18, P12/P13/P14 and every
  non-quantised parameter), consumers use that published text directly. No
  consumer re-rounds it.
- Directional rounding is unchanged and lives only in
  `resolveRp22DesignValue`: lower-is-better floors (P4/P6/P10 whole dB,
  P16/P17 half dB, P19/P20 whole dB, P18 whole Hz), higher-is-better ceilings
  (P12/P13/P14 whole dB). P20 at 3.99 dB is 3 dB, never 4 dB.

One defect was found and fixed while proving this: an absent published value was
read as a zero deviation (`Number(null) === 0`), so a P20 entry with no stored
value would have stated `±0 dB` — an invented result. An absent value now yields
no deviation text and the publication's own text is used instead.

## 2. P17 assessment integrity

- The published loudspeaker coverage assessment establishes the P17 grade. The
  diagnostic seat-versus-RSP response difference does not, and it is never
  quoted as a response-variance figure.
- Proposal copy (`rp22ParameterInterpretations.js`) previously stated a numeric
  variance figure for P17. That claim has been removed: the copy now states the
  published coverage assessment and its basis, and keeps the published level.
- The Technical Report product justification for P17 already stated the level
  and its basis (off-axis response and aiming) with no numeric variance claim,
  and is unchanged.
- The P17 expanded tooltip was checked: its per-speaker breakdown is gated
  behind Engineering Mode (`debugText` is only produced in Engineering Mode), as
  is the separate P17 seat-evidence panel. Neither reaches the ordinary dealer
  interface or an issued document.

## 3. Regression protection

`src/test/report07c3-published-result-authority.test.mjs` proves, behaviourally:

1. One frozen publication resolves identically on all four consumer paths —
   live application, saved version, restored publication, issued document.
2. Deliberately conflicting raw and pre-formatted evidence cannot change a
   published result (for example raw 2.8148 dB with stored text `±3 dB` resolves
   to `±2 dB`).
3. The authority is text only: it cannot re-grade or re-calculate.
4. Directional rounding boundaries: 2.999 → 2, 3.0 → 3, 3.001 → 3, 3.99 → 3,
   4.0 → 4, 0.99 → `±0 dB` (P20) and `<1 dB` (P19), signed −2.8 → `±2 dB`;
   higher-is-better 104.2 → 105; half-dB 1.99 → 1.5 and 2.49 → 2; frequency
   29.9 → 29; geometry untouched.
5. Asymmetric seating: eight seats across three rows with an off-centre RSP and
   deliberately different left and right results. Identity follows the seat, and
   the fixture is proven discriminating — a positional zip of a reversed seat
   array produces mismatches, so a reversed order cannot pass by coincidence.
6. No consumer holds a second rounding policy for a published deviation.

`test/permanent-requirements-guard.test.mjs` additionally checks that §10 of the
register is recorded and that the presentation authority adds no rounding rule
of its own.

## 4. The 21 parameters

Behavioural = exercised by the parity suite. Structural = consumer delegates to
the shared authority and holds no local formatter (checked by test).

| # | Parameter | Result authority | Stated by | Verification |
|---|---|---|---|---|
| 1 | Seat-to-wall distance | geometry producer (metres, 1 dp) | published text | structural |
| 2 | Decoder / rendered configuration | published preset text | published text | structural |
| 3 | Out-of-zone screen speakers | published count | published text | structural |
| 4 | Max SPL difference, screen | floor 1 dB | published text | behavioural (rule) |
| 5 | Horizontal angle between surrounds | P7 whole-degree round-down authority | published text | structural |
| 6 | Max SPL difference, surrounds | floor 1 dB | published text | structural |
| 7 | Wide speaker angular deviation | P7 whole-degree round-down authority | published text | structural |
| 8 | Upfiring / elevation allowed | fixed P8 authority (Level 4) | fixed authority | structural |
| 9 | Vertical angle between height speakers | published text | published text | structural |
| 10 | Max SPL difference, heights | floor 1 dB | published text | behavioural (rule) |
| 11 | Out-of-zone surround/height speakers | published count | published text | structural |
| 12 | Screen SPL capability at RSP | ceil 1 dB | published text | behavioural |
| 13 | Non-screen SPL capability at RSP | ceil 1 dB | published text | behavioural (rule) |
| 14 | LFE SPL capability at RSP | ceil 1 dB; predicted capability stated separately | published text | behavioural |
| 15 | Background noise floor | assumed-level authority | published text | structural |
| 16 | Seat-to-seat variance, screen | half-dB floor at production | published text | behavioural |
| 17 | Seat-to-seat variance, surrounds/heights | half-dB floor at production; published coverage assessment in copy | published text | behavioural |
| 18 | In-room bass extension −3 dB | floor 1 Hz at production | published text | behavioural |
| 19 | Response below transition frequency | presenter: `<1 dB` below one decibel, else `±floor` | shared authority | behavioural |
| 20 | Seat-to-seat variance below transition | presenter: `±floor` whole dB | shared authority | behavioural |
| 21 | Early reflections | assumed-level authority | published text | structural |

Confirmed regression cases: P16 (half-dB, floor), P17 (half-dB floor at
production, no numeric variance claim in copy), P20 (whole-dB floor, 3.99 → 3).

## 5. Effect on engineering values, grades, fingerprints, snapshots

- Engineering result values: unchanged.
- Performance levels and ASDR: unchanged.
- Publication fingerprints and engineering cache identities: unchanged.
- Historical snapshots: unchanged and still immutable.
- Issued documents going forward: a P19/P20 deviation that a secondary formatter
  previously rounded up (for example 2.8 dB stated as 3 dB) is now stated at the
  approved design value (2 dB). This is a presentation correction of a defect,
  not a change of engineering result.

## 6. Verification performed

- Full Vite production build: clean.
- `src/test/report07c3-published-result-authority.test.mjs`: 8/8 pass.
- `test/permanent-requirements-guard.test.mjs`: 10/10 pass.
- Report, publication, proposal, pagination and integrity batch: 56 pass.
- Environment-blocked (pre-existing, not caused by this change): three suites
  cannot load because `vitest` is not installed and the `@/` alias is not
  resolvable outside the bundler — `proposal05d7-compound-seating`,
  `report03d4-unified-technical-report-issuance`,
  `technical-report-brand-typography`. They are not reported as passing.

## 7. Checkpoint

Outstanding for acceptance: generate one complete Technical Report and confirm
the printed P16, P17, P19 and P20 statements and pills against the application's
published results, including a multi-row asymmetric layout.
