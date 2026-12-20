/**
 * designRatingPresentation.js
 * ---------------------------
 * Pure presentation helper for the Artcoustic System Design Rating.
 *
 * Maps the existing canonical calculateRoomDesignRating() numerical result
 * to client-facing designations, a Design Performance Index, a supporting
 * performance sentence, and per-category qualitative summaries.
 *
 * Pure: no React, no UI, no side effects. Does NOT recalculate any score,
 * weight, level, or recommendation. Consumes only the existing
 * `displayPercentage` and `contributions` from calculateRoomDesignRating().
 *
 * ── Failure logic (failure-driven, NOT index-driven) ──────────────────────
 * "Design Improvement Recommended" is shown ONLY when an active, definitively
 * scored system-design parameter has FAIL as its authoritative result.
 * An RP22 Level 1 (L1) result is a valid achieved performance level and is
 * NEVER treated as a failure.
 *
 * Overall room designation resolves in this order:
 *   1. Any contribution with FAIL  → "Design Improvement Recommended"
 *   2. Otherwise, Design Performance Index maps to overall bands:
 *        120+       → Exceptional Performance
 *        95–119      → Reference Performance
 *        80–94       → Excellent Performance
 *        60–79       → High Performance
 *        below 60    → Good Performance
 *   3. Category ceiling: the lowest governing predominant category level
 *      caps the headline so the index cannot overclaim relative to the
 *      visible category summaries:
 *        lowest L1   → maximum Good Performance
 *        lowest L2   → maximum High Performance
 *        lowest L3   → maximum Reference Performance
 *        all L4      → maximum Exceptional Performance
 *      The final designation is the lower (more conservative) of the
 *      index-derived designation and the category ceiling.
 */

import {
  TECHNICAL_DESIGN_INDEX_LABEL,
  formatDesignIndex,
  readDesignIndexForDisplay,
} from "./designIndexDisplay";

const FAIL_LABEL = "Design Improvement Recommended";

// ── Overall room designation bands (additive Design Performance Index) ─────
// These bands apply to the overall room Design Performance Index only.
// Category cards retain their own percentage-based bands (INDEX_BANDS below).
// Kept in ONE shared helper so they can be calibrated against real projects.
const OVERALL_INDEX_BANDS = [
  { min: 120, label: "Exceptional Performance" },
  { min: 95, label: "Reference Performance" },
  { min: 80, label: "Excellent Performance" },
  { min: 60, label: "High Performance" },
  { min: 0, label: "Good Performance" },
];

// ── Category ceiling mapping (predominant level → max headline) ───────────
// The lowest governing predominant category level caps the qualitative
// headline so the Design Performance Index cannot overclaim relative to
// the visible category summaries. See getRoomDesignRatingDesignation.
const CEILING_BY_LEVEL = {
  L4: "Exceptional Performance",
  L3: "Reference Performance",
  L2: "High Performance",
  L1: "Good Performance",
};

// Designation rank for "lower of" comparison (index designation vs ceiling).
const DESIGNATION_RANK = {
  "Good Performance": 0,
  "High Performance": 1,
  "Excellent Performance": 2,
  "Reference Performance": 3,
  "Exceptional Performance": 4,
};

// ── Category card bands (percentage-based, unchanged) ──────────────────────
// Used by getCategorySummaries for Spatial Resolution, Dynamic Range and
// Timbre Matching. These are NOT used for the overall room designation.
const INDEX_BANDS = [
  { min: 80, label: "Exceptional Performance" },
  { min: 70, label: "Reference Performance" },
  { min: 65, label: "Excellent Performance" },
  { min: 50, label: "High Performance" },
  { min: 0, label: "Good Performance" },
];

/**
 * Pure Design Performance Index → band mapping for CATEGORY cards only.
 * Uses the legacy percentage-based bands. The overall room designation
 * uses getOverallDesignationFromIndex() via getRoomDesignRatingDesignation().
 * @param {number|null|undefined} displayPercentage
 * @returns {string|null}
 */
export function getDesignRatingDesignation(displayPercentage) {
  const v = Number(displayPercentage);
  if (!Number.isFinite(v)) return null;
  for (const band of INDEX_BANDS) {
    if (v >= band.min) return band.label;
  }
  return "Good Performance";
}

/**
 * Map an additive Design Performance Index to the overall room designation.
 * @param {number|null|undefined} index
 * @returns {string|null}
 */
function getOverallDesignationFromIndex(index) {
  const v = Number(index);
  if (!Number.isFinite(v)) return null;
  for (const band of OVERALL_INDEX_BANDS) {
    if (v >= band.min) return band.label;
  }
  return "Good Performance";
}

/**
 * The additive Design Performance Index: round(actualPoints / 10), clamped ≥ 0.
 * Accepts either a rating object (preferred) or a legacy number.
 * Never displayed with a % symbol, /100, or "out of 100" wording.
 * @param {Object|number|null|undefined} roomDesignRatingOrValue
 * @returns {number|null}
 */
export function getDesignPerformanceIndex(roomDesignRatingOrValue) {
  if (roomDesignRatingOrValue == null) return null;
  // Rating object (preferred path)
  if (typeof roomDesignRatingOrValue === "object") {
    if (Number.isFinite(roomDesignRatingOrValue.designPerformanceIndex)) {
      return Math.max(0, Math.round(roomDesignRatingOrValue.designPerformanceIndex));
    }
    const actualPoints = Number(roomDesignRatingOrValue.actualPoints);
    if (Number.isFinite(actualPoints)) {
      return Math.max(0, Math.round(actualPoints / 10));
    }
    return null;
  }
  // Legacy number fallback
  const v = Number(roomDesignRatingOrValue);
  if (!Number.isFinite(v)) return null;
  return Math.max(0, Math.round(v));
}

// ── Level parsing / aggregation ─────────────────────────────────────────────

const LEVEL_ORDER = ["L4", "L3", "L2", "L1", "FAIL"];
const DIST_RE = /(\d+)\s*[×x]\s*(L[1-4]|FAIL)/g;

/**
 * Parse a resultLevel that may be a single level ("L4") or a seat-scope
 * distribution string ("3×L4 · 2×L3 · 1×L1") into per-level counts.
 */
function parseLevelCounts(resultLevel) {
  if (!resultLevel || typeof resultLevel !== "string") return {};
  const trimmed = resultLevel.trim();
  if (/^(L[1-4]|FAIL)$/.test(trimmed)) {
    return { [trimmed]: 1 };
  }
  const counts = {};
  let m;
  DIST_RE.lastIndex = 0;
  while ((m = DIST_RE.exec(trimmed)) !== null) {
    const lvl = m[2];
    counts[lvl] = (counts[lvl] || 0) + parseInt(m[1], 10);
  }
  return counts;
}

/**
 * Does any contribution in the given set have a genuine FAIL result?
 * L1 is NOT a failure — only an explicit FAIL counts.
 */
function hasFailResult(contributions) {
  if (!Array.isArray(contributions)) return false;
  return contributions.some((c) => {
    const counts = parseLevelCounts(c.resultLevel);
    return (counts.FAIL || 0) > 0;
  });
}

/**
 * Aggregate the weighted L4/L3/L2/L1/FAIL profile across contributions.
 * Each contribution's per-level count is multiplied by its effectiveWeight.
 */
function aggregateLevelProfile(contributions) {
  const profile = { L4: 0, L3: 0, L2: 0, L1: 0, FAIL: 0 };
  if (!Array.isArray(contributions)) return profile;
  for (const c of contributions) {
    const w = Number(c.effectiveWeight) || 1;
    const counts = parseLevelCounts(c.resultLevel);
    for (const [lvl, n] of Object.entries(counts)) {
      if (profile[lvl] != null) {
        profile[lvl] += n * w;
      }
    }
  }
  return profile;
}

// ── Overall room designation (failure-driven) ───────────────────────────────

/**
 * Resolve the maximum permitted qualitative headline from the lowest
 * governing predominant category level. Returns null when no categories
 * have scored contributions (no ceiling applies).
 * @param {Object} roomDesignRating
 * @returns {string|null}
 */
function getPredominantCategoryCeiling(roomDesignRating) {
  const governingLevels = getCategoryGoverningLevels(roomDesignRating);
  let lowestLevel = null;
  for (const g of governingLevels) {
    const lvl = g.governingLevel;
    if (!lvl || lvl === "FAIL") continue;
    if (lowestLevel == null || levelNum(lvl) < levelNum(lowestLevel)) {
      lowestLevel = lvl;
    }
  }
  return lowestLevel ? (CEILING_BY_LEVEL[lowestLevel] ?? null) : null;
}

/**
 * Resolve the overall room designation.
 *
 * FAIL-driven: any genuine FAIL → "Design Improvement Recommended".
 * Otherwise the additive Design Performance Index maps to the overall bands,
 * capped by the lowest governing predominant category level so the index
 * cannot overclaim relative to the visible category summaries.
 *
 * @param {Object|null|undefined} roomDesignRating
 * @returns {string|null}
 */
export function getRoomDesignRatingDesignation(roomDesignRating) {
  if (!roomDesignRating || roomDesignRating.status === "NOT_ASSESSED" || roomDesignRating.status === "NOT_CONFIGURED") return null;
  if (hasFailResult(roomDesignRating.contributions)) return FAIL_LABEL;
  const index = getDesignPerformanceIndex(roomDesignRating);
  const indexDesignation = getOverallDesignationFromIndex(index);

  // Category ceiling: the lowest governing predominant category level caps
  // the qualitative headline so the index cannot overclaim relative to the
  // visible category summaries. The final designation is the lower (more
  // conservative) of the index-derived designation and the category ceiling.
  const ceilingDesignation = getPredominantCategoryCeiling(roomDesignRating);
  if (ceilingDesignation == null) return indexDesignation;
  if (indexDesignation == null) return ceilingDesignation;
  return DESIGNATION_RANK[ceilingDesignation] < DESIGNATION_RANK[indexDesignation]
    ? ceilingDesignation
    : indexDesignation;
}

// ── Category grouping (matches TechnicalAsdrScorecard CATEGORY_GROUPS) ──────

const CATEGORY_GROUPS = [
  { label: "Spatial Resolution", range: [1, 11] },
  { label: "Dynamic Range", range: [12, 15] },
  { label: "Timbre Matching", range: [16, 21] },
  { label: "Screen / Viewing Geometry", range: null },
];

function getGroupForContrib(contrib) {
  if (contrib.key === "screen") return "Screen / Viewing Geometry";
  const num = contrib.parameter;
  if (!Number.isFinite(num)) return null;
  for (const g of CATEGORY_GROUPS) {
    if (g.range && num >= g.range[0] && num <= g.range[1]) return g.label;
  }
  return null;
}

// ── Screen / Viewing Geometry — single-parameter category ──────────────────
// This category contains only the authoritative RP23 horizontal viewing-angle
// result. It bypasses the normal multi-parameter weighted aggregation: the
// achieved RP23 level is read directly and translated to a fixed category
// descriptor. No category Design Performance Index is calculated for this
// category. The overall room rating and its six designations are unaffected.
const SCREEN_CATEGORY_LABEL = "Screen / Viewing Geometry";

const SCREEN_LEVEL_DESCRIPTOR = {
  L4: "Exceptional Performance",
  L3: "Reference Performance",
  L2: "Good Performance",
  L1: "Acceptable Performance",
  FAIL: "Design Improvement Recommended",
};

/**
 * Extract the worst (lowest) achieved level from a resultLevel string.
 * A single level ("L4") returns itself. A seat-scope distribution
 * ("3×L4 · 2×L3 · 1×L1") returns the lowest level present.
 * Returns null for unrecognised input.
 */
function worstLevelFromResultLevel(resultLevel) {
  if (!resultLevel || typeof resultLevel !== "string") return null;
  const trimmed = resultLevel.trim();
  if (/^(L[1-4]|FAIL)$/.test(trimmed)) return trimmed;
  const counts = parseLevelCounts(trimmed);
  if (counts.FAIL) return "FAIL";
  if (counts.L1) return "L1";
  if (counts.L2) return "L2";
  if (counts.L3) return "L3";
  if (counts.L4) return "L4";
  return null;
}

/**
 * Derive per-category qualitative summaries.
 *
 * Spatial Resolution, Dynamic Range and Timbre Matching use the existing
 * multi-parameter weighted aggregation: each category's earned/maximum points
 * are summed and the resulting percentage is mapped through the index bands.
 *
 * Screen / Viewing Geometry is a single-parameter category containing only the
 * authoritative RP23 horizontal viewing-angle result. It bypasses the weighted
 * aggregation: the achieved RP23 level is read directly from the "screen"
 * contribution and translated via SCREEN_LEVEL_DESCRIPTOR. No category Design
 * Performance Index is calculated for this category.
 *
 * Failure wording ("Design Improvement Recommended") for the three weighted
 * categories is shown ONLY when an authoritative result within that category
 * is genuinely FAIL. An L1 result is a valid achieved level and never triggers
 * failure wording. For Screen / Viewing Geometry, only an authoritative RP23
 * FAIL produces "Design Improvement Recommended"; L1 produces "Acceptable
 * Performance".
 *
 * @param {Object} roomDesignRating
 * @returns {Array<{label, designation, index}>}
 */
export function getCategorySummaries(roomDesignRating) {
  if (!roomDesignRating || roomDesignRating.status === "NOT_ASSESSED" || roomDesignRating.status === "NOT_CONFIGURED") return [];
  const contributions = roomDesignRating.contributions || [];

  const groups = {};
  for (const c of contributions) {
    const g = getGroupForContrib(c);
    if (!g) continue;
    if (!groups[g]) groups[g] = { earned: 0, max: 0, contribs: [] };
    groups[g].earned += Number(c.earnedPoints) || 0;
    groups[g].max += Number(c.maximumPoints) || 0;
    groups[g].contribs.push(c);
  }

  return CATEGORY_GROUPS.map((g) => {
    const data = groups[g.label];
    if (!data || data.max === 0) {
      return { label: g.label, designation: null, index: null };
    }
    // Screen / Viewing Geometry: single-parameter category — read the
    // authoritative RP23 result directly, bypassing weighted aggregation.
    if (g.label === SCREEN_CATEGORY_LABEL) {
      const screenContrib = data.contribs.find((c) => c.key === "screen");
      const worst = screenContrib ? worstLevelFromResultLevel(screenContrib.resultLevel) : null;
      return {
        label: g.label,
        designation: worst ? (SCREEN_LEVEL_DESCRIPTOR[worst] ?? null) : null,
        index: null,
      };
    }
    const pct = (data.earned / data.max) * 100;
    const fail = hasFailResult(data.contribs);
    return {
      label: g.label,
      designation: fail ? FAIL_LABEL : getDesignRatingDesignation(pct),
      index: getDesignPerformanceIndex(pct),
    };
  });
}

// ── Category profile extraction (structured) ──────────────────────────────
// Shared internal helper that extracts the per-category weighted level
// profile from a scoped rating's contributions. Consumed by both
// getCategoryAchievedSummaries (display strings) and getCategoryGoverningLevels
// (structured governing levels for the headline ceiling authority).

/**
 * Build structured per-category profile data from a scoped rating.
 * Returns one entry per CATEGORY_GROUPS entry with:
 *   { label, hasContribs, isScreen?, screenWorst?, hasFail?, failCount?,
 *     noAchieved?, dom?, second?, balanced?, allSame?, lowest? }
 * @param {Object} roomDesignRating — a scoped rating (e.g. scopedRatings.primary)
 * @returns {Array<Object>|null}
 */
function buildCategoryProfileData(roomDesignRating) {
  if (!roomDesignRating || roomDesignRating.status === "NOT_ASSESSED" || roomDesignRating.status === "NOT_CONFIGURED") return null;
  const contributions = roomDesignRating.contributions || [];

  const groups = {};
  for (const c of contributions) {
    const g = getGroupForContrib(c);
    if (!g) continue;
    if (!groups[g]) groups[g] = { contribs: [] };
    groups[g].contribs.push(c);
  }

  return CATEGORY_GROUPS.map((g) => {
    const data = groups[g.label];
    if (!data || data.contribs.length === 0) {
      return { label: g.label, hasContribs: false };
    }
    // Screen / Viewing Geometry: single-parameter category — read the
    // authoritative RP23 result directly.
    if (g.label === SCREEN_CATEGORY_LABEL) {
      const screenContrib = data.contribs.find((c) => c.key === "screen");
      const worst = screenContrib ? worstLevelFromResultLevel(screenContrib.resultLevel) : null;
      return { label: g.label, hasContribs: true, isScreen: true, screenWorst: worst };
    }
    // Count genuine FAIL parameters in this category. A FAIL dominates the
    // summary — positive headline wording must never hide a FAIL.
    let failCount = 0;
    for (const c of data.contribs) {
      const counts = parseLevelCounts(c.resultLevel);
      if ((counts.FAIL || 0) > 0) failCount++;
    }
    if (failCount > 0) {
      return { label: g.label, hasContribs: true, hasFail: true, failCount };
    }
    // No FAIL: build the weighted level profile.
    const profile = { L4: 0, L3: 0, L2: 0, L1: 0 };
    for (const c of data.contribs) {
      const w = Number(c.effectiveWeight) || 1;
      const counts = parseLevelCounts(c.resultLevel);
      for (const [lvl, n] of Object.entries(counts)) {
        if (profile[lvl] != null) profile[lvl] += n * w;
      }
    }
    const total = profile.L4 + profile.L3 + profile.L2 + profile.L1;
    if (total <= 0) {
      return { label: g.label, hasContribs: true, hasFail: false, noAchieved: true };
    }
    const achieved = [
      { key: "L4", w: profile.L4 },
      { key: "L3", w: profile.L3 },
      { key: "L2", w: profile.L2 },
      { key: "L1", w: profile.L1 },
    ].filter((l) => l.w > 0).sort((a, b) => b.w - a.w);

    const dom = achieved[0];
    const second = achieved[1];
    const balanced = second && second.w > 0 && dom.w > 0
      && second.w / dom.w >= 0.85
      && Math.abs(levelNum(dom.key) - levelNum(second.key)) === 1;
    const allSame = achieved.length === 1;
    const lowest = achieved[achieved.length - 1];
    return { label: g.label, hasContribs: true, hasFail: false, dom, second, balanced, allSame, lowest };
  });
}

/**
 * Structured per-category governing predominant level.
 *
 * Returns the lowest level that governs the category's headline ceiling.
 * For balanced predominant ranges (e.g. "Predominantly Level 2–3"), the lower
 * level is used as the governing floor. Returns "FAIL" if any parameter in
 * the category has a genuine FAIL. Returns null for categories with no
 * scored contributions.
 *
 * @param {Object} roomDesignRating — a scoped rating (e.g. scopedRatings.primary)
 * @returns {Array<{label, governingLevel: string|null}>}
 */
export function getCategoryGoverningLevels(roomDesignRating) {
  const profiles = buildCategoryProfileData(roomDesignRating);
  if (!profiles) return [];
  return profiles.map((p) => {
    if (!p.hasContribs) return { label: p.label, governingLevel: null };
    if (p.isScreen) return { label: p.label, governingLevel: p.screenWorst };
    if (p.hasFail) return { label: p.label, governingLevel: "FAIL" };
    if (p.noAchieved) return { label: p.label, governingLevel: null };
    if (p.allSame) return { label: p.label, governingLevel: p.dom.key };
    if (p.balanced) {
      const lower = levelNum(p.dom.key) < levelNum(p.second.key) ? p.dom.key : p.second.key;
      return { label: p.label, governingLevel: lower };
    }
    return { label: p.label, governingLevel: p.dom.key };
  });
}

// ── Category achieved-performance summaries (Primary scope) ──────────────────
// Derives concise achieved-performance descriptions from the scoped
// contributions' weighted level profile. NOT percentage-based — no category
// Design Performance Index is calculated. Used by the sidebar ASDR card to
// present Spatial Resolution, Dynamic Range, Timbre Matching, and Screen /
// Viewing Geometry summaries from the Primary seating scope.

/**
 * Per-category concise achieved-performance descriptions.
 * @param {Object} roomDesignRating — a scoped rating (e.g. scopedRatings.primary)
 * @returns {Array<{label, lines: string[]}>}
 */
export function getCategoryAchievedSummaries(roomDesignRating) {
  const profiles = buildCategoryProfileData(roomDesignRating);
  if (!profiles) return [];
  return profiles.map((p) => {
    if (!p.hasContribs) return { label: p.label, lines: [] };
    if (p.isScreen) {
      const worst = p.screenWorst;
      if (!worst) return { label: p.label, lines: [] };
      const rp23Line = worst === "FAIL" ? "RP23 FAIL" : `RP23 Level ${levelNum(worst)}`;
      const descriptor = worst === "FAIL"
        ? "Improvement Required"
        : (SCREEN_LEVEL_DESCRIPTOR[worst] ?? null);
      return {
        label: p.label,
        lines: descriptor ? [`${rp23Line} · ${descriptor}`] : [rp23Line],
      };
    }
    if (p.hasFail) {
      const failLine = p.failCount === 1 ? "1 parameter FAIL" : `${p.failCount} parameters FAIL`;
      return { label: p.label, lines: ["Improvement Required", failLine] };
    }
    if (p.noAchieved) return { label: p.label, lines: [] };
    const lines = [];
    if (p.allSame) {
      lines.push(`Level ${levelNum(p.dom.key)} throughout`);
    } else if (p.balanced) {
      const a = Math.min(levelNum(p.dom.key), levelNum(p.second.key));
      const b = Math.max(levelNum(p.dom.key), levelNum(p.second.key));
      lines.push(`Predominantly Level ${a}–${b}`);
    } else {
      lines.push(`Predominantly Level ${levelNum(p.dom.key)}`);
    }
    // Show lowest result when it falls below the dominant/balanced range.
    if (!p.allSame) {
      const floor = p.balanced
        ? Math.min(levelNum(p.dom.key), levelNum(p.second.key))
        : levelNum(p.dom.key);
      if (levelNum(p.lowest.key) < floor) {
        lines.push(`Lowest result: ${p.lowest.key}`);
      }
    }
    return { label: p.label, lines };
  });
}

// ── Supporting sentence (descriptive, not mechanical) ──────────────────────

function levelNum(key) {
  return Number(key.replace("L", ""));
}

/**
 * Convert a weighted share into a qualitative descriptor, or null if too
 * small to mention. Avoids raw counts in the headline sentence.
 */
function qualifier(weighted, total) {
  if (weighted <= 0 || total <= 0) return null;
  const frac = weighted / total;
  if (frac >= 0.4) return "multiple";
  if (frac >= 0.2) return "significant";
  if (frac >= 0.08) return "several";
  if (frac >= 0.03) return "some";
  return null;
}

/**
 * Build a concise supporting sentence describing the dominant weighted
 * L4/L3/L2/L1 profile naturally — not by listing raw counts.
 * @param {Object} roomDesignRating
 * @returns {string|null}
 */
export function getDesignRatingSupportingSentence(roomDesignRating) {
  if (!roomDesignRating || roomDesignRating.status === "NOT_ASSESSED" || roomDesignRating.status === "NOT_CONFIGURED") return null;
  const contributions = roomDesignRating.contributions || [];
  if (contributions.length === 0) return null;

  // Count genuine FAIL parameters across all contributions.
  let failCount = 0;
  for (const c of contributions) {
    const counts = parseLevelCounts(c.resultLevel);
    if ((counts.FAIL || 0) > 0) failCount++;
  }

  const profile = aggregateLevelProfile(contributions);
  const total = profile.L4 + profile.L3 + profile.L2 + profile.L1;

  // No achieved levels at all — everything failed.
  if (total <= 0) {
    return "No achieved levels across assessed parameters";
  }

  // FAIL-aware sentence: some parameters at FAIL.
  if (failCount > 0) {
    const paramWord = failCount === 1 ? "parameter" : "parameters";
    return `${failCount} ${paramWord} at FAIL`;
  }

  const achieved = [
    { key: "L4", w: profile.L4 },
    { key: "L3", w: profile.L3 },
    { key: "L2", w: profile.L2 },
    { key: "L1", w: profile.L1 },
  ]
    .filter((l) => l.w > 0)
    .sort((a, b) => b.w - a.w);

  const dom = achieved[0];
  const second = achieved[1];
  // "Balanced" only when the top two are genuinely co-dominant (nearly equal
  // weight) AND adjacent levels — otherwise the dominant level leads.
  const balanced =
    second &&
    second.w > 0 &&
    dom.w > 0 &&
    second.w / dom.w >= 0.9 &&
    Math.abs(levelNum(dom.key) - levelNum(second.key)) === 1;

  let prefix;
  let floorNum;
  const mentioned = new Set();
  if (balanced) {
    const a = levelNum(dom.key);
    const b = levelNum(second.key);
    floorNum = Math.min(a, b);
    mentioned.add(dom.key);
    mentioned.add(second.key);
    prefix = `Balanced Level ${Math.min(a, b)} and Level ${Math.max(a, b)} performance`;
  } else {
    floorNum = levelNum(dom.key);
    mentioned.add(dom.key);
    prefix =
      dom.key === "L1"
        ? "Level 1 performance"
        : `Level ${floorNum} performance`;
  }

  // Higher-level strengths above the floor (excluding the mentioned pair).
  const higher = achieved
    .filter((l) => !mentioned.has(l.key) && levelNum(l.key) > floorNum)
    .sort((a, b) => levelNum(a.key) - levelNum(b.key));
  const higherWeight = higher.reduce((s, l) => s + l.w, 0);
  const qual = qualifier(higherWeight, total);

  if (!qual || higher.length === 0) {
    if (dom.key === "L4" && !balanced) {
      return "Level 4 performance across multiple parameters";
    }
    return prefix;
  }

  let suffix;
  if (balanced) {
    suffix = `with ${qual} higher-level results`;
  } else if (higher.length === 1) {
    suffix = `with ${qual} Level ${levelNum(higher[0].key)} results`;
  } else if (higher.length === 2) {
    const names = higher
      .map((l) => `Level ${levelNum(l.key)}`)
      .join(" and ");
    suffix = `with ${qual} ${names} strengths`;
  } else {
    suffix = `with ${qual} higher-level results`;
  }

  return `${prefix} ${suffix}`;
}

/**
 * Format a recommendation comparison line as
 * "Internal Design Index {from} → {to}".
 * Accepts rating objects or legacy numeric values.
 *
 * The index is displayed digit-only through the shared display authority: a
 * value stored as a share (0.82) displays as 82, and no percentage is ever
 * attached to it.
 * @param {Object|number} fromRating
 * @param {Object|number} toRating
 * @returns {string|null}
 */
export function formatDesignIndexComparison(fromRating, toRating) {
  const from = formatDesignIndex(readDesignIndexForDisplay(fromRating));
  const to = formatDesignIndex(readDesignIndexForDisplay(toRating));
  if (from == null || to == null) return null;
  return `${TECHNICAL_DESIGN_INDEX_LABEL} ${from} → ${to}`;
}

// ── Modal achieved level (unweighted) — presentation-only ───────────────────
// Counts each achieved level occurrence across a scope's contributions WITHOUT
// effectiveWeight. This is the "most often achieved" level for the redesigned
// ASDR scorecard category sections — NOT an ASDR-weighted aggregation. Does
// NOT alter any existing ASDR maths, Design Performance Index, category
// membership, or the weighted getCategoryAchievedSummaries/getCategoryGoverningLevels.

/**
 * Compute the unweighted level distribution and modal level(s) for a set of
 * contributions. Each contribution's parsed level counts are summed without
 * effectiveWeight. FAIL is tracked but never reported as a modal achieved
 * "level"; callers surface FAIL separately via hasFail.
 *
 * @param {Array} contribs
 * @returns {{ distribution: Object, modalLevels: string[], total: number, hasFail: boolean }}
 */
export function getModalLevelForContribs(contribs) {
  const distribution = { L4: 0, L3: 0, L2: 0, L1: 0, FAIL: 0 };
  if (!Array.isArray(contribs)) return { distribution, modalLevels: [], total: 0, hasFail: false };
  for (const c of contribs) {
    const counts = parseLevelCounts(c.resultLevel);
    for (const [lvl, n] of Object.entries(counts)) {
      if (distribution[lvl] != null) distribution[lvl] += n;
    }
  }
  const hasFail = distribution.FAIL > 0;
  const total = distribution.L4 + distribution.L3 + distribution.L2 + distribution.L1;
  const achieved = [
    { key: "L4", n: distribution.L4 },
    { key: "L3", n: distribution.L3 },
    { key: "L2", n: distribution.L2 },
    { key: "L1", n: distribution.L1 },
  ]
    .filter((l) => l.n > 0)
    .sort((a, b) => b.n - a.n);
  let modalLevels = [];
  if (achieved.length > 0) {
    const maxN = achieved[0].n;
    modalLevels = achieved.filter((l) => l.n === maxN).map((l) => l.key);
    modalLevels.sort((a, b) => levelNum(a) - levelNum(b));
  }
  return { distribution, modalLevels, total, hasFail };
}

/**
 * Format an array of modal level keys as a display string.
 * ["L3"]              → "Level 3"
 * ["L2","L3"]         → "Level 2–3"   (adjacent tie → range)
 * ["L1","L3"]         → "Level 1 · Level 3" (non-adjacent tie → explicit)
 * @param {string[]} modalLevels
 * @returns {string|null}
 */
export function formatModalLevels(modalLevels) {
  if (!Array.isArray(modalLevels) || modalLevels.length === 0) return null;
  const nums = modalLevels.map(levelNum).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (nums.length === 0) return null;
  if (nums.length === 1) return `Level ${nums[0]}`;
  const allAdjacent = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
  if (allAdjacent) return `Level ${nums[0]}–${nums[nums.length - 1]}`;
  return nums.map((n) => `Level ${n}`).join(" · ");
}

/**
 * Format a level distribution object as "3× L4 · 2× L3 · 1× L1".
 * Only non-zero achieved levels (L4→L1) are shown; FAIL is appended when present.
 * @param {Object} distribution
 * @returns {string|null}
 */
