/**
 * src/test/adi-lang02-page-capacity.test.mjs
 * ------------------------------------------
 * ADI-LANG-02. HOW THE ADI DESIGN HIGHLIGHTS PAGE ACTUALLY CARRIES THREE
 * COMMERCIAL OBSERVATIONS ALONGSIDE ITS COMPLETE ENGINEERING CONTENT.
 *
 * THE QUESTION THIS ANSWERS. Reducing the commercial word budgets cannot by
 * itself rescue a page that has no room left. So the composition has to be
 * established, not assumed: the page is a print FLOW (data-print-flow), and when
 * a composition does not fit, the REPORT-05B continuation authority moves WHOLE
 * sections onto a continuation page. That is the mechanism that carries the
 * commercial observations without shrinking typography, clipping content,
 * dropping engineering results or suppressing an eligible observation.
 *
 * WHAT IS EXERCISED, AND FROM WHERE.
 *   - every height comes from src/test/reportPageWordBudget.mjs, which derives
 *     them from the printing components themselves;
 *   - the page break is decided by the REAL planContinuation() from
 *     src/components/library/reportPageIntegrity.js — the same function the
 *     capture document runs — fed the modelled unit bottoms in CSS pixels at the
 *     same 96 dpi the composer measures in;
 *   - a pillar is ONE section (AdiPillarHighlightsPage: heading, parameter rows
 *     and commentary are one flow child), so a pillar's evidence and its
 *     observation can only ever move together.
 *
 * WHAT IT PROVES.
 *   - the lightest composition (one stated parameter per pillar) prints on ONE
 *     page even with all three observations at their hard maximum, which is why
 *     a pillar's hard limit is 75 words;
 *   - heavier compositions (two or three parameters per pillar, wrapped seat
 *     rows) continue onto a second page, and every section appears exactly once:
 *     nothing is dropped, and no page ever carries only a heading;
 *   - an intentionally omitted observation adds no height and never adds a page;
 *   - no single pillar section is ever taller than a page, so a pillar can always
 *     be moved whole rather than being split or refused.
 *
 * WHAT IT IS NOT. It is not a renderer and it makes no claim about a rendered
 * PDF: it is the deterministic composition model. Rendered verification of the
 * issued document is a separate, named requirement (see the report's own
 * verification notes).
 *
 * Run with the established compatible runner:
 *   node src/test/_p7-run.mjs src/test/adi-lang02-page-capacity.test.mjs
 */

import { describe, expect, it } from 'vitest';
import {
  COMMERCIAL_SECTIONS,
  COMMERCIAL_SECTION_IDS,
} from '../../base44/shared/reportDesignIntent/commercialNarrative.js';
import {
  FLOW_HEIGHT_MM,
  OVERVIEW_MM,
  PAGE,
  PAGE_HEADING_MM,
  PARAMETER_ROW_MM,
  PARAMETER_ROW_WRAPPED_MM,
  PILLAR_HEADING_MM,
  PILLAR_TEXT_WIDTH_MM,
  adiHighlightsCapacity,
  bodyBlockMm,
  wordsForHeight,
} from './reportPageWordBudget.mjs';
import {
  CSS_PX_PER_MM,
  planContinuation,
} from '../../src/components/library/reportPageIntegrity.js';

/* ── The three pillars, in the page's own reading order ───────────────────── */

const PILLAR_KEYS = Object.freeze(['spatial_resolution', 'dynamic_range', 'timbre_matching']);

const sectionFor = (key) => COMMERCIAL_SECTIONS.find((entry) => entry.key === key);
const hardMax = (key) => sectionFor(key).word_limit;
const targetMax = (key) => Number(String(sectionFor(key).target).split('to').pop().trim());
const targetMin = (key) => Number(String(sectionFor(key).target).split('to')[0].trim());

/* ── One pillar section, as the page prints it ────────────────────────────── */

/**
 * The printed height of one pillar section: its heading, its stated parameter
 * rows, then its observation. The observation's 1.5 mm gap and its body copy are
 * inside the section, which is why the two can never be separated by a page break.
 */
function pillarSectionMm({ rows = 1, wrapped = 0, words = 0 }) {
  const wrappedRows = Math.min(Math.max(0, wrapped), rows);
  const plainRows = Math.max(0, rows - wrappedRows);
  const rowsMm = plainRows * PARAMETER_ROW_MM + wrappedRows * PARAMETER_ROW_WRAPPED_MM;
  const commentaryMm = words > 0 ? 1.5 + bodyBlockMm(words, PILLAR_TEXT_WIDTH_MM) : 0;
  return PILLAR_HEADING_MM + rowsMm + commentaryMm;
}

/** The page's flow children, in order: the heading, the three pillars, the overview. */
function composeHighlightsPage({ rows = 1, wrapped = 0, words = 0 }) {
  const wordsFor = (index) => (Array.isArray(words) ? (words[index] || 0) : words);
  return [
    { id: 'heading', kind: 'heading', mm: PAGE_HEADING_MM },
    ...PILLAR_KEYS.map((key, index) => ({
      id: key,
      kind: 'pillar',
      mm: pillarSectionMm({ rows, wrapped, words: wordsFor(index) }),
    })),
    { id: 'overview', kind: 'overview', mm: OVERVIEW_MM },
  ];
}

/* ── The real continuation decision, applied page by page ─────────────────── */

const LIMIT_PX = FLOW_HEIGHT_MM * CSS_PX_PER_MM;

/**
 * Lay the sections out the way the capture document does: the first section that
 * runs past the page moves WHOLE to the next page, and a continuation page
 * restates the page heading (reportContinuationComposer: continuationHeading).
 */
function paginate(sections) {
  const pages = [];
  let rest = [...sections];
  let guard = 0;
  while (rest.length > 0) {
    guard += 1;
    if (guard > 10) throw new Error('the composition did not converge');
    const lead = pages.length > 0
      ? [{ id: 'continued-heading', kind: 'heading', mm: PAGE_HEADING_MM }]
      : [];
    const units = [];
    let y = 0;
    [...lead, ...rest].forEach((section, index) => {
      if (index > 0) y += PAGE.sectionGapMm;
      y += section.mm;
      units.push({ bottom: y * CSS_PX_PER_MM });
    });
    const cut = planContinuation(units, LIMIT_PX);
    if (cut <= 0) {
      pages.push(rest);
      break;
    }
    if (cut <= lead.length) {
      throw new Error(`"${rest[0].id}" is taller than a page and cannot be moved whole`);
    }
    pages.push(rest.slice(0, cut - lead.length));
    rest = rest.slice(cut - lead.length);
  }
  return pages;
}

const idsOn = (pages) => pages.flat().filter((section) => section.kind !== 'heading').map((s) => s.id);

/** The height a page's own sections occupy, gaps included. */
const usedMm = (sections) => sections.reduce((total, section, index) => total + section.mm + (index > 0 ? PAGE.sectionGapMm : 0), 0);

/* ── The representative cases ─────────────────────────────────────────────── */

const CASES = [
  {
    name: 'one qualifying parameter per pillar, all three observations at typical length',
    compose: () => composeHighlightsPage({ rows: 1, words: targetMax('spatial_resolution') }),
    pages: 1,
  },
  {
    name: 'one qualifying parameter per pillar, all three observations at their hard maximum',
    compose: () => composeHighlightsPage({ rows: 1, words: hardMax('spatial_resolution') }),
    pages: 1,
  },
  {
    name: 'one qualifying parameter per pillar, all three observations at the short end of the target',
    compose: () => composeHighlightsPage({ rows: 1, words: targetMin('spatial_resolution') }),
    pages: 1,
  },
  {
    name: 'two qualifying parameters per pillar, all three observations at typical length',
    compose: () => composeHighlightsPage({ rows: 2, words: targetMax('spatial_resolution') }),
    pages: 2,
  },
  {
    name: 'two qualifying parameters per pillar, all three observations at their hard maximum',
    compose: () => composeHighlightsPage({ rows: 2, words: hardMax('spatial_resolution') }),
    pages: 2,
  },
  {
    name: 'three qualifying parameters per pillar, all three observations at typical length',
    compose: () => composeHighlightsPage({ rows: 3, words: targetMax('spatial_resolution') }),
    pages: 2,
  },
  {
    name: 'three qualifying parameters per pillar, all three observations at their hard maximum',
    compose: () => composeHighlightsPage({ rows: 3, words: hardMax('spatial_resolution') }),
    pages: 2,
  },
  {
    name: 'the maximum supported engineering content: three parameters per pillar with every seat row wrapped',
    compose: () => composeHighlightsPage({ rows: 3, wrapped: 3, words: hardMax('spatial_resolution') }),
    pages: 3,
  },
  {
    name: 'one observation intentionally omitted, the other two at typical length',
    compose: () => composeHighlightsPage({
      rows: 2,
      words: [targetMax('spatial_resolution'), 0, targetMax('timbre_matching')],
    }),
    pages: 2,
  },
  {
    name: 'every observation intentionally omitted: the page prints its evidence and its overview only',
    compose: () => composeHighlightsPage({ rows: 2, words: 0 }),
    pages: 1,
  },
];

describe('ADI-LANG-02: the ADI Design Highlights page carries evidence and observation together', () => {
  for (const testCase of CASES) {
    it(testCase.name, () => {
      const sections = testCase.compose();
      const pages = paginate(sections);

      // The number of pages the composition actually needs.
      expect(pages.length).toBe(testCase.pages);

      // Every section is printed exactly once, in order: continuation moves
      // content, it never duplicates or discards it.
      expect(idsOn(pages)).toEqual(sections.filter((s) => s.kind !== 'heading').map((s) => s.id));

      // No page carries more than a page, and no page is left holding only a heading.
      for (const page of pages) {
        expect(usedMm(page)).toBeLessThanOrEqual(FLOW_HEIGHT_MM + 0.1);
        const substantive = page.filter((section) => section.kind !== 'heading');
        expect(substantive.length).toBeGreaterThan(0);
      }

      // A pillar is one section: its heading, its results and its observation are
      // never separated, because they are never separate units of the flow.
      const pillarSections = pages.flat().filter((section) => section.kind === 'pillar');
      expect(pillarSections.map((section) => section.id)).toEqual([...PILLAR_KEYS]);
    });
  }

  it('leaves a page that fits completely untouched', () => {
    // REPORT-05B moves only what does not fit: a composition inside one page
    // produces one page, with every section on it.
    const pages = paginate(composeHighlightsPage({ rows: 1, words: hardMax('spatial_resolution') }));
    expect(pages.length).toBe(1);
    expect(pages[0].map((section) => section.id)).toEqual(['heading', ...PILLAR_KEYS, 'overview']);
  });

  it('never moves the page heading away from its content', () => {
    // planContinuation leaves the first unit in place, so the heading can never
    // end a page on its own.
    const pages = paginate(composeHighlightsPage({ rows: 3, words: hardMax('spatial_resolution') }));
    expect(pages[0][0].id).toBe('heading');
    expect(pages[0].length).toBeGreaterThan(1);
  });

  it('keeps an intentionally omitted observation out of the composition entirely', () => {
    const withOmission = composeHighlightsPage({ rows: 2, words: [70, 0, 70] });
    const withAllThree = composeHighlightsPage({ rows: 2, words: [70, 70, 70] });
    const omitted = withOmission.find((section) => section.id === 'dynamic_range');
    const stated = withAllThree.find((section) => section.id === 'dynamic_range');
    expect(omitted.mm).toBeLessThan(stated.mm);
    // It contributes no commentary height at all: the section is its heading and
    // its results, exactly as if no observation had been asked for.
    expect(omitted.mm).toBe(pillarSectionMm({ rows: 2, words: 0 }));
    // Omitting an observation never adds a page.
    expect(paginate(withOmission).length).toBeLessThanOrEqual(paginate(withAllThree).length);
  });

  it('can always move a pillar whole, because no pillar section is taller than a page', () => {
    const tallest = pillarSectionMm({ rows: 3, wrapped: 3, words: hardMax('spatial_resolution') });
    expect(tallest).toBeLessThan(FLOW_HEIGHT_MM);
    // With room to spare for a continuation page's repeated heading.
    expect(tallest + PAGE_HEADING_MM + PAGE.sectionGapMm).toBeLessThan(FLOW_HEIGHT_MM);
  });
});

describe('ADI-LANG-02: the pillar budgets are the page capacity, not a preference', () => {
  it('sets a pillar hard limit to the space one pillar has on the lightest composition', () => {
    // One stated parameter per pillar is the shortest design this page prints.
    // Whatever is left over is what a pillar may occupy, and the hard limit is
    // exactly that: at the limit the lightest composition still prints on one page.
    const capacity = adiHighlightsCapacity({ paramsPerPillar: 1 });
    const perPillarWords = wordsForHeight(capacity.commentaryMm / 3, PILLAR_TEXT_WIDTH_MM);
    expect(capacity.overflowMm).toBe(0);
    expect(perPillarWords).toBe(75);
    for (const key of PILLAR_KEYS) {
      expect(hardMax(key)).toBe(perPillarWords);
    }
  });

  it('keeps every target inside its hard limit, so the guidance can never break the page', () => {
    for (const entry of COMMERCIAL_SECTIONS) {
      expect(targetMax(entry.key)).toBeLessThanOrEqual(entry.word_limit);
      expect(targetMin(entry.key)).toBeLessThan(targetMax(entry.key));
    }
  });

  it('states the two heavier compositions as continuation, never as a smaller budget', () => {
    // Two parameters per pillar leaves less room than the three observations need,
    // and three parameters per pillar leaves none at all. Both are answered by the
    // continuation authority, not by reducing the writing or the typography.
    const two = adiHighlightsCapacity({ paramsPerPillar: 2 });
    const three = adiHighlightsCapacity({ paramsPerPillar: 3 });
    expect(two.commentaryMm).toBeGreaterThan(0);
    expect(wordsForHeight(two.commentaryMm / 3, PILLAR_TEXT_WIDTH_MM)).toBeLessThan(hardMax('spatial_resolution'));
    expect(three.commentaryMm).toBe(0);
    expect(three.overflowMm).toBeGreaterThan(0);
    // The engineering content of the three-parameter page is itself already a
    // continuation case, before any commercial copy is added.
    expect(paginate(composeHighlightsPage({ rows: 3, words: 0 })).length).toBe(2);
  });

  it('explains the page count of the two heaviest compositions', () => {
    // THREE STATED PARAMETERS, PLAIN ROWS. Two pillar sections share the page with
    // the heading; the third pillar and the overview follow on a continuation page.
    const plain = pillarSectionMm({ rows: 3, words: targetMax('spatial_resolution') });
    expect(PAGE_HEADING_MM + PAGE.sectionGapMm + 2 * plain + PAGE.sectionGapMm)
      .toBeLessThanOrEqual(FLOW_HEIGHT_MM);
    expect(PAGE_HEADING_MM + PAGE.sectionGapMm + 3 * plain + 2 * PAGE.sectionGapMm)
      .toBeGreaterThan(FLOW_HEIGHT_MM);

    // THREE STATED PARAMETERS, EVERY SEAT ROW WRAPPED. A pillar section is now tall
    // enough that two of them plus a continuation page's repeated heading no longer
    // share a page, so each page carries one pillar and the overview closes the
    // last. The white space that leaves is the accepted consequence of never
    // splitting, shrinking or clipping a section: it is white space, not a cut, and
    // no engineering result is displaced by it.
    const wrapped = pillarSectionMm({ rows: 3, wrapped: 3, words: hardMax('spatial_resolution') });
    expect(PAGE_HEADING_MM + PAGE.sectionGapMm + 2 * wrapped + PAGE.sectionGapMm)
      .toBeGreaterThan(FLOW_HEIGHT_MM);
    expect(wrapped + PAGE_HEADING_MM + PAGE.sectionGapMm).toBeLessThanOrEqual(FLOW_HEIGHT_MM);
  });

  it('leaves the Design Intent its own page and its own limit', () => {
    // The Design Intent does not share the pillar page, so it is not part of the
    // three-way split: it keeps the limit it has always been written to.
    expect(sectionFor('design_intent').word_limit).toBe(200);
    expect(COMMERCIAL_SECTION_IDS.filter((id) => PILLAR_KEYS.includes(id)).length).toBe(3);
  });
});