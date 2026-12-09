// stage1QualificationDisplay.js
// ---------------------------------------------------------------------------
// ADI-03B: presentation of the qualification evidence on Stage 1 cards.
//
// DISPLAY ONLY. Reads the values the qualification already computed and never
// alters a criterion, a threshold, a ranking or an RP22 grade.
//
// Convention: acoustic deviations are shown rounded DOWN to whole dB, the same
// floor the RP22 bass grading applies (floorBassDeviation). Full precision is
// retained in the record. Because flooring can hide a marginal failure of the
// Artcoustic provisional limit (e.g. 6.4 dB shows as 6 dB against a 6 dB
// limit), a failed row whose displayed value does not exceed its limit says so.
// Unavailable evidence reads "Unable to assess", never a dash.
// ---------------------------------------------------------------------------

import { gradeP19 } from "@/components/utils/rp22/bassGradingAuthority";

export const UNABLE_TEXT = "Unable to assess";

const finite = (v) => v !== null && v !== "" && v !== undefined && Number.isFinite(Number(v));

/** Whole dB, rounded down. Null when the value is not available. */
export function floorDb(value) {
  return finite(value) ? Math.floor(Math.abs(Number(value)) + 1e-9) : null;
}

/** Same rounded-down convention; kept as an alias for the card's screening-spread formatter. */
export const roundDb = floorDb;

export function formatDeviationDb(value) {
  const n = floorDb(value);
  return n === null ? UNABLE_TEXT : `±${n} dB`;
}

/** Largest whole-dB RSP deviation still graded RP22 P19 Level 1 or better. */
export function p19LimitWholeDb() {
  let limit = 0;
  for (let db = 0; db <= 30; db += 1) if (gradeP19(db) >= 1) limit = db;
  return limit;
}

function hzText(hz) {
  return finite(hz) ? ` at ${Math.round(Number(hz))} Hz` : "";
}

function seatRow(id, label, summary, limitDb, failed) {
  if (summary === null) return { id, label, status: "none", valueText: "No seats in this group", limitText: "", detail: "" };
  if (!summary || !finite(summary.worstDb)) return { id, label, status: "unable", valueText: UNABLE_TEXT, limitText: "", detail: "" };
  const shown = floorDb(summary.worstDb);
  const marginal = failed && shown <= limitDb;
  return {
    id, label,
    status: failed ? "fail" : "pass",
    valueText: formatDeviationDb(summary.worstDb),
    hzText: hzText(summary.worstHz).trim(),
    limitText: `Limit ±${limitDb} dB`,
    detail: marginal ? "Marginally exceeds the provisional limit" : "",
  };
}

/**
 * The three qualification rows shown identically on every card.
 * @param {object|null} recommendation — verdict from buildRecommendationVerdict
 */
export function buildEvidenceRows(recommendation) {
  const ev = recommendation?.evidence;
  const unable = (id, label) => ({ id, label, status: "unable", valueText: UNABLE_TEXT, limitText: "", detail: "" });
  if (!ev) {
    return [unable("rsp", "RSP from target"), unable("primary", "Worst Primary seat vs RSP"), unable("secondary", "Worst Secondary seat vs RSP")];
  }
  const failed = (parameter, group) => (ev.failures || []).some((f) => f.parameter === parameter && f.group === group);
  const limit = finite(ev.limit) ? Number(ev.limit) : 6;
  const p19 = ev.p19 && finite(ev.p19.deviationDb)
    ? {
        id: "rsp", label: "RSP from target",
        status: failed("P19", "rsp") ? "fail" : "pass",
        valueText: formatDeviationDb(ev.p19.deviationDb),
        hzText: hzText(ev.p19.hz).trim(),
        limitText: `Limit ±${p19LimitWholeDb()} dB (RP22 P19 Level 1)`,
        detail: "",
      }
    : unable("rsp", "RSP from target");
  return [
    p19,
    { ...seatRow("primary", "Worst Primary seat vs RSP", ev.p20?.primary ?? null, limit, failed("P20", "primary")) },
    { ...seatRow("secondary", "Worst Secondary seat vs RSP", ev.p20?.secondary ?? null, limit, failed("P20", "secondary")) },
  ];
}

/** Concise reason a card is recommended or not, from the same rows. */
export function buildVerdictSummary(recommendation) {
  if (!recommendation) return "";
  if (recommendation.status === "unable") return recommendation.reasons?.[0] || UNABLE_TEXT;
  const rows = buildEvidenceRows(recommendation);
  const failedRows = rows.filter((r) => r.status === "fail");
  if (recommendation.status === "recommended") return "All qualification criteria met.";
  if (!failedRows.length) return recommendation.reasons?.[0] || "";
  const names = { rsp: "RSP from target", primary: "Primary seat vs RSP", secondary: "Secondary seat vs RSP" };
  const parts = failedRows.map((r) => {
    const criterion = `${names[r.id]}${r.hzText ? ` ${r.hzText}` : ""}`;
    if (r.detail) return `${criterion} — ${r.detail}`;
    const limit = r.limitText.replace(/^Limit /, "").replace(/ \(.*\)$/, "");
    return `${names[r.id]} ${r.valueText}${r.hzText ? ` ${r.hzText}` : ""} exceeds ${limit}`;
  });
  return `Not met: ${parts.join("; ")}.`;
}

const quantityList = (quantities) => {
  const names = quantities.map((q) => `${q}-sub`);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
};

/**
 * Acoustic ranking sentence for a card: why it holds the top acoustic rank, and
 * which other arrangements it is acoustically equivalent to at the precision
 * shown. Purely acoustic: no statement about quantity, cost or value.
 */
export function buildRankingText(recommendation) {
  const rank = recommendation?.acousticRank;
  if (!rank) return "";
  const parts = [];
  const tier = recommendation.tier;
  if (tier === "best_performing" || tier === "best_available") {
    const secondary = recommendation.evidence?.p20?.secondary
      ? `, Secondary ${formatDeviationDb(rank.score.secondary)}` : "";
    const scope = tier === "best_performing"
      ? "Highest acoustic ranking among the arrangements shown that meet the criteria"
      : "Highest acoustic ranking among the arrangements shown";
    parts.push(`${scope}: RSP/Primary ${formatDeviationDb(rank.score.main)}${secondary}.`);
    if (tier === "best_available") parts.push("The acoustic criteria are not met.");
  }
  if (rank.equivalentQuantities?.length) {
    parts.push(`Acoustically equivalent to the ${quantityList(rank.equivalentQuantities)} arrangement${rank.equivalentQuantities.length > 1 ? "s" : ""} at the precision shown.`);
  }
  return parts.join(" ");
}