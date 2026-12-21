/**
 * commercialSurplusGuard.js (shared)
 * ----------------------------------
 * ADI-WRITER-02. THE P14 NUMERICAL-SURPLUS PROTECTION, stated once and applied
 * wherever commercial prose is produced.
 *
 * THE PERMANENT REQUIREMENT. The difference between the selected P14 output target
 * and the predicted post-equalisation capability is an engineering accounting fact,
 * not a commercial benefit. It is never promoted as a margin, headroom, spare
 * capacity, reserve, EQ allowance or additional playback capability, in either
 * document. Target and capability may each be stated in their own technical
 * assessment; the DIFFERENCE is never offered as a strength.
 *
 * WHY IT IS NOT A WORD LIST. A writer that avoids the word "headroom" can still
 * promote the same number as "a margin of 8 dB above the target", "a further 8 dB
 * available", or by stating both figures and letting the reader subtract them. So
 * the guard reads four independent signals, and any one of them is a refusal:
 *
 *   1. SURPLUS VOCABULARY — a reserve-family or target-comparison term in a
 *      sentence that also carries a dB figure.
 *   2. STATED DELTA — two dB figures in one sentence whose difference is stated
 *      as a third figure, whatever words surround them.
 *   3. TARGET COMPARISON — "above / beyond / over / exceeds / in excess of" the
 *      target, in a sentence carrying a dB figure.
 *   4. THE PAIR ITSELF — the selected target and a HIGHER capability figure stated
 *      together as a benefit, which is the difference promoted without naming it.
 *
 * WHAT IT NEVER DOES. It never reads, changes or re-derives a figure, a level, a
 * grade or a product. It is applied to COMMERCIAL prose only: a technical
 * assessment that states target and capability side by side is untouched, because
 * the guard is never run on assessment components. A refusal leaves the previous
 * wording in place; nothing partial is written.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/** The rejection code every surface reports. */
export const COMMERCIAL_SURPLUS_CODE = 'p14_surplus_promotion';

/**
 * Reserve-family wording. A capability difference described with any of these is
 * the reading the permanent requirement forbids, however it is punctuated.
 */
const SURPLUS_VOCABULARY = Object.freeze([
  { pattern: /\bheadroom\b/i, detail: 'output reserve is never claimed as headroom' },
  { pattern: /\bspare\s+(?:output|capability|capacity|power|headroom)\b/i, detail: 'the difference is never described as spare output' },
  { pattern: /\b(?:unused|untapped|remaining|left[- ]over)\s+(?:playback\s+)?(?:output|capability|capacity|headroom|power)\b/i, detail: 'unused playback capability is never claimed' },
  { pattern: /\breserve\s+to\s+draw\s+on\b/i, detail: 'the difference is never described as a reserve to draw on' },
  { pattern: /\b(?:surplus|in\s+hand|to\s+spare|in\s+reserve)\b/i, detail: 'a surplus of output is never offered as a benefit' },
  { pattern: /\bEQ\s+(?:allowance|headroom|reserve)\b/i, detail: 'the equalisation demand is never presented as a numerical allowance' },
  { pattern: /\b(?:extra|additional|further)\s+\d+(?:\.\d+)?\s*dB\b/i, detail: 'additional output is never quantified as a benefit' },
  { pattern: /\bmore\s+output\s+than\s+(?:the|its)\s+(?:target|requirement)\b/i, detail: 'output beyond the target is never sold as capability' },
]);

/** Target-comparison wording: the difference stated as a position above the target. */
const TARGET_COMPARISON = Object.freeze([
  /\b(?:above|beyond|over|past|exceeding|exceeds|in\s+excess\s+of|higher\s+than)\b[^.!?]{0,60}\b(?:selected\s+|chosen\s+|stated\s+|design\s+|published\s+)?(?:target|requirement)\b/i,
  /\b(?:target|requirement)\b[^.!?]{0,40}\b(?:is\s+)?(?:beaten|exceeded|surpassed)\b/i,
]);

/** One dB figure with its position, so a sentence can be read as a unit. */
const DB_FIGURE = /([-−+]?\d+(?:\.\d+)?)\s*(dB[A-Z]?)(?![A-Za-z])/g;

function sentencesOf(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function figuresIn(sentence) {
  const found = [];
  DB_FIGURE.lastIndex = 0;
  let match = DB_FIGURE.exec(sentence);
  while (match) {
    const value = Number(String(match[1]).replace('−', '-'));
    if (Number.isFinite(value)) found.push({ value, text: match[0] });
    match = DB_FIGURE.exec(sentence);
  }
  return found;
}

/**
 * Whether a sentence states a difference between two of its own dB figures: a
 * third figure equal to their gap (within half a decibel of rounding), or the
 * explicit words "a margin of" / "a difference of" beside two figures.
 */
function statedDelta(sentence, figures) {
  if (figures.length < 2) return null;
  const values = figures.map((entry) => entry.value);
  for (let i = 0; i < values.length; i += 1) {
    for (let j = i + 1; j < values.length; j += 1) {
      const gap = Math.abs(values[i] - values[j]);
      if (gap <= 0.001) continue;
      const declared = values.some((value, index) => index !== i && index !== j
        && Math.abs(Math.abs(value) - gap) <= 0.5);
      if (declared) return { gap, figures: [values[i], values[j]] };
    }
  }
  if (/\b(?:margin|difference|gap|allowance)\s+of\b/i.test(sentence) && figures.length >= 2) {
    return { gap: Math.abs(values[0] - values[1]), figures: [values[0], values[1]] };
  }
  return null;
}

/**
 * The violations this module contributes for one piece of commercial prose.
 *
 * @param {Object} input
 * @param {string} [input.section] — the section id, for the report
 * @param {string} input.text — the commercial prose as returned
 * @returns {Array<{code, rejection, section, detail}>}
 */
export function commercialSurplusViolations({ section = null, text = '' } = {}) {
  const body = typeof text === 'string' ? text : '';
  if (!body.trim()) return [];
  const violations = [];
  const push = (detail, evidence) => violations.push({
    code: COMMERCIAL_SURPLUS_CODE,
    rejection: COMMERCIAL_SURPLUS_CODE,
    section: section || null,
    detail: evidence ? `${detail}: "${evidence}"` : detail,
  });

  for (const sentence of sentencesOf(body)) {
    const figures = figuresIn(sentence);

    // 1. Reserve-family or allowance wording beside a dB figure.
    if (figures.length > 0) {
      for (const rule of SURPLUS_VOCABULARY) {
        const match = rule.pattern.exec(sentence);
        if (match) push(rule.detail, match[0]);
      }
    }

    // 2. A stated difference between two of the sentence's own figures.
    const delta = statedDelta(sentence, figures);
    if (delta) {
      push(
        `a ${delta.gap.toFixed(2).replace(/\.?0+$/, '')} dB difference between two stated output figures is offered as a commercial quantity`,
        sentence.slice(0, 160),
      );
    }

    // 3. A position stated above the target, beside a dB figure.
    if (figures.length > 0) {
      for (const pattern of TARGET_COMPARISON) {
        const match = pattern.exec(sentence);
        if (match) push('output is positioned above the selected target as a benefit', match[0]);
      }
    }

    // 4. THE PAIR ITSELF: the selected target and a capability figure offered
    //    together. Even with no reserve word and no stated difference, this hands
    //    the reader the two numbers and invites the subtraction the requirement
    //    forbids — so it is refused on its own.
    if (figures.length >= 2
      && /\b(?:selected|chosen|stated|design|published)\s+(?:output\s+)?target\b/i.test(sentence)
      && /\b(?:capability|capable|available|achiev|deliver|reaches|reach)\b/i.test(sentence)) {
      push('the selected target and a capability figure are stated together as a benefit', sentence.slice(0, 160));
    }
  }

  return violations;
}

/**
 * The claim IDs whose subject IS the target-to-capability difference, so they are
 * never offered to a writer as a commercial strength in the first place.
 *
 * A claim is withheld only when it states a P14 output pair and no other subject.
 * Withholding it here is the difference between a writer that has to be caught and
 * a writer that was never invited.
 *
 * @param {Array<Object>} claims — the pack's allowed claims
 * @returns {Array<string>} claim IDs the commercial brief must not carry
 */
export function surplusSubjectClaimIds(claims = []) {
  const listed = Array.isArray(claims) ? claims : [];
  return listed
    .filter((claim) => {
      const statement = String(claim?.statement || claim?.text || '');
      if (!statement.trim()) return false;
      const mentionsTarget = /\b(?:target|requirement)\b/i.test(statement);
      const mentionsCapability = /\b(?:capability|available|achiev|output)\b/i.test(statement);
      const reserveReading = /\b(?:headroom|margin|spare|reserve|surplus|allowance|exceed|above|beyond)\b/i.test(statement);
      return mentionsTarget && mentionsCapability && reserveReading;
    })
    .map((claim) => claim?.claim_id)
    .filter((id) => typeof id === 'string' && id.length > 0);
}

/**
 * The instruction the brief states once, so the protection is a direction the
 * writer reads rather than a rule it is caught by. It forbids a reading and never
 * asks the writer to discuss subwoofers, equalisation or output at all.
 */
export const COMMERCIAL_SURPLUS_DIRECTION = [
  'OUTPUT TARGET AND CAPABILITY: where the assessment publishes a selected output target and a predicted post-equalisation capability, each may be referred to in its own terms, and the difference between them is never offered as a benefit.',
  'Never describe that difference as headroom, a margin, spare or unused capacity, a reserve, an EQ allowance or additional playback capability, and never state the two figures together so the reader can subtract them.',
].join(' ');

export default commercialSurplusViolations;