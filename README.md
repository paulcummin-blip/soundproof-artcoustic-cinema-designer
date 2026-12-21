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

## ADI Language

Section 14 of the register records ADI-LANG-01. `base44/shared/adiLanguage/` is the
single shared editorial authority for intelligent customer-facing text: the voice,
the sixteen editorial subjects and a cumulative catalogue of approved editorial
lessons. It governs how an eligible observation is expressed. It never decides what
is true (ADI Engineering Evidence) or what is worth saying (ADI Commercial
Intelligence, which REPORT-07D.3's eligibility rules and PROPOSAL-05's strength
selection own).

It is composed into the prompt of both existing writers, the Client Proposal and the
Technical Report Design Intent, and never into the writer input, so an editorial
revision can never invalidate a fingerprint, a stored narrative or an issued
document. Selection is deterministic and budgeted, so the catalogue can grow without
the prompt growing with it.

ADI-LANGUAGE-01B makes the conditional guidance project-aware. The identity, the
example rule and the permanent editorial principles are always sent and never
consume one of the three specialist lesson positions. The specialist lessons are
ranked from a compact, allow-listed summary of the verified facts the writer already
holds (`projectRelevance.js`): seating, subwoofer deployment, channel and product
configuration, screen and room, published results, and recorded customer or dealer
priorities. Only a stated fact can exclude a lesson, relevance authorises no claim,
and array technology follows only the manufacturer-confirmed seven-model list, recorded
once in the shared product catalogue.

Three suites protect it: `test/adi-lang01b-project-aware-selection.test.mjs`,
`test/adi-lang01b-customer-brief-influence.test.mjs` and
`test/adi-lang01b-product-and-evidence-relevance.test.mjs`.

`docs/ADI_LANGUAGE.md` is the permanent reference. "Add this to ADI Language" is a
recognised development instruction: record the lesson, extract the principle, set
its scope and conditions, approve it, and add it to the catalogue in one place.

## ADI Knowledge

Section 15 of the register records ADI-KNOW-01. `docs/ADI_KNOWLEDGE.md` is the
cumulative master reference for ADI Knowledge: the specialist understanding an
experienced Artcoustic designer brings to a project, classified K1 to K5 and kept
strictly subordinate to the engineering evidence, commercial intelligence and ADI
Language authorities.

It is documentation only. No selector, database, provider call or runtime document
retrieval exists, and nothing in it reaches a writer until a later implementation
stage is separately approved. Its per-publication source notes, including the
Education Library and the manufacturer report, live in `docs/adi/knowledge-review/`
and are indexed by `docs/adi/ADI_KNOWLEDGE_SOURCE_REVIEW.md`.

"Add this to ADI Knowledge" is a recognised development instruction: classify the
observation, cite its source, check it against the existing records, consolidate
rather than duplicate, state its conditions and exclusions, and approve it
explicitly before it can ever be used.
