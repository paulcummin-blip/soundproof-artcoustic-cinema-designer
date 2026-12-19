import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const styles = await readFile(
  new URL("../src/components/report/ReportPrintStyles.jsx", import.meta.url),
  "utf8",
);
const scorecard = await readFile(
  new URL("../src/components/report/technical/TechnicalAsdrScorecard.jsx", import.meta.url),
  "utf8",
);
const seatScoreGrid = await readFile(
  new URL("../src/components/report/technical/AsdrSeatScoreGrid.jsx", import.meta.url),
  "utf8",
);
const performanceSummary = await readFile(
  new URL("../src/components/report/technical/TechnicalPerformanceSummary.jsx", import.meta.url),
  "utf8",
);
const recommendations = await readFile(
  new URL("../src/components/report/technical/TechnicalAsdrRecommendations.jsx", import.meta.url),
  "utf8",
);
const parameterPage = await readFile(
  new URL("../src/components/report/technical/TechnicalParameterPage.jsx", import.meta.url),
  "utf8",
);
const parameterGrid = await readFile(
  new URL("../src/components/report/RP22ReportParameterGrid.jsx", import.meta.url),
  "utf8",
);

test("RP22 results and ASDR scores each stay on their own page", () => {
  assert.match(recommendations, /className="tech-asdr-recommendations"/);
  assert.match(recommendations, /className="tech-rec-columns"/);
  // The ASDR page carries the proprietary rating only: the three scoped scores
  // and the per-seat score grid, with no RP22 / RP23 category floor.
  assert.match(scorecard, /AsdrSeatingSummary/);
  assert.match(scorecard, /AsdrSeatScoreGrid/);
  assert.doesNotMatch(scorecard, /AsdrCategorySection/);
  assert.doesNotMatch(scorecard, /no lower than/);
  // The RP22 Performance Summary page carries the four category floor results
  // and none of the ASDR scores.
  assert.match(performanceSummary, /className="tech-asdr-categories"/);
  assert.match(performanceSummary, /AsdrCategorySection/);
  assert.doesNotMatch(performanceSummary, /ScopedAsdrSummary|AsdrSeatScoreGrid/);
  // The per-seat ASDR grid is the ASDR page's own component.
  // REPORT-05B: each seating row is its own print-flow group (no wrapper), so a
  // large seating plan continues row by row instead of clipping.
  assert.match(seatScoreGrid, /data-print-group="asdr-seat-rows"/);
  // Old per-parameter scorecard table is gone
  assert.doesNotMatch(scorecard, /tech-asdr-scorecard-row/);
  assert.doesNotMatch(scorecard, /tech-asdr-scorecard-group/);
  // Print styles keep recommendations and each category section together
  assert.match(styles, /\.tech-asdr-recommendations[\s\S]*?break-inside:\s*avoid\s*!important/);
  assert.match(styles, /\.tech-asdr-category-section[\s\S]*?break-inside:\s*avoid\s*!important/);
  assert.match(styles, /\.tech-asdr-seating-summary[\s\S]*?break-inside:\s*avoid\s*!important/);
});

test("technical parameter pages keep three compact atomic cards inside one A4 frame", () => {
  assert.match(parameterGrid, /TECHNICAL_PARAMETER_CARDS_PER_PAGE\s*=\s*3/);
  assert.match(parameterPage, /breakInside:\s*"avoid"/);
  assert.match(parameterPage, /pageBreakInside:\s*"avoid"/);
  assert.match(parameterPage, /className="tech-param-page__cards"/);
  assert.match(parameterPage, /gap:\s*"3mm"/);
  assert.match(styles, /\.tech-param-page:not\(:last-child\)[\s\S]*?break-after:\s*page/);
  assert.doesNotMatch(styles, /\.tech-param-page\s*\+\s*\.tech-param-page[\s\S]*?break-before:\s*page/);
  assert.match(styles, /\.tech-param-page,[\s\S]*?height:\s*272mm\s*!important;[\s\S]*?max-height:\s*272mm\s*!important;[\s\S]*?overflow:\s*hidden\s*!important;/);
  assert.match(styles, /\.tech-param-page__cards[\s\S]*?\.tech-param-card[\s\S]*?break-inside:\s*avoid-page\s*!important/);
});