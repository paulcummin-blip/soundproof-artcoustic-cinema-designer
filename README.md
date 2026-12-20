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
