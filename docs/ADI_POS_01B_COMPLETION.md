# ADI-POS-01B: initial loudspeaker placement

Starting revision: `4d321aae4e0aeeb573fef936caee9a238786cf49`. Not published.

## Evidence basis

No ADI-POS-01A fixture, script or result file was found in the repository or its
history. The eight cinemas in
`test/fixtures/initialPlacementRooms.mjs` are therefore a reconstruction from the
brief, not the original fixtures, and their figures are not directly comparable
with the 136 ms / 515 ms or 72-check results.

Before and after are both produced by the real panel handlers and plan effects,
and read from the real RP22 engine. Equipment: EVOLVE 4-2 front, EVOLVE 2-1
surrounds, ARCHITECT 2-1 overheads. "7.2.4" and "9.4.6" are the application's
7.1.4 and 9.1.6 layouts: subwoofers play no part in placement.

| Cinema | Result (existing start to initial placement) |
|---|---|
| Compact single-row 5.1.2 | Existing start kept |
| Single-row 5.1.4 | Existing start kept. P11 stays Level 1: the 1.00 m rule would drop Primary P9 from Level 2 |
| Single-row 7.2.4 | P11 1 to 4; RSP P9 1 to 2; outer Primary P17 2 to 3 |
| Two-row 7.2.4 | P11 1 to 4; P13 1 to 2; RSP and Primary P9 1 to 3; one Secondary P10 2 to 3; outer Primary P17 3 to 2 |
| Two-row 9.4.6 | P11 1 to 4; outer Primary P5 1 to 2; inner Primary P5 2 to 3; nothing reduced |
| Wide shallow 7.2.4 | P11 1 to 4; RSP and inner Primary P5 1 to 3; Primary P10 up one level; inner Primary P17 2 to 3; nothing reduced |
| Narrow long 7.2.4 | P11 1 to 4; RSP, Primary and front Secondary P9 1 to 3; rear Secondary P9 4 to 2; front Secondary P10 4 to 3 |
| Off-centre, low ceiling 5.1.4 | Existing start kept. P11 stays Level 1, protecting Primary P9 Level 3 |

No seat lost an achieved Level 2 result. All pairs remained mirrored. All 32
fitting checks (50 mm along each mounting surface) kept every achieved target.

## Why overheads started outside P11 zones

The zone-based overhead placement hook, `useOverheadAutoPlacement`, is imported by
the plan view but never called. Overheads actually started at fixed room fractions
from `seedSpeakersFromPreset` (35, 50 and 70 per cent of the length, a quarter in
from each side), which never look at the seats. P11 measures from the seats. Newly
installed overheads now take their positions from the P11 zone geometry itself.
The placeholder fractions remain only for roles with no loudspeaker chosen.

## P17

P17 grades each seat by its angle from the loudspeaker's acoustic axis against
that model's coverage windows. The axis starts at the loudspeaker, so position is a
genuine input. With the same model, seats, aim and settings, moving one overhead
650 mm changes the outer seat's coverage angle and its level. P17 may therefore
influence selection.

## Calculation time

Node, not a browser: 0 to 46 ms for surrounds and 5 to 164 ms for overheads, the
worst being the eight-seat 9.4.6. Browser timing has not been measured.

## Known limitations

- A position is chosen from the seats and room as they are when the model is
  selected. Later seating or room changes do not reposition it.
- Additional side pairs (SL2, SR2 and beyond) keep their existing rule.
- Subwoofer cabinets are not treated as obstructions.
- Existing behaviour noticed, not changed: P10 does not include the middle
  overhead pair, because the level results name it TL and TR while P10 reads TML
  and TMR; and the skylight warning uses cabinet height rather than plan length for
  ARCHITECT 4-2 Mk II and Spitfire Cloud, understating their ceiling footprint.
