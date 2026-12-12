// stage1PreferenceExplanation.js
// ---------------------------------------------------------------------------
// Wording for the Stage 1 simpler-layout preference (stage1SimplerLayoutPreference).
//
//   preferenceLines        the dealer-facing explanation: natural, client-friendly,
//                          no figures, no thresholds, no commercial language.
//   preferenceDetailLines  the engineering statement for the Detailed acoustic
//                          analysis: the measures, the improvements and the 2 dB
//                          decision threshold.
//
// Presentation only. Reads the preference record; calculates nothing.
// ---------------------------------------------------------------------------

const WORD = { 1: "one", 2: "two", 3: "three", 4: "four" };
const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** "two subwoofers" */
export const subs = (q) => `${WORD[q] ?? q} ${q === 1 ? "subwoofer" : "subwoofers"}`;

/** "two and four subwoofers" */
export function subsList(quantities) {
  const words = quantities.map((q) => WORD[q] ?? String(q));
  const joined = words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words[0];
  return `${joined} ${quantities.length === 1 && quantities[0] === 1 ? "subwoofer" : "subwoofers"}`;
}

// What an additional location gave, in the dealer's words. Response quality (how
// closely a Primary seat follows the target) and consistency (how alike the seats
// are) are different benefits and are described differently.
const BENEFIT = {
  primaryResponse: "a noticeably closer match to the target bass response at the Primary seating",
  primary: "noticeably more consistent bass across the Primary seating",
  secondary: "noticeably more consistent bass across the Secondary seating",
};

/** @returns {string[]} natural-language sentences; empty when there is no preference */
export function preferenceLines(pref) {
  if (!pref) return [];
  const lines = pref.earned.map((e) =>
    `${cap(subs(e.to))} give ${BENEFIT[e.metricId] || BENEFIT.primary} than ${subs(e.from)}.`);
  const traded = pref.notEarned.filter((n) => n.reason === "primary_deterioration");
  const plain = pref.notEarned.filter((n) => n.reason !== "primary_deterioration");
  if (plain.length) {
    const where = pref.earned.length ? ` over ${subs(pref.preferredQuantity)}` : " in this room";
    lines.push(`${cap(subsList(plain.map((n) => n.quantity)))} offer no significant acoustic improvement${where}.`);
  }
  if (traded.length) {
    const secondaryOnly = traded.every((n) => n.metricId === "secondary");
    lines.push(`${cap(subsList(traded.map((n) => n.quantity)))} improve ${secondaryOnly ? "the Secondary seating" : "some Primary seating measures"} only at the expense of ${secondaryOnly ? "the Primary seating" : "others"}, so ADI does not prefer them.`);
  }
  return lines;
}

const db = (x) => Number(x).toFixed(1);
const arrangement = (q) => `${q}-sub`;

/** @returns {string[]} engineering statements with the measures and the decision threshold */
export function preferenceDetailLines(pref) {
  if (!pref) return [];
  const lines = [
    `Number of locations (provisional Artcoustic preference, not an RP22 requirement): an additional location is preferred only when it improves the worst Primary seat's response against the target, the worst Primary seat's consistency with the RSP, or the worst Secondary seat's consistency by at least ${pref.thresholdDb} dB. An improvement that appears only at the RSP, where no Primary seat sits, does not justify an additional location, and no improvement justifies a Primary deterioration of ${pref.primaryDeteriorationLimitDb} dB or more.`,
  ];
  for (const e of pref.earned) {
    lines.push(`The ${arrangement(e.to)} arrangement improves ${e.metric} by ${db(e.improvementDb)} dB over the ${arrangement(e.from)} arrangement, a meaningful improvement.`);
  }
  for (const n of pref.notEarned) {
    const over = `over the ${arrangement(pref.preferredQuantity)} arrangement`;
    if (n.reason === "rsp_only") {
      lines.push(`The ${arrangement(n.quantity)} arrangement improves reference position response by ${db(n.rspImprovementDb)} dB ${over}, but an RSP-only improvement does not justify an additional location (largest Primary or Secondary improvement ${db(n.improvementDb)} dB).`);
    } else if (n.reason === "primary_deterioration") {
      lines.push(`The ${arrangement(n.quantity)} arrangement improves ${n.metric} by ${db(n.improvementDb)} dB ${over} but worsens the worst Primary seat by ${db(Math.abs(n.primaryChangeDb))} dB, which is not accepted.`);
    } else {
      lines.push(`The ${arrangement(n.quantity)} arrangement improves no measure by ${pref.thresholdDb} dB or more ${over} (largest improvement ${db(n.improvementDb)} dB).`);
    }
  }
  return lines;
}