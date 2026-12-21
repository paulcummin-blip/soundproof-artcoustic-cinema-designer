// report07b3-p18-presentation.test.mjs
// ------------------------------------
// REPORT-07B.3R item 1 — the P18 presentation on the bass capability page
// (page 14 of the Project Report).
//
// The page states the parameter once:
//   · the heading "P18 — LOW-FREQUENCY EXTENSION"
//   · three columns: the predicted extension in Hz, the −3 dB assessment
//     reference, and the published RP22 level as the standard compact pill
//     (L2 in this project), with the grading basis as supporting text beneath it
//   · the extension scale, which already states the achieved frequency
//
// It must not restate the level as a second line, must not repeat the frequency
// in a separate result box, and must read the level and frequency from the
// published result rather than any project's figures.
//
// Run: node --import ./test/_mount-loader.mjs src/test/report07b3-p18-presentation.test.mjs

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The report components are written for the application's JSX runtime, which
// provides React in scope. This harness transforms JSX classically, so the same
// binding is supplied globally before any component module is loaded.
globalThis.React = React;

const { selectClientBassPerformance } = await import("@/components/report/client/selectClientBassPerformance.js");
const { default: PrintBassCapabilityContent } = await import("@/components/report/client/print/PrintBassCapabilityContent.jsx");
const { default: ClientBassCapability } = await import("@/components/report/client/ClientBassCapability.jsx");

let failures = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail === undefined ? "" : `  → ${JSON.stringify(detail)}`}`);
  }
}

// The authoritative Osprey House P18 result: Level 2, 26.232885189… Hz.
const P18_RAW_HZ = 26.232885189361088;

function summaryWith(p18Level, p18Hz) {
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
      18: {
        level: p18Level,
        value: p18Hz,
        formatted: `${Math.floor(p18Hz)} Hz`,
        designHz: Math.floor(p18Hz),
        targetBasis: "minimum",
        isAuthoritative: true,
      },
    },
    project: { reportCounts: {} },
    reportAuthority: { authority_fingerprint: "test", source_type: "preview" },
  };
}

const bassPerformanceFor = (level, hz) => selectClientBassPerformance(summaryWith(level, hz), []);

const printHtml = (level, hz) => renderToStaticMarkup(
  React.createElement(PrintBassCapabilityContent, {
    bassPerformance: bassPerformanceFor(level, hz),
    heading: "Dynamic Range",
  }),
);

const screenHtml = (level, hz) => renderToStaticMarkup(
  React.createElement(ClientBassCapability, { bassPerformance: bassPerformanceFor(level, hz) }),
);

// The P14 progression always draws L1 to L4, so the P18 level is read from the
// P18 block itself rather than from the whole page. The block runs from its own
// heading to the end of the page, so a level stated anywhere inside it is read.
const p18Block = (html) => {
  const index = html.indexOf("P18 — Low-Frequency Extension");
  return index === -1 ? "" : html.slice(index);
};

// The achieved level is the one printed by the standard pill. The scale below it
// prints the published threshold labels (L1 to L4) as scale marks, which are the
// grading boundaries, never the achieved result, so they are not read here.
const p18PillLevels = (html) => [...p18Block(html).matchAll(/data-rp22-capture-label=""[^>]*>(L[1-4])<\/span>/g)]
  .map((match) => match[1]);

console.log("\n1. The printed page states the level once, as the standard RP22 pill");
const printed = printHtml("L2", P18_RAW_HZ);
check("the parameter heading is present", printed.includes("P18 — Low-Frequency Extension"));
check("the standard RP22 pill states the published level", printed.includes(">L2<"));
check("the level is not restated as a second line", printed.includes("P18 — L2") === false);
check("no separate P18 result box is drawn", printed.includes("P18 result") === false);
check("the level is not repeated as callout copy", printed.includes("Level 2") === false);

console.log("\n2. The frequency is stated by the scale alone");
check("the scale still marks the achieved extension", printed.includes("26 Hz"), printed.match(/2[0-9]\s*Hz/g));

console.log("\n3. The on-screen page matches the printed page");
const screen = screenHtml("L2", P18_RAW_HZ);
check("the heading is present", screen.includes("P18 — Low-Frequency Extension"));
check("the standard RP22 pill states the published level", screen.includes(">L2<"));
check("the level is not restated as a second line", screen.includes("P18 — L2") === false);
check("no separate P18 result box is drawn", screen.includes("P18 result") === false);
check("the scale still marks the achieved extension", screen.includes("26 Hz"));

console.log("\n4. The level and frequency are read, never hardcoded");
const other = printHtml("L4", 31.6);
check("a different published level reaches the pill", p18PillLevels(other).join(",") === "L4", p18PillLevels(other));
check("the earlier project's level is absent from the P18 block",
  p18PillLevels(other).includes("L2") === false, p18PillLevels(other));
check("the earlier project's frequency is absent", other.includes("26 Hz") === false);
check("the published frequency reaches the scale", other.includes("31 Hz"), other.match(/3[0-9]\s*Hz/g));

console.log(`\n${failures === 0 ? "ALL P18 PRESENTATION ASSERTIONS PASS" : `${failures} assertion(s) failed`}\n`);
process.exit(failures === 0 ? 0 : 1);