// report07b3-p18-result-box-render.test.mjs
// ------------------------------------------
// REPORT-07B.3 defect: the P18 result box on the bass capability page (page 14
// of the Project Report) printed empty while the extension scale below it marked
// the achieved extension correctly.
//
// The reader test (report07-p18-result-box.test.mjs) proves the published value
// resolves. This test proves the RENDER: the page that is actually printed and
// captured is composed from the published bass authority, and the box it draws
// states the achieved extension and the published level.
//
// Two shapes are covered, because both are published by the app:
//   1. the extension is published numerically and with display text
//   2. the display text is the not-stated marker ("—") while the value is
//      published — the shape that produced the empty box
//
// Run: node --import ./test/_mount-loader.mjs src/test/report07b3-p18-result-box-render.test.mjs

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { selectClientBassPerformance } from "@/components/report/client/selectClientBassPerformance.js";
import PrintBassCapabilityContent from "@/components/report/client/print/PrintBassCapabilityContent.jsx";

let failures = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail === undefined ? "" : `  → ${JSON.stringify(detail)}`}`);
  }
}

// The authoritative Osprey House P18 result: Level 2, 26.232885189… Hz, 26 Hz.
const P18_RAW_HZ = 26.232885189361088;

function summaryWith(p18Row) {
  return {
    roomResultsByParameter: {
      14: {
        level: "L3",
        achievedCapabilityDb: 105.4,
        requestedTargetDb: 100,
        headroomOrShortfallDb: 5.4,
        pass: true,
        targetBasis: "minimum",
        isAuthoritative: true,
      },
      18: p18Row,
    },
    project: { reportCounts: {} },
    reportAuthority: { authority_fingerprint: "test", source_type: "preview" },
  };
}

function renderPage(summary) {
  const bassPerformance = selectClientBassPerformance(summary, []);
  return renderToStaticMarkup(
    React.createElement(PrintBassCapabilityContent, {
      bassPerformance,
      heading: "Dynamic Range",
    }),
  );
}

const boxValue = (html) => {
  const index = html.indexOf("P18 result");
  if (index === -1) return null;
  const rest = html.slice(index);
  const match = rest.match(/<\/div><div[^>]*>([^<]*)<\/div>/);
  return match ? match[1] : null;
};

console.log("\n1. The printed box states the published extension and level");
const stated = renderPage(summaryWith({
  level: "L2",
  value: P18_RAW_HZ,
  formatted: "26 Hz",
  designHz: 26,
  targetBasis: "minimum",
  isAuthoritative: true,
}));
check("the box states the result", boxValue(stated) === "26 Hz · Level 2", boxValue(stated));
check("the extension scale still marks the same extension",
  stated.includes("26 Hz"), true);

console.log("\n2. A not-stated display text never empties the box");
const masked = renderPage(summaryWith({
  level: "L2",
  value: P18_RAW_HZ,
  formatted: "—",
  designHz: 26,
  targetBasis: "minimum",
  isAuthoritative: true,
}));
check("the box states the result, not a dash", boxValue(masked) === "26 Hz · Level 2", boxValue(masked));
check("no dash reaches the box", /P18 result[\s\S]{0,400}—/.test(masked) === false);

console.log("\n3. A publication that states only text still fills the box");
const textOnly = renderPage(summaryWith({
  level: "L2",
  valueText: "26 Hz",
  formatted: "26 Hz",
  targetBasis: "minimum",
  isAuthoritative: true,
}));
check("the box states the text result", boxValue(textOnly) === "26 Hz · Level 2", boxValue(textOnly));

console.log(`\n${failures === 0 ? "ALL P18 RESULT-BOX RENDER ASSERTIONS PASS" : `${failures} assertion(s) failed`}\n`);
process.exit(failures === 0 ? 0 : 1);