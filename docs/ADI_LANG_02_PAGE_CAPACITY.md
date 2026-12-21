# ADI-LANG-02 — page capacity and the commercial narrative word budgets

This note records how the six commercial narrative word budgets were derived, what
was verified, and what was deliberately not done. It is the written finding behind
the numbers in `base44/shared/reportDesignIntent/commercialNarrative.js`.

## What the budgets are for

A commercial observation shares its page with engineering evidence. The budget
exists so that accepted writing can never force a page to grow, never be clipped,
and never displace a parameter result. It is a page protection first and a length
guide second: the targets are guidance, the hard limits are not.

## Where the numbers come from

`src/test/reportPageWordBudget.mjs` measures the printed page from the components
themselves rather than from an estimate: the A4 content box, the report typography
roles (heading, body, caption) as they are actually declared in
`src/components/report/typography/reportTypography.js`, the fixed components the
highlights page always prints, and the copy column width each section is composed
into. One quantity in that model is an explicit estimate — the average characters
per word used to turn a measured column width into a word count — and it is stated
as an estimate in the module so it can be revisited without disturbing anything
else.

## The highlights page

The page carries the three pillars, the parameter rows each pillar states, the
RP22 Performance Overview and the three commercial observations.

- **It is a print FLOW, not a fixed box.** The page is marked `data-print-flow`, so
  when a composition does not fit, the existing REPORT-05B continuation authority
  moves WHOLE sections to a continuation page, repeating the page heading. Nothing
  is scaled down, clipped or split. A pillar is one section — heading, parameter
  results and observation together — so a pillar can never be separated from its
  own commentary.
- **A pillar's hard limit is the capacity of the LIGHTEST composition.** With one
  stated parameter per pillar, the shortest design this page ever prints, 103.8 mm
  is left for the three observations. That is 34.6 mm per observation, and 75 words
  at the page's own copy column. 75 is therefore the hard limit: at the hard limit
  the lightest composition still prints on ONE page, so the writer can never add a
  page to a short design merely by writing more.
- **Heavier compositions continue rather than shrink.** Two or three stated
  parameters per pillar, or seat-scoped rows whose pills wrap, leave less room than
  the observations need. The page then continues and carries its sections over
  whole. No eligible observation is suppressed to save a page, and no type size is
  reduced to make one fit.

An earlier revision used 90 words for the pillars. 90 exceeds the lightest
composition's capacity, so the shortest designs would have continued onto a second
page for the sake of commentary alone. 75 is the number the page supports, and it
was adopted for that reason.

## The other sections

| Section | Target | Hard limit | Why |
|---|---|---|---|
| Design Intent | 130 to 175 | 200 | The limit the single-section Design Intent was already written and accepted to; its page has always carried it. |
| Spatial Resolution | 45 to 70 | 75 | One pillar of the highlights page. |
| Dynamic Range | 45 to 70 | 75 | One pillar of the highlights page. |
| Timbre Matching | 45 to 70 | 75 | One pillar of the highlights page. |
| System & Products | 50 to 80 | 110 | Shares its page with the schedule. |
| The Subwoofer System | 55 to 85 | 110 | Shares its page with the P14 and P18 assessments. |

## What was verified

Seven representative compositions were run through the real REPORT-05B continuation
planner, not a model of it: the lightest design with all three observations at their
hard maximum, heavier designs at two and three stated parameters per pillar, and the
compositions where one or more observations are legitimately omitted. The lightest
case prints on one page at the hard maximum; the heavier cases continue with whole
sections and a repeated page heading.

## What was NOT verified, and is not claimed

This work verifies the continuation PLANNER and the page geometry it composes from.
It does not constitute acceptance of a rendered PDF: no issued document was produced
and inspected for these compositions in this revision. Rendered acceptance remains a
separate step, against a real design, in the exported document.

## What was deliberately not done

- No type size was reduced and no copy column was narrowed to raise a budget.
- No overflow tolerance was increased and no fit guard was weakened.
- No eligible observation is dropped to protect a page count.
- No engineering value, grading rule or parameter presentation was touched.
