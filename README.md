# Base44 App

## Standing requirements

`docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md` is the register of standing
application-wide requirements. Read the sections a change touches before
starting, and treat a violation as a regression defect.

Section 8 records the single source of drawing and engineering truth: the System
Designer owns the physical design, the published engineering evidence owns the
calculated performance, and every downstream document consumes both rather than
recreating them. Reuse the existing drawing, cabinet dimension, geometry,
engineering, scoring and typography authorities before creating anything new.

## ADI engineering principles

Before changing ADI placement, ranking, qualification or recommendation behaviour, read `docs/adi/ADI_ENGINEERING_PRINCIPLES.md` and `docs/adi/engineering-knowledge-register.json`. When an investigation confirms a weakness, record the lesson, evidence, accepted correction and regression test as part of the same work. See `docs/adi/README.md`.

## iPad readiness

Section 11 of the register records IPAD-00. Sound Proof is scheduled for
dedicated iPad development and commercial validation in January 2027, and every
change from now on must leave that objective easier rather than harder. It is a
compatibility constraint on new work, not a mandate for a responsive redesign.

In practice: keep one viewport-height authority (`--workspace-height`, `100dvh`
with a `100vh` fallback) instead of assuming `100vh` is the visible screen; size
new layouts to the space they are given rather than to a desktop resolution;
prefer shared pointer events over mouse-only handlers and keep essential actions
reachable without hover; and never fork engineering, geometry or document
composition for a device. `docs/IPAD_READINESS.md` records the known limitations
carried into the January programme.

## Commercial editorial standard

Section 13 of the register records REPORT-07D.2: client-facing commercial copy is
its own authority, separate from the technical assessment and from internal
engineering diagnostics. The ADI Design Highlights commentary is a library of
complete, pre-authored paragraphs selected by the design's published results;
nothing is assembled at runtime and only verified configuration facts (subwoofer
quantity, assessed seating rows) are substituted. The Client Proposal keeps its
own sales authority and is never briefed with the report's commercial authority.

`docs/REPORT_07D_2R_EDITORIAL_LIBRARY.md` is the approved library for editorial
review: every selectable paragraph with its stable reference and eligibility
condition, the deterministic fallback path for Design Intent, the System &
Products wording options, and the eight review fixtures with the exact customer
text the application produces. Review copy there rather than in the report.
