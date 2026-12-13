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
  // Practical placement judgement (adi-practical-2).
  foundation: "a materially stronger low-frequency foundation across the seating",
  upperBass: "a noticeably smoother upper-bass response across the seating",
  consistency: "materially more consistent low-frequency bass from seat to seat",
};

// An unresolved shared upper-bass cancellation is never dismissed: it is named,
// in the crossover region where commissioning adjustments are available.
const concernClause = (c) => (c?.hz
  ? (c.region === "foundation"
    ? `, although a deeper low-frequency depression near ${Math.round(c.hz)} Hz remains at some seats`
    : `, although a deeper upper-bass depression near ${Math.round(c.hz)} Hz remains to be reviewed during commissioning`)
  : "");

// Practical observations about an arrangement in a lower presentation state
// (stage1PracticalAdvice): what it does better and what it still shows, stated plainly.
const NOTE_BENEFIT = {
  foundation: "a materially stronger low-frequency foundation across the seating",
  "primary.foundation": "a materially stronger low-frequency foundation at the Primary seating",
  "secondary.foundation": "a materially stronger low-frequency foundation at the Secondary seating",
  consistency: "materially more consistent low-frequency bass from seat to seat",
  upperBass: "a noticeably smoother upper-bass response across the seating",
  "primary.upperBass": "a noticeably smoother upper-bass response at the Primary seating",
  "secondary.upperBass": "a noticeably smoother upper-bass response at the Secondary seating",
};

/** @returns {{ gives: string, but: string }} the clauses of one practical note; `but` is "" when there is no concern */
export function practicalNoteClauses(note) {
  const gives = NOTE_BENEFIT[note?.benefit?.id] || "";
  const c = note?.concern;
  let but = "";
  if (c) {
    if (c.id === "consistency") but = "less consistent low-frequency bass from seat to seat";
    else {
      const what = c.region === "foundation" ? "low-frequency depression" : "upper-bass cancellation";
      but = `a deeper ${what}${c.hz ? ` near ${Math.round(c.hz)} Hz` : ""} ${c.seatCount > 0 || c.id.startsWith("cancellation.") ? "affects some seats" : "remains across the seating"}`;
    }
  }
  return { gives, but };
}

const IMPROVES = {
  primaryResponse: "the Primary seating's match to the target",
  primary: "Primary seating consistency",
  secondary: "Secondary seating consistency",
};

const WEAKER_SIDE = {
  foundation: "a deeper shared low-frequency deficiency",
  upperBass: "a deeper shared upper-bass cancellation",
  primarySeatFoundation: "a deeper low-frequency depression at a Primary seat",
  primarySeatUpperBass: "a deeper upper-bass depression at a Primary seat",
  consistency: "less consistent low-frequency bass from seat to seat",
};
const WEAKER_DETAIL = {
  foundation: "shared low-frequency depression",
  upperBass: "shared upper-bass cancellation",
  primarySeatFoundation: "low-frequency depression at a Primary seat",
  primarySeatUpperBass: "upper-bass depression at a Primary seat",
  consistency: "seat-to-seat spread below 80 Hz",
};

/** @returns {string[]} natural-language sentences; empty when there is no preference */
export function preferenceLines(pref) {
  if (!pref) return [];
  const lines = pref.earned.map((e) =>
    `${cap(subs(e.to))} give ${BENEFIT[e.metricId] || BENEFIT.primary} than ${subs(e.from)}${concernClause(e.concern)}.`);
  const traded = pref.notEarned.filter((n) => n.reason === "primary_deterioration");
  const practicalWeaker = pref.notEarned.filter((n) => n.reason === "practical_weaker");
  const plain = pref.notEarned.filter((n) => n.reason !== "primary_deterioration" && n.reason !== "practical_weaker");
  practicalWeaker.forEach((n) => {
    lines.push(`${cap(subs(n.quantity))} improve ${IMPROVES[n.metricId] || "seating consistency"} but leave ${WEAKER_SIDE[n.practicalSide]}, so ADI does not prefer ${n.quantity === 1 ? "it" : "them"} over ${subs(pref.preferredQuantity)}; ${n.quantity === 1 ? "it remains" : "they remain"} available to review.`);
  });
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
    if (e.metricId === "foundation" || e.metricId === "upperBass" || e.metricId === "consistency") {
      const where = e.metricId === "foundation" ? "reduces the shared low-frequency depression"
        : e.metricId === "upperBass" ? "reduces the shared upper-bass cancellation" : "reduces the worst seat-to-seat spread below 80 Hz";
      lines.push(`The ${arrangement(e.to)} arrangement ${where}${e.hz ? ` near ${Math.round(e.hz)} Hz` : ""} by ${db(e.improvementDb)} dB over the ${arrangement(e.from)} arrangement, a material practical difference (practical placement judgement).${e.concern?.hz ? ` A deeper ${e.concern.region === "foundation" ? "low-frequency" : "upper-bass"} depression near ${Math.round(e.concern.hz)} Hz remains at some seats and is not dismissed.` : ""}`);
      continue;
    }
    lines.push(`The ${arrangement(e.to)} arrangement improves ${e.metric} by ${db(e.improvementDb)} dB over the ${arrangement(e.from)} arrangement, a meaningful improvement.`);
    (e.conflicts || []).forEach((x) => {
      const what = WEAKER_DETAIL[x.side] || `${x.side.startsWith("secondary") ? "Secondary" : "Primary"} seat depression`;
      lines.push(x.resolution === "outweighed"
        ? `Practical weighing: the ${what}${x.hz ? ` near ${Math.round(x.hz)} Hz` : ""} is ${db(x.deltaDb)} dB deeper, but a larger and at least as broad benefit at equal or higher seat priority outweighs it, so it does not hold the improvement back.`
        : `Practical weighing: the ${what}${x.hz ? ` near ${Math.round(x.hz)} Hz` : ""} is ${db(x.deltaDb)} dB deeper; no practical benefit or concern is defensibly more significant than the other, so the measured improvement is retained and the concern stated.`);
    });
  }
  for (const n of pref.notEarned) {
    const over = `over the ${arrangement(pref.preferredQuantity)} arrangement`;
    if (n.reason === "rsp_only") {
      lines.push(`The ${arrangement(n.quantity)} arrangement improves reference position response by ${db(n.rspImprovementDb)} dB ${over}, but an RSP-only improvement does not justify an additional location (largest Primary or Secondary improvement ${db(n.improvementDb)} dB).`);
    } else if (n.reason === "primary_deterioration") {
      lines.push(`The ${arrangement(n.quantity)} arrangement improves ${n.metric} by ${db(n.improvementDb)} dB ${over} but worsens the worst Primary seat by ${db(Math.abs(n.primaryChangeDb))} dB, which is not accepted.`);
    } else if (n.reason === "practical_weaker") {
      const where = WEAKER_DETAIL[n.practicalSide] || "practical response";
      lines.push(`The ${arrangement(n.quantity)} arrangement improves ${n.metric} by ${db(n.improvementDb)} dB ${over} but leaves a ${where}${n.practicalHz ? ` near ${Math.round(n.practicalHz)} Hz` : ""} ${db(n.practicalDeficiencyDb)} dB ${n.practicalSide === "consistency" ? "worse" : "deeper"}. An improvement is not traded against a weaker practical response; the arrangement remains available to review.`);
    } else {
      lines.push(`The ${arrangement(n.quantity)} arrangement improves no measure by ${pref.thresholdDb} dB or more ${over} (largest improvement ${db(n.improvementDb)} dB).`);
    }
  }
  return [...lines, ...practicalEvidenceLines(pref)];
}

const placeOf = (f) => `${Math.round(f.hz)} Hz, ${db(f.depthDb)} dB`;

/** Engineering Mode: what the practical placement judgement read for each compared arrangement. */
function practicalEvidenceLines(pref) {
  const rows = (pref.practical || []).filter((p) => p.available);
  if (!rows.length) return [];
  const lines = [
    "Practical placement judgement (adi-practical-2, provisional Artcoustic diagnostics, not RP22 requirements): the 1/3-octave response of every occupied seat, Primary and Secondary, and of the RSP is read. The depth of the shared depression and of each seat's own depression is compared in the low-frequency foundation (below the crossover floor and the room's transition frequency) and in the upper bass, where phase, delay and crossover are commissioning levers; correctability is not assumed. The seat-to-seat spread below 80 Hz is read on its own. Broad cancellations (at least 10 dB deep and 10 Hz wide) are listed with the seats they affect. It changes no qualification result, tier or RP22 grade.",
  ];
  for (const p of rows) {
    const parts = [
      p.foundationShared ? `shared low-frequency depression ${placeOf(p.foundationShared)}` : "no shared low-frequency depression",
      p.upperBassShared ? `shared upper-bass cancellation ${placeOf(p.upperBassShared)}` : "no shared upper-bass cancellation",
    ];
    if (p.consistency?.occupied) parts.push(`seat-to-seat spread below 80 Hz mean ${db(p.consistency.occupied.meanDb)} dB, worst ${db(p.consistency.occupied.maxDb)} dB`);
    ["primary", "secondary"].forEach((g) => {
      const w = [p.seatWorst?.[g]?.foundation, p.seatWorst?.[g]?.upperBass].filter(Boolean).sort((a, b) => b.depthDb - a.depthDb)[0];
      if (w) parts.push(`worst ${g} seat ${w.seatId.replace("seat-", "")} ${placeOf(w)}`);
    });
    p.cancellations.forEach((c) => parts.push(`broad cancellation ${Math.round(c.hz)} Hz (${Math.round(c.startHz)}-${Math.round(c.endHz)} Hz) ${db(c.depthDb)} dB, ${c.scope === "shared" ? "shared" : "seat-dependent"}${c.seatIds.length ? ` at ${c.seatIds.map((s) => s.replace("seat-", "")).join(", ")}` : ""}`));
    if (p.sharedPeaks.length) parts.push(`shared peak ${p.sharedPeaks.map((s) => `${Math.round(s.hz)} Hz`).join(", ")}`);
    if (p.narrowCount) parts.push(`${p.narrowCount} narrow cancellation${p.narrowCount === 1 ? "" : "s"} of limited influence`);
    lines.push(`${arrangement(p.quantity)}: ${parts.join("; ")} (transition ${Math.round(p.transitionHz)} Hz).`);
  }
  return lines;
}