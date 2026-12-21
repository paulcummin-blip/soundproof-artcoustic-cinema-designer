# iPad readiness — known limitations for January 2027

IPAD-00 is recorded as §11 of the Standing Requirements Register. This note
records the state of the current implementation against it, so the January
programme starts from evidence rather than assumption. Nothing here is a defect
in established desktop behaviour, and nothing here is a reason to change it now.

## Review of SCROLL-01A

Compatible with the iPad work:

- **The height authority is already the dynamic one.** The workspace reads
  `--workspace-height`, stated as `100dvh` behind a `100vh` fallback
  (`src/index.css`). iPadOS Safari resolves `100dvh`, so the workspace tracks the
  visible viewport as the toolbar expands and contracts and across an orientation
  change, without any JavaScript measurement.
- **The height is genuine layout height in ordinary flow.** It is neither
  scroll-derived nor measured visible space, so nothing fights the iPadOS
  viewport as it changes, and the outer page keeps the scroll range it needs to
  recover the upper information.
- **The workspace block does not absorb or reserve space.** It is `flex: 0 0 auto`
  in both `ViewModeLayout` and `ResizableTwoColumnLayout`, so it neither stretches
  to fill nor leaves a gap behind it.
- **Panels scroll independently and safely.** Each panel sits in an
  `overflow: hidden` wrapper with its own scroll container, and the stacked
  fallback is content-sized with `overflowY: auto`, so touch scrolling reaches the
  whole column and no container traps the gesture.
- **No global gesture interception.** There is no wheel or touch interception, no
  body-wide overflow change, no artificial spacer and no per-screen pixel
  compensation, so native touch scrolling is untouched.

Identified concerns. Each is recorded for January; none is changed now, and the
current desktop correction is left exactly as it is.

1. **Two viewport-height authorities.** The application shell in `src/Layout.jsx`
   is `h-screen` — a `100vh` box with `overflow-hidden` — while the workspace is
   `100dvh`. With the iPadOS toolbar expanded, `100vh` is taller than the visible
   area, so the shell's bottom edge falls below the visible screen and the shell's
   own inner scroll container cannot reveal it, because the shell itself does not
   scroll. On iPad the last part of a long page can therefore sit under the
   toolbar until it collapses. Remedy for January: let the shell height follow the
   same dynamic viewport authority, one token with one meaning, verified on
   device.
2. **The split-workspace drag controls are mouse-only.** The horizontal divider
   listens for `onMouseDown` on a 16 px-wide hit area, and the centre linked-scroll
   handle listens for `onMouseDown` on a 14 × 38 px target; both then track
   `mousemove`/`mouseup` on the document. Neither responds to touch, and neither
   meets the 44 CSS px touch-target guidance in both dimensions. On iPad, divider
   resizing and linked scrolling are unavailable. Remedy for January: shared
   pointer-event handling and a larger touch target, with the desktop hit area
   unchanged.
3. **Two-column Split is effectively desktop-only.** The stacked fallback engages
   below a 964 px container minimum (480 + 420 + 8 px divider + 24 px gaps + 32 px
   padding, as passed by `RoomDesigner`). With the sidebar present, or with the
   drawer layout in force below 1024 px, every iPad viewport lands in the stacked
   fallback. That is correct, non-clipping behaviour rather than a defect; it means
   the January programme needs a touch-appropriate two-panel presentation instead
   of a wider minimum width.

## Immediate architectural conflicts

None that block the January programme. The engineering, geometry, publication and
document authorities are device-independent, the workspace height is already
stated with a dynamic-viewport fallback, and the concerns above are confined to
the application shell height and to two pointer handlers. No change is made at
this stage, and no device-level iPadOS verification has been performed — a
resized desktop browser is not acceptance.