export function formatLevelDistribution(distribution) {
  if (!distribution) return null;
  const parts = [];
  for (const key of ["L4", "L3", "L2", "L1"]) {
    const n = distribution[key];
    if (n > 0) parts.push(`${n}× ${key}`);
  }
  if (distribution.FAIL > 0) parts.push(`${distribution.FAIL}× FAIL`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Per-category modal summaries for a scoped rating. Mirrors CATEGORY_GROUPS
 * membership (Spatial Resolution, Dynamic Range, Timbre Matching, Screen /
 * Viewing Geometry). For Screen / Viewing Geometry, returns the authoritative
 * RP23 level (worst achieved) — no invented acoustic level.
 *
 * @param {Object} roomDesignRating — a scoped rating (e.g. scopedRatings.primary)
 * @returns {Array<{ label, hasContribs, isScreen?, screenLevel?, modalLevels?, distribution?, total?, hasFail? }>}
 */
export function getCategoryModalSummaries(roomDesignRating) {
  if (!roomDesignRating || roomDesignRating.status === "NOT_ASSESSED" || roomDesignRating.status === "NOT_CONFIGURED") {
    return CATEGORY_GROUPS.map((g) => ({ label: g.label, hasContribs: false }));
  }
  const contributions = roomDesignRating.contributions || [];
  const groups = {};
  for (const c of contributions) {
    const g = getGroupForContrib(c);
    if (!g) continue;
    if (!groups[g]) groups[g] = [];
    groups[g].push(c);
  }
  return CATEGORY_GROUPS.map((g) => {
    const contribs = groups[g.label];
    if (!contribs || contribs.length === 0) return { label: g.label, hasContribs: false };
    if (g.label === SCREEN_CATEGORY_LABEL) {
      const screenContrib = contribs.find((c) => c.key === "screen");
      const worst = screenContrib ? worstLevelFromResultLevel(screenContrib.resultLevel) : null;
      return { label: g.label, hasContribs: true, isScreen: true, screenLevel: worst };
    }
    const { distribution, modalLevels, total, hasFail } = getModalLevelForContribs(contribs);
    return { label: g.label, hasContribs: true, isScreen: false, modalLevels, distribution, total, hasFail };
  });
}

// ── Category floor authority (lowest achieved level) ──────────────────────
// Reports the WEAKEST achieved level across all included parameters in each
// category, separately per seating scope. This is the conservative governing
// floor — NOT an average and NOT the modal/most-common level.
//
// Category membership (floor authority) — matches the canonical RP22
// CATEGORY_GROUPS mapping exactly:
//   Spatial Resolution:  P1–P11
//   Dynamic Range:        P12–P15
//   Timbre Matching:      P16–P21
//   Screen / Viewing Geometry: RP23 (separately governed, not floored)
// P15 and P21 are permanent L2 design assumptions until measured data exists.
// They are scored room parameters and contribute to their category floors.
//
// For each included parameter:
//   - Room-scoped: the room level applies equally to every seat.
//   - Seat-scoped: the worst (lowest) seat level in the scope governs.
// The category floor is the minimum across all included parameter levels.

// Ranges follow the report's own category grouping (technicalParameterMeta):
// Spatial Resolution P1–P11, Dynamic Range P12–P16, Timbre Matching P17–P21.
const FLOOR_CATEGORY_RANGES = [
  { label: "Spatial Resolution", range: [1, 11] },
  { label: "Dynamic Range", range: [12, 16] },
  { label: "Timbre Matching", range: [17, 21] },
  { label: "Screen / Viewing Geometry", range: null },
];

/**
 * The parameters the Technical Report presents as ASSUMED rather than
 * calculated or measured: P8 (fixed Sound Proof product rule), P15
 * (background noise floor) and P21 (early reflections).
 *
 * They stay visible on the parameter pages as ASSUMED, but they never lower a
 * group: an assumed L2 must not drag the "Primary/Secondary Seats — no lower
 * than" result below what the room actually achieves.
 *
 * This mirrors the assumed marking in
 * src/components/engineering/engineeringSummaryAuthority.js — the frontend
 * cannot import base44/, so the two lists live in both places and
 * test/technical-report-category-grouping.test.mjs asserts they agree.
 */
export const ASSUMED_FLOOR_EXCLUDED_KEYS = Object.freeze(["p8", "p15", "p21"]);

/** Whether this contribution must be left out of the seat floor. */
function isAssumedFloorContribution(contrib) {
  if (!contrib) return false;
  // A genuine measured result marks itself assumed:false and is a real result.
  if (contrib.assumed === false) return false;
  return contrib.assumed === true
    || ASSUMED_FLOOR_EXCLUDED_KEYS.includes(String(contrib.key || ""));
}

/**
 * The worst assessed level this parameter reaches across the scoped seats.
 *
 * ASDR-01.1: the floor statement "Seats — no lower than L2" is a guaranteed
 * minimum, so it must be the LOWEST assessed seat level in the scope. A seat-
 * scope contribution's own resultLevel carries the rating core's scoring
 * aggregation (best seat for every parameter except P17), which is a scoring
 * rule, not a floor. Reading the per-seat authority here keeps every summary
 * that states a floor on one reduction — the same min-rank reduction the RP22
 * Performance Overview performs — so the two can never disagree.
 *
 * Returns null when the scope is not supplied or the parameter is not
 * seat-scoped; the caller then falls back to the contribution's own level.
 */
function seatWorstLevelForContribution(contrib, scope) {
  if (!scope || !Array.isArray(scope.seatIds)) return null;
  const parameter = scope.parameters?.[contrib?.key];
  if (!parameter || parameter.scope !== "seat") return null;
  let worst = null;
  for (const seatId of scope.seatIds) {
    const seat = parameter.seats?.[seatId];
    if (!seat || seat.state !== "scored") continue;
    const level = worstLevelFromResultLevel(seat.level);
    if (!level) continue;
    if (worst == null || levelNum(level) < levelNum(worst)) worst = level;
  }
  return worst;
}

function getFloorGroupForContrib(contrib) {
  if (contrib.key === "screen") return "Screen / Viewing Geometry";
  const num = contrib.parameter;
  if (!Number.isFinite(num)) return null;
  for (const g of FLOOR_CATEGORY_RANGES) {
    if (g.range && num >= g.range[0] && num <= g.range[1]) return g.label;
  }
  return null;
}

/**
 * The Design Rating section a parameter key belongs to.
 *
 * Uses the SAME category membership as the floor authority the section pills
 * are built from (FLOOR_CATEGORY_RANGES), so a section's completion state can
 * never disagree with the section whose pill it outlines:
 *   "p1".."p11" → Spatial Resolution · "p12".."p16" → Dynamic Range ·
 *   "p17".."p21" → Timbre Matching · "screen" → Screen / Viewing Geometry.
 *
 * @param {string} key — canonical parameter key ("p1".."p21") or "screen"
 * @returns {string|null}
 */
export function designRatingSectionForParameterKey(key) {
  const normalized = String(key || "").trim().toLowerCase();
  if (!normalized) return null;
  if (normalized === "screen") return SCREEN_CATEGORY_LABEL;
  const num = Number(normalized.replace(/^p/, ""));
  if (!Number.isFinite(num)) return null;
  return getFloorGroupForContrib({ key: normalized, parameter: num });
}

/**
 * Per-category floor (lowest achieved level) for a scoped rating.
 *
 * For the three RP22 performance categories, returns the lowest achieved
 * level across all included parameters in the category. Room-scoped
 * parameters contribute their room level; seat-scoped parameters contribute
 * their worst (lowest) seat level in the scope (via worstLevelFromResultLevel).
 * The category floor is the minimum of all included parameter levels.
 *
 * Screen / Viewing Geometry is separately governed by RP23 and returns the
 * authoritative RP23 level (worst achieved) without flooring.
 *
 * P8, P15 and P21 — the parameters the report presents as ASSUMED — are
 * excluded from the floor (see ASSUMED_FLOOR_EXCLUDED_KEYS), so an assumed
 * level never lowers a group. They remain on the parameter pages as ASSUMED;
 * they are simply never treated as a measured result for "Primary/Secondary
 * Seats — no lower than". P8 is additionally V1-excluded by the rating
 * authority and never appears in contributions at all.
 *
 * @param {Object} roomDesignRating — a scoped rating (e.g. scopedRatings.primary)
 * @param {Object|null} scope — { parameters, seatIds } for the seating group the
 *   rating was scoped to, so a seat-scope floor is the worst assessed seat in
 *   that group. Omit it and the contribution's own aggregated level is used.
 * @returns {Array<{ label, hasContribs, isScreen?, screenLevel?, floorLevel?, hasFail?, paramDetails? }>}
 */
export function getCategoryFloorSummaries(roomDesignRating, scope = null) {
  if (!roomDesignRating || roomDesignRating.status === "NOT_ASSESSED" || roomDesignRating.status === "NOT_CONFIGURED") {
    return FLOOR_CATEGORY_RANGES.map((g) => ({ label: g.label, hasContribs: false }));
  }
  const contributions = roomDesignRating.contributions || [];
  const groups = {};
  for (const c of contributions) {
    const g = getFloorGroupForContrib(c);
    if (!g) continue;
    if (!groups[g]) groups[g] = [];
    groups[g].push(c);
  }

  return FLOOR_CATEGORY_RANGES.map((g) => {
    const contribs = groups[g.label];
    if (!contribs || contribs.length === 0) {
      return { label: g.label, hasContribs: false };
    }
    // Screen / Viewing Geometry: RP23 authority, not floored.
    if (g.label === SCREEN_CATEGORY_LABEL) {
      const screenContrib = contribs.find((c) => c.key === "screen");
      const worst = screenContrib ? worstLevelFromResultLevel(screenContrib.resultLevel) : null;
      return { label: g.label, hasContribs: true, isScreen: true, screenLevel: worst };
    }
    // RP22 performance categories: floor = lowest achieved level across
    // all included parameters. FAIL dominates — any FAIL parameter makes
    // the category floor FAIL.
    let floorLevel = null;
    let hasFail = false;
    const paramDetails = [];
    for (const c of contribs) {
      // The report's assumed parameters never lower the group — and never
      // appear as a limiting parameter either.
      if (isAssumedFloorContribution(c)) continue;
      // The floor is the worst assessed seat in the scope, not the scoring
      // aggregation. Room-scoped parameters have no seats, so they keep their
      // own room level.
      const worst = seatWorstLevelForContribution(c, scope)
        ?? worstLevelFromResultLevel(c.resultLevel);
      if (!worst) continue;
      paramDetails.push({ key: c.key, level: worst });
      if (worst === "FAIL") {
        hasFail = true;
        continue;
      }
      if (floorLevel == null || levelNum(worst) < levelNum(floorLevel)) {
        floorLevel = worst;
      }
    }
    if (hasFail) floorLevel = "FAIL";
    return { label: g.label, hasContribs: true, isScreen: false, floorLevel, hasFail, paramDetails };
  });
}