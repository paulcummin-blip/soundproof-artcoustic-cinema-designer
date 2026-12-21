# HEALTH-20B — physical design integrity and intentional speaker movement

**Status:** implemented and behaviourally verified. Not published.
**Rollback checkpoint:** `441436a8ee0fa3c831dd9aed2ebc058c6c196e3c` (the commit
before this change). Every change in HEALTH-20B is uncommitted on top of it.
**Permanent requirement:** §12 of
`docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md`.

## 1. What HEALTH-20A established

HEALTH-20A showed that the Genesis AV (Osprey House) project's engineering
identity and issued documents had been invalidated by a genuine change to two
user-positioned rear-surround coordinates:

| Speaker | Before (m) | After (m) | Delta |
|---|---|---|---|
| SBL X | 0.709167 | 0.784144 | +74.977 mm inward |
| SBR X | 3.190833 | 3.115856 | −74.977 mm inward |
| SBL/SBR Y, Z | 4.449 / 1.2 | 4.449 / 1.2 | unchanged |

Both speakers remained `positionSource = "user"`. The pair stayed symmetric
about the room centreline (sum = room width). The engineering fingerprint moved
from `eng:v1:6f16a780ef3218da` to `eng:v1:98393da49b57abce`; the bass and
report-facts fingerprints did not change. The exact historical origin of that
coordinate change was **not** established.

HEALTH-20B does not claim to have proved the historical cause. It reproduces a
mechanism that produces that class of change and removes it.

## 2. The three demonstrated defects

1. **A stationary pointer moved a speaker when the drawing transformation
   changed.** The grab offset was captured in room metres at the press, then
   applied to a room point converted with the *live* transform. Any frame
   delivered after the drawing moved (panel resize, panel scroll, zoom, layout
   settle) displaced the speaker by the transformation delta.
2. **Selecting a manually positioned asymmetric speaker pair moved the opposite
   speaker.** A wall-mounted icon is drawn at a derived centre that differs from
   its stored anchor. A movement frame solved from that drawn centre moved the
   selected speaker onto it, and the established pairing rule mirrored the
   partner — with no intentional movement at all.
3. **Cancelling an active gesture committed unintended positions.** Release,
   pointer cancellation, lost pointer capture, window blur and unmount all ran
   the same commit path, so an abandoned draft was written to the design.

### Reproduction (isolated, no project records touched)

`test/health20b-physical-design-integrity.test.mjs` drives the real gesture
hooks — `useMouseDownHandler`, `useRoomCanvasMouseMove`, `useSpeakerDragUpdate`,
`useMouseUpHandler`, `finishPointerDrag` — with the real constraint solver, a
test-double drawing (3.9 m × 4.5 m, 100 px/m) and in-memory persistence. The
pre-correction wiring is reproduced by omitting only the interaction authority,
so the "before" and "after" runs share fixtures, events and solver.

| Case | Before (pre-correction wiring) | After |
|---|---|---|
| Stationary pointer, 8 px drawing shift | SBL X 0.709167 → 0.629167 (−80 mm) | unchanged |
| Stationary pointer, 46 px height reduction | pair moved | unchanged |
| Stationary pointer at 200 % zoom, 8 px shift | pair moved | unchanged |
| Select SBL on an asymmetric pair (SBR X 3.04) | SBL → 0.784167, SBR → 3.115833 | both preserved exactly |
| Cancel after a real movement | committed | nothing committed |
| Move away and back before release | committed | nothing committed |

The reproduced asymmetric result (0.784167 / 3.115833) is within 23 µm of the
coordinate pair HEALTH-20A recorded on the Genesis AV project (0.784144 /
3.115856). That is consistent with the mechanism being the same class of change.
It is **not** proof of that project's historical cause.

## 3. The correction

Smallest reliable change, at the existing interaction authority. No calculation,
grading, geometry authority, product data, fingerprint inclusion rule or saved
design was modified.

- `src/components/room/rv/utils/speakerDragIntent.js` (new) — the interaction
  authority: capture at the press, per-frame decision (`move` / absorb /
  re-anchor), and the no-op commit rule. Pure, no rounding, no room-distance
  threshold.
- `readPointerTransformKey` in `rvPointerToRoom.js` — identity of the live
  drawing transformation (the zoom group's own CTM, which carries pan, view
  offset, zoom and screen scaling in one value).
- `useMouseDownHandler.jsx` — captures the intent at the press.
- `useRoomCanvasMouseMove.jsx` — a speaker frame produces displacement only
  after genuine screen-space travel; a stationary frame and a transformed
  drawing produce none; a transformation change re-anchors the gesture.
- `useMouseUpHandler.jsx` — a speaker commits only a gesture that genuinely
  moved; a cancelled gesture commits nothing for speakers, subwoofers, seats and
  the RSP.
- `RoomVisualisation.jsx` — passes the authority through, re-anchors on
  transformation change, distinguishes release from cancellation on the one end
  path, and refuses a commit whose resolved geometry equals the saved geometry.
- `useSeatGesture.jsx` — its cancellation path is a cancellation, not a release.

Retained unchanged: all constraint and pairing rules, wall authorities, cabinet
dimensions, aim behaviour, `positionSource` semantics for genuine moves, the
5 s placement warning, and the whole persistence / publication / document
integrity chain.

## 4. Bounded inspection of the other movement pathways

| Pathway | Same defect class? | Notes |
|---|---|---|
| Seats | Partly, already guarded | `useSeatGesture` already applies a 4 px screen-space threshold before the drag begins. Its cancellation path now discards the draft. |
| Subwoofers | Yes | `handleSubDrag` writes the draft from the same live conversion with no intent gate. A stationary frame after a transformation change can still displace a sub in the preview, and the draft is now discarded on cancel rather than committed. Not corrected in HEALTH-20B (out of scope); recorded here as a known vulnerable pathway. |
| Projector / room elements / custom walls | Yes | Same conversion, no intent gate; cancellation now discards. Not corrected in HEALTH-20B. |
| Screen | No separate movement handler | Screen geometry is entered through controls, not a plan gesture. |
| RSP marker | No | Placement is an explicit click or a long-press then click; the commit is now also cancel-safe. |

## 5. Verification

- `node --test test/health20b-physical-design-integrity.test.mjs` — 13/13 pass
  (A–L plus the reproduction case).
- `node --test test/permanent-requirements-guard.test.mjs` — 12/12 pass,
  including the new §12 guard.
- `node --test src/test/plan-drag-pointer-contract.test.mjs` — 13/14. The one
  failure ("LCR drag honours canonical minX/maxX corridors") is **pre-existing**:
  the solver in the rollback checkpoint already contains the `if (true)` free-move
  bypass that ignores `constraintZones`, and that file was not modified.
- `npm run build` — see the release note below.

### Outstanding limitations, stated honestly

- `test/room-drag-coordinate-stability.test.mjs`,
  `src/test/surround-drag-live-feedback.test.mjs`,
  `src/test/seat-interaction.test.mjs` and other suites in `src/test/` import
  `vitest`, which is not installed in this workspace. They cannot be run here;
  this is pre-existing and unrelated to HEALTH-20B.
- `test/skylight-drag.test.mjs` was already broken at the rollback checkpoint: it
  slices `handleRoomElementDrag` out of `RoomVisualisation.jsx`, and that handler
  had already been extracted into `useRoomElementAndProjectorDrag`.
- `RoomVisualisation.jsx` is at ~2 494 lines against the platform's 2 500-line
  growth limit. It needs a focused extraction (the seat HUD / Dimensions block is
  the natural candidate) before it is edited again.
- No iPadOS Safari device-level check was performed for this change. The
  correction adds no mouse-only dependency and no global gesture interception:
  it consumes the existing pointer events and pointer capture.
- The interactive behaviour was verified through the real hooks in an isolated
  harness, not by hand in a browser at 200 % zoom on a physical display.
