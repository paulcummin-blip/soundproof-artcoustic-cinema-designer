/**
 * installerDirection.js (shared)
 * ------------------------------
 * BRIEF-03. HOW THE INSTALLER'S COMMENTS REACH ADI, AND WHAT THEY MAY DO THERE.
 *
 *   The client defines what they want to achieve.
 *   The installer determines the professional design direction.
 *   Verified engineering establishes what the design delivers.
 *
 * This module is the one place that reads Installer's Comments as design direction.
 * It does not introduce a second interpretation or writing system: it produces
 *
 *   - a FROZEN record of the comments a proposal was generated from, kept in the
 *     proposal's own metadata so a later edit to the Project can never change it;
 *   - recorded design decisions for the EXISTING interpretation (`recordedIntent`);
 *   - one block for the EXISTING writer input (`installer_direction`);
 *   - the clarification conflict and the coverage substitution described below.
 *
 * WHAT IT NEVER DOES. It invents no reason, no client agreement and no result. A
 * direction with no recorded reason is a direction and nothing more. A statement of
 * an outcome (even bass, reference level, every seat) is an AIM, never a result. A
 * recommendation the verified design does not carry is set aside. A client's explicit
 * restriction is never silently overridden: where the installer recommends what the
 * client has ruled out, the conflict is surfaced for the designer to settle.
 *
 * Private Team Notes and Original Correspondence are not inputs here: only the text of
 * the Installer's Comments is read, and a sentence carrying a price, a link, contact
 * detail, confidential detail or an instruction is never passed on.
 *
 * Pure: no React, no SDK, no writes.
 */

import { groundedReason, sentences, statesReasoning } from './proposalWriter/writerBriefReasoning.js';
import { unsafeReason } from './clientBrief.js';
import { DISPLAY_TYPE_PROJECTOR, DISPLAY_TYPE_TV, canonicalDisplayType, readDisplayIdentity } from './canonicalDisplayIdentity.js';
import { INSTALLER_COMMENTS_LIMIT } from './projectCorrespondence.js';

export const INSTALLER_COMMENTS_SOURCE = 'installer_comments';
export const INSTALLER_DIRECTION_VERSION = '1';
export const CONFLICT_QUESTION_PREFIX = 'installer_direction_conflict_';
/** At most this many statements reach the writer. */
const MAX_STATEMENTS = 12;

/** The one authority rule, stated wherever the direction is carried. */
export const INSTALLER_DIRECTION_RULE =
  'the client\'s brief states what they want to achieve, any solution they suggested, and any explicit restriction. '
  + 'The installer\'s recorded direction is the professional design direction: where it recommends a different solution '
  + 'from one the client merely suggested, write the recommended design with confidence and connect it to the '
  + 'client\'s underlying objective, without mentioning the suggestion it replaces or any disagreement. Verified '
  + 'engineering is the sole authority for specifications, classifications and achieved performance, and it wins '
  + 'wherever the two differ. A direction states the design\'s intention and never proves an achieved result. '
  + 'Never invent a reason: where reason_recorded is false, state the direction as part of the design and give no '
  + 'motivation. Never invent client agreement. A statement of kind aim is intention only: state it only as far as the '
  + 'verified evidence supports the same outcome and otherwise leave it out. A client\'s explicit restriction is never '
  + 'overridden: where unresolved_conflicts lists one, do not argue for the restricted solution and do not say or imply '
  + 'the client has agreed to it. Never reproduce a statement\'s wording: restate the reasoning in the document\'s own '
  + 'professional voice. A statement that applies to named versions applies only to those versions.';

// ── vocabulary ──────────────────────────────────────────────────────────────

/** The design subjects a recommendation or a restriction can be about. */
const SUBJECTS = Object.freeze([
  { key: 'projection', category: 'display', label: 'a projector', pattern: /\bproject(?:or|ors|ion)\b/i },
  { key: 'television', category: 'display', label: 'a television', pattern: /\b(?:tvs?|televisions?|flat[- ]?panels?|oled|micro-?led)\b/i },
  { key: 'overheads', category: null, label: 'overhead speakers', pattern: /\boverheads?\b|\bheight\s+(?:speakers?|channels?)\b|\bin-ceiling\b|\bceiling\s+speakers?\b/i },
  { key: 'subwoofers', category: null, label: 'subwoofers', pattern: /\bsubwoofers?\b|\bsubs\b/i },
  { key: 'acoustic_treatment', category: null, label: 'acoustic treatment', pattern: /\bacoustic\s+treatment\b|\babfusers?\b/i },
  { key: 'fabric_screen_wall', category: null, label: 'a fabric screen wall', pattern: /\bfabric\s+(?:screen\s+)?wall\b|\bacoustically\s+transparent\b/i },
]);
const SUBJECT_BY_KEY = Object.freeze(Object.fromEntries(SUBJECTS.map((entry) => [entry.key, entry])));

const NEGATION_WORDS = /\b(?:do(?:es)?\s+not|don['’]?t|doesn['’]?t|did\s+not|didn['’]?t|never|must\s+not|mustn['’]?t|cannot|can['’]?t|won['’]?t|will\s+not|not\s+(?:want|wanting|wanted|have|having|use|using|interested|keen|looking|acceptable|welcome|required|an\s+option)|(?:isn|aren)['’]?t\s+(?:an\s+option|acceptable|wanted|welcome|required)|without|rule[ds]?\s+out|ruled\s+out|refus\w+|avoid\w*|absolutely\s+not|unacceptable|out\s+of\s+the\s+question)\b/i;
/** "No <subject>": a bare "no" ruling out any design subject, not only a display. */
const NO_SUBJECT = new RegExp(`\\bno\\s+(?:[\\w-]+\\s+){0,2}(?:${SUBJECTS.map((entry) => entry.pattern.source).join('|')})`, 'i');
const NEGATION = { test: (line) => NEGATION_WORDS.test(String(line || '')) || NO_SUBJECT.test(String(line || '')) };
/** A subject named first and judged the right fit: "Projection suits this room", "A projector is the best choice". */
const SUBJECT_FIT = /\b(?:suits?\s+(?:this|the|that|your)\s+(?:room|space|cinema|design|brief)|is\s+(?:the\s+)?(?:right|better|best|ideal|preferable)\b|works?\s+(?:best|better)\b)/i;
const PERMISSIVE = /\b(?:do(?:es)?n['’]?t\s+mind|do(?:es)?\s+not\s+mind|no\s+objection|happy\s+(?:with|to)|open\s+to|would\s+consider)\b/i;
const RECOMMEND = /\b(?:recommend\w*|propos\w*|suggest\w*|advis\w*|use|using|specif\w*|prefer\w*|go(?:ing)?\s+for|choose|chose|chosen|select\w*|install\w*|fit(?:ted)?|favour\w*|opt(?:ed)?\s+for|should|would\s+suit|better\s+suited|ideal|best)\b/i;
const EXTRA_REASON = /\b(?:allows?|allowing|enables?|enabling|permits?|permitting|suits?|justif\w+|given\s+(?:the|that)|as\s+(?:the|there|it|this)|so\s+(?:the|we|that)|therefore|thanks\s+to|which\s+(?:gives|allows|lets|means)|lets|gives|giving|offers|provides|supports)\b/i;
const OUTCOME_VERB = /\b(?:will|guarantee\w*|ensur\w+|deliver\w*|achiev\w*|equal(?:ly)?|even(?:ly)?|uniform(?:ly)?|consistent(?:ly)?|flat|identical|perfect\w*|reference[- ]level|every\s+seat|all\s+seats|each\s+seat|across\s+(?:both|all)\b)/i;
const PERFORMANCE_NOUN = /\b(?:bass|sound|spl|level|levels|response|seats?|rows?|performance|extension|output|headroom|dynamics?|volume|coverage)\b/i;
const ROW_NAMED = /\b(front|first|rear|back|second)[- ]row\b/i;
const PRIORITY_WORD = /\b(?:priorit\w*|primary|main|foremost|reference|focus\w*|favour\w*|most\s+important)\b/i;
// REPORT-06A. Short site notes need not contain a recommendation verb.
// Only the Technical Report opts in. A note carries context, never a new
// capability, client preference, installation fact or reason for a choice.
const REPORT_NOTE = /\b(?:room|entertaining|cinema|socialising|seating|joinery|panelling|ceiling|bar|games|pool table|seats?|sofas?|rows?|off[- ]centre|dialogue|speech|intelligibility|screen|centre channel|lcr|(?:loud)?speakers?|surrounds?|wides|dispersion|coverage|arrays?|dynamic range|bass|subwoofers?|spitfire|evolve|architect|q\d+[- ]\d+)\b/i;
const VERSION_REF = /\b(?:version|v)\s*(\d+)\b/gi;

/**
 * A sentence read as clauses, so one sentence can rule one thing out and prefer another
 * ("avoid cables, and prefers a big television"). A comma alone does not split: a list of
 * ruled-out items ("no projector, television or ceiling speakers") stays one clause.
 */
const CLAUSE_SPLIT = /;|\b(?:but|however|whereas|while|although|though)\b|,?\s*\band\s+(?=(?:prefers?|would|wants?|likes?|is|are|we|they|he|she|the\s+client)\b)/i;
function clausesOf(line) {
  return String(line || '').split(CLAUSE_SPLIT).map((part) => part.trim()).filter(Boolean);
}
const negatesClause = (clause) => NEGATION.test(clause) && !PERMISSIVE.test(clause);
/** The subjects a text rules out: those named in a negated clause. */
function restrictedSubjects(text) {
  return [...new Set(clausesOf(text).filter(negatesClause).flatMap((clause) => subjectsOf(clause)))];
}
/** The text of the clauses that do not rule anything out. */
function affirmedText(text) {
  return clausesOf(text).filter((clause) => !negatesClause(clause)).join(' ');
}

function clean(value) {
  return typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
}

/** A short, stable content fingerprint (identification only). */
function fingerprint(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `ic1-${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)}-${text.length.toString(16)}`;
}

export function subjectsOf(text) {
  return SUBJECTS.filter((entry) => entry.pattern.test(String(text || ''))).map((entry) => entry.key);
}

function versionsNamed(text) {
  const found = [];
  const pattern = new RegExp(VERSION_REF.source, 'gi');
  let match = pattern.exec(String(text || ''));
  while (match) {
    const number = Number(match[1]);
    if (Number.isFinite(number) && !found.includes(number)) found.push(number);
    match = pattern.exec(text);
  }
  return found.length > 0 ? found : null;
}

// ── the frozen record ───────────────────────────────────────────────────────

/**
 * The Installer's Comments a proposal is generated from, frozen for that proposal.
 * The wording is kept exactly as the installer wrote it (line endings made plain and
 * edges trimmed), with where it came from and what it was read against. Null when
 * there are no comments, so a proposal made without them carries no such record.
 */
export function freezeInstallerComments({
  text = null, projectId = null, versions = [], capturedAt = null, capturedBy = null,
} = {}) {
  const original = clean(text).slice(0, INSTALLER_COMMENTS_LIMIT);
  if (!original) return null;
  return {
    source: INSTALLER_COMMENTS_SOURCE,
    schema_version: INSTALLER_DIRECTION_VERSION,
    scope: 'project',
    text: original,
    character_count: original.length,
    fingerprint: fingerprint(original),
    project_id: projectId || null,
    versions: (Array.isArray(versions) ? versions : [])
      .map((entry) => ({
        version_id: entry?.version_id ? String(entry.version_id) : null,
        version_number: Number.isFinite(Number(entry?.version_number)) ? Number(entry.version_number) : null,
      }))
      .filter((entry) => entry.version_id),
    captured_at: capturedAt || null,
    captured_by: capturedBy || null,
  };
}

/** The frozen record when it is a genuine one, else null. Nothing is read from anywhere else. */
export function frozenRecord(value) {
  return value && typeof value === 'object' && value.source === INSTALLER_COMMENTS_SOURCE
    && typeof value.text === 'string' && value.text.trim().length > 0 ? value : null;
}

/** The version numbers of the frozen record that belong to these version ids. */
function numbersFor(frozen, versionIds) {
  if (!Array.isArray(versionIds)) return null;
  const wanted = new Set(versionIds.map(String));
  return (frozen?.versions || [])
    .filter((entry) => wanted.has(String(entry.version_id)) && entry.version_number !== null)
    .map((entry) => entry.version_number);
}

// ── reading the comments ────────────────────────────────────────────────────

/**
 * The statements of Installer's Comments, each read for what it is: a direction, the
 * reason for one, a recorded row priority, an aim (an outcome stated as intention) or
 * a bare mention of a decision. Sentences that are unsafe are never returned.
 */
export function classifyStatements(text, { includeRoomUse = false } = {}) {
  const raw = sentences(clean(text))
    .map((line) => line.replace(/^[\s•·\-*]+/, '').trim())
    .filter((line) => line.length >= 4);
  const list = [];
  for (const line of raw) {
    if (unsafeReason(line)) continue;
    const affirmed = affirmedText(line);
    const negated = affirmed.length === 0;
    const rowNamed = ROW_NAMED.exec(line);
    list.push({
      text: line,
      // A clause that rules a subject out never lends it to a recommendation in the same sentence.
      subjects: subjectsOf(negated ? line : affirmed),
      negated,
      is_direction: !negated && (RECOMMEND.test(affirmed) || (SUBJECT_FIT.test(affirmed) && subjectsOf(affirmed).length > 0)),
      reason_in_self: statesReasoning(line) || EXTRA_REASON.test(line),
      states_outcome: OUTCOME_VERB.test(line) && PERFORMANCE_NOUN.test(line),
      row_priority: rowNamed && (PRIORITY_WORD.test(line) || (includeRoomUse && /\b(?:matters? most|takes? priority|comes? first)\b/i.test(line))) && !negated ? rowNamed[1].toLowerCase() : null,
      versions: versionsNamed(line),
    });
  }
  return list.map((entry, index) => {
    const next = list[index + 1] || null;
    const reasonFromNext = entry.is_direction && !entry.reason_in_self && Boolean(next)
      && !next.is_direction && next.reason_in_self;
    const kind = entry.row_priority ? 'priority'
      : entry.states_outcome ? 'aim'
        : entry.is_direction ? 'direction'
          : entry.reason_in_self ? 'reason' : 'note';
    return { ...entry, kind, reason_recorded: entry.reason_in_self || reasonFromNext, reason_from_next: reasonFromNext };
  }).filter((entry) => entry.kind !== 'note' || entry.subjects.length > 0 ||
    (includeRoomUse && REPORT_NOTE.test(entry.text)));
}

function inScope(statement, numbers) {
  if (!statement.versions) return true;
  return Array.isArray(numbers) && statement.versions.some((number) => numbers.includes(number));
}

/** Whether the verified display carries the subject: true, false, or null when it cannot be judged. */
export function supportedByDisplays(subject, displays) {
  if (SUBJECT_BY_KEY[subject]?.category !== 'display') return null;
  if (!Array.isArray(displays) || displays.length === 0) return null;
  const wanted = subject === 'projection' ? DISPLAY_TYPE_PROJECTOR : DISPLAY_TYPE_TV;
  return displays.some((display) => display?.type === wanted);
}

/** The verified display of each option in a frozen evidence pack. */
export function displaysFromPack(pack) {
  return (Array.isArray(pack?.options) ? pack.options : []).map((option) => ({
    version_id: option?.version_id ?? null,
    type: option?.facts?.screen ? readDisplayIdentity(option.facts.screen).displayType : null,
  }));
}

/** The verified display of one frozen engineering snapshot. */
export function displaysFromSnapshot(snapshot) {
  if (snapshot?.available !== true) return [{ version_id: null, type: null }];
  return [{ version_id: snapshot?.identity?.versionId ?? null, type: canonicalDisplayType(readDisplayIdentity(snapshot.room?.screen).displayType) }];
}

function supportOf(statement, displays) {
  const judged = statement.subjects.map((subject) => supportedByDisplays(subject, displays)).filter((value) => value !== null);
  if (judged.length === 0) return null;
  return judged.every(Boolean);
}

// ── restrictions and conflicts ──────────────────────────────────────────────

/** The explicit restrictions the Client Brief states: what the client has ruled out. */
export function clientRestrictions(clientBrief) {
  const found = [];
  for (const line of sentences(clean(clientBrief))) {
    for (const subject of restrictedSubjects(line)) found.push({ subject, statement: line });
  }
  return found;
}

export function conflictQuestionId(subject) {
  return `${CONFLICT_QUESTION_PREFIX}${subject}`;
}

/**
 * The recommendations that contradict a restriction the client explicitly stated.
 * Only a recommendation the verified design carries counts: one that is set aside
 * cannot conflict with anything.
 */
export function detectDirectionConflicts({ clientBrief = '', installerText = '', frozen = null, versionIds = null, displays = null } = {}) {
  const record = frozenRecord(frozen);
  const text = record ? record.text : installerText;
  const numbers = record ? numbersFor(record, versionIds) : null;
  const statements = classifyStatements(text)
    .filter((entry) => inScope(entry, numbers) && entry.kind === 'direction' && supportOf(entry, displays) !== false);
  const conflicts = [];
  for (const restriction of clientRestrictions(clientBrief)) {
    const recommendation = statements.find((entry) => entry.subjects.includes(restriction.subject));
    if (!recommendation || conflicts.some((entry) => entry.subject === restriction.subject)) continue;
    conflicts.push({
      subject: restriction.subject,
      question_id: conflictQuestionId(restriction.subject),
      client_statement: restriction.statement,
      installer_statement: recommendation.text,
    });
  }
  return conflicts;
}

/** The designer-facing clarification a conflict surfaces through the existing question pathway. */
export function conflictQuestions(conflicts = [], versionIds = []) {
  return (Array.isArray(conflicts) ? conflicts : []).map((conflict) => {
    const label = SUBJECT_BY_KEY[conflict.subject]?.label || conflict.subject;
    return {
      question_id: conflict.question_id,
      area: 'installer_direction',
      belongs_to: 'decision_summary',
      question: `The Client Brief says the client does not want ${label}, and the Installer's Comments recommend it. How should the proposal treat this?`,
      version_ids: (Array.isArray(versionIds) ? versionIds : []).filter(Boolean),
    };
  });
}

// ── what the writer, the interpretation and coverage read ───────────────────

function emptyBlock() {
  return {
    supplied: false,
    source: INSTALLER_COMMENTS_SOURCE,
    rule: INSTALLER_DIRECTION_RULE,
    statements: [],
    row_priority: null,
    unresolved_conflicts: [],
    resolved_conflicts: [],
    set_aside: [],
  };
}

/**
 * The block the writer input carries, built ONLY from the frozen record of the proposal
 * it is for. There is no way to supply live Project comments here.
 *
 * @param {Object} input
 * @param {Object} [input.frozen] — the proposal's frozen Installer's Comments
 * @param {string} [input.clientBrief] — the proposal's own frozen Client Brief
 * @param {Array<string>} [input.answeredQuestionIds] — clarification questions the designer answered
 * @param {Array<{type: string|null}>} [input.displays] — the verified display of each option
 * @param {Array<string>} [input.versionIds] — the versions the proposal covers
 */
export function buildInstallerDirectionBlock({
  frozen = null, clientBrief = '', answeredQuestionIds = [], displays = null, versionIds = null, includeRoomUse = false,
} = {}) {
  const record = frozenRecord(frozen);
  if (!record) return emptyBlock();
  const numbers = numbersFor(record, versionIds);
  const all = classifyStatements(record.text, { includeRoomUse }).filter((entry) => inScope(entry, numbers));
  const withSupport = all.map((entry) => ({ ...entry, supported: supportOf(entry, displays) }));
  const setAside = withSupport.filter((entry) => entry.supported === false);
  const active = withSupport.filter((entry) => entry.supported !== false);
  const answered = new Set((Array.isArray(answeredQuestionIds) ? answeredQuestionIds : []).map(String));
  const conflicts = detectDirectionConflicts({ clientBrief, frozen: record, versionIds, displays });
  // When a report has more context than fits, reserve space for decisions
  // and their reasons, then fill with notes. Preserve the original reading order.
  let selected = active;
  if (includeRoomUse && active.length > MAX_STATEMENTS) {
    const keep = new Set(active.filter(row => row.kind !== 'note').slice(0, MAX_STATEMENTS));
    for (const row of active) {
      if (keep.size === MAX_STATEMENTS) break;
      keep.add(row);
    }
    selected = active.filter(row => keep.has(row));
  }
  const priority = active.find((entry) => entry.kind === 'priority') || null;
  return {
    supplied: active.length > 0 || setAside.length > 0,
    source: INSTALLER_COMMENTS_SOURCE,
    rule: INSTALLER_DIRECTION_RULE,
    provenance: {
      fingerprint: record.fingerprint || null,
      captured_at: record.captured_at || null,
      character_count: record.character_count ?? record.text.length,
      scope: record.scope || 'project',
    },
    statements: selected.slice(0, MAX_STATEMENTS).map((entry) => ({
      statement: entry.text,
      kind: entry.kind,
      subjects: entry.subjects,
      reason_recorded: entry.reason_recorded,
      supported_by_verified_design: entry.supported,
      applies_to_version_numbers: entry.versions,
    })),
    row_priority: priority ? { row: priority.row_priority, statement: priority.text } : null,
    unresolved_conflicts: conflicts.filter((entry) => !answered.has(entry.question_id)),
    resolved_conflicts: conflicts.filter((entry) => answered.has(entry.question_id)).map((entry) => entry.subject),
    set_aside: setAside.map((entry) => ({
      statement: entry.text,
      reason: 'the verified design does not carry what this statement recommends, so it is not used',
    })),
  };
}

/**
 * What an interpretation records for one version: the recorded decisions (a direction
 * with its recorded reason, a standalone recorded reason, a recorded row priority) and a
 * summary. An aim, a bare mention and a direction with no recorded reason are NOT
 * recorded decisions: they are carried to the writer as statements and nothing more.
 */
export function installerInterpretation({ frozen = null, versionNumber = null, displays = null } = {}) {
  const record = frozenRecord(frozen);
  if (!record) return null;
  const numbers = versionNumber === null || versionNumber === undefined ? null : [Number(versionNumber)];
  const stated = classifyStatements(record.text)
    .filter((entry) => inScope(entry, numbers))
    .map((entry) => ({ ...entry, supported: supportOf(entry, displays) }));
  const usable = stated.filter((entry) => entry.supported !== false);
  const decisions = [];
  let consumed = -1;
  usable.forEach((entry, index) => {
    if (index <= consumed || entry.kind === 'aim' || entry.kind === 'note') return;
    if (entry.kind === 'direction' && entry.reason_in_self) decisions.push(entry.text);
    else if (entry.kind === 'direction' && entry.reason_from_next) {
      decisions.push(`${entry.text} ${usable[index + 1]?.text || ''}`.trim());
      consumed = index + 1;
    } else if (entry.kind === 'reason' || entry.kind === 'priority') decisions.push(entry.text);
  });
  return {
    decisions: decisions.map((text) => `Installer's recorded direction (project-wide): ${text}`),
    summary: {
      source: INSTALLER_COMMENTS_SOURCE,
      fingerprint: record.fingerprint || null,
      scope: 'project',
      directions: usable.filter((entry) => entry.kind === 'direction')
        .map((entry) => ({ subjects: entry.subjects, reason_recorded: entry.reason_recorded })),
      row_priority: usable.find((entry) => entry.kind === 'priority')?.row_priority || null,
      set_aside: stated.filter((entry) => entry.supported === false).length,
    },
  };
}

/** The block as prompt lines, for a surface that holds no writer input (section regeneration). */
export function installerDirectionLines(block) {
  if (!block?.supplied) return [];
  const lines = [
    '=== INSTALLER\'S PROFESSIONAL DIRECTION (frozen with this proposal; never reproduce its wording) ===',
    block.rule,
  ];
  for (const entry of block.statements || []) {
    lines.push(`- ${entry.kind}${entry.reason_recorded ? ' (reason recorded)' : ' (no reason recorded)'}: ${entry.statement}`);
  }
  if (block.row_priority) lines.push(`- Recorded row priority: the ${block.row_priority.row} row.`);
  for (const conflict of block.unresolved_conflicts || []) {
    lines.push(`- UNRESOLVED CLIENT RESTRICTION: "${conflict.client_statement}" conflicts with a recorded recommendation. Do not argue for it and do not imply agreement.`);
  }
  lines.push('=== END INSTALLER\'S PROFESSIONAL DIRECTION ===');
  return lines;
}

/** The compact view a paragraph rewrite carries. */
export function installerDirectionForRewrite(block) {
  if (!block?.supplied) return null;
  return {
    rule: block.rule,
    statements: (block.statements || []).map((entry) => ({ statement: entry.statement, kind: entry.kind, reason_recorded: entry.reason_recorded })),
    unresolved_conflicts: (block.unresolved_conflicts || []).map((entry) => entry.client_statement),
  };
}

// ── suggestions and clarification discovery ─────────────────────────────────

/** The text of the comments that applies to these versions (statements naming other versions are left out). */
export function installerTextForVersions(text, versionNumbers = null) {
  const numbers = Array.isArray(versionNumbers) && versionNumbers.length > 0 ? versionNumbers.map(Number) : null;
  return sentences(clean(text))
    .map((line) => line.replace(/^[\s•·\-*]+/, '').trim())
    .filter((line) => line && !unsafeReason(line) && inScope({ versions: versionsNamed(line) }, numbers))
    .join('\n');
}

/** The words that reach each design area a clarification question is about. */
const AREA_SUBJECTS = Object.freeze({
  seating: /\bseat(?:s|ing)?\b|\brows?\b|viewing\s+position|rear\s+wall|wall\s+behind/i,
  subwoofers: /\bsubwoofers?\b|\bsubs\b|\bbass\b/i,
  overheads: /\boverheads?\b|height\s+(?:speakers?|channels?)|\bceiling\b/i,
  treatment: /\bacoustic\s+treatment\b|\babfusers?\b|\bpanels?\b|\babsorption\b|\bdiffus\w*/i,
  screen: /\bscreen\b|\bdisplay\b|\bfloating\b|\bprojector|\bprojection\b|\btv\b|television/i,
  layout: /\bsingle[- ]row\b|\brows?\b|\blayout\b/i,
});

/**
 * Whether the installer's comments already EXPLAIN the decision a clarification question
 * is about. A reason stated beside the decision's own subject answers it; a bare mention
 * of the decision does not, so a useful question about its reasoning is still asked. The
 * text passed in is already limited to the statements that apply to the version.
 */
export function installerExplainsQuestion(question, installerText) {
  const pattern = AREA_SUBJECTS[question?.area];
  if (!pattern || !String(installerText || '').trim()) return false;
  return groundedReason({ text: installerText, subjectPatterns: [pattern], contentTerms: [] });
}

// ── Client Brief coverage ───────────────────────────────────────────────────

/** The patterns of the supported professional directions: what the copy states in place of a suggestion. */
export function directionPatterns(block) {
  const keys = new Set();
  for (const entry of block?.statements || []) {
    if (entry.kind === 'direction' && entry.supported_by_verified_design !== false) entry.subjects.forEach((key) => keys.add(key));
  }
  return [...keys].map((key) => SUBJECT_BY_KEY[key].pattern);
}

/** The unresolved conflict an explicit client restriction item belongs to, or null. */
export function conflictForItem(item, block) {
  const subjects = restrictedSubjects(item);
  if (subjects.length === 0) return null;
  return (block?.unresolved_conflicts || []).find((conflict) => subjects.includes(conflict.subject)) || null;
}

/**
 * A client's SUGGESTED solution that a supported professional recommendation replaces
 * with another solution for the same purpose. It is recognised only when the
 * verified design carries the recommendation AND the finished copy states it. The
 * suggested product need not appear: the objective is what is covered.
 */
export function professionalSubstitution({ item = '', block = null, sections = [] } = {}) {
  if (!block?.supplied) return null;
  // Only what the item suggests can be replaced: a subject it rules out never is.
  const itemSubjects = subjectsOf(affirmedText(item)).filter((key) => SUBJECT_BY_KEY[key].category);
  if (itemSubjects.length === 0) return null;
  const unresolved = new Set((block.unresolved_conflicts || []).map((entry) => entry.subject));
  for (const suggested of itemSubjects) {
    const category = SUBJECT_BY_KEY[suggested].category;
    for (const entry of block.statements || []) {
      if (entry.kind !== 'direction' || entry.supported_by_verified_design !== true) continue;
      for (const recommended of entry.subjects) {
        if (recommended === suggested || SUBJECT_BY_KEY[recommended].category !== category || unresolved.has(recommended)) continue;
        for (const section of Array.isArray(sections) ? sections : []) {
          const prose = String(section?.text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
          const passage = sentences(prose).find((line) => SUBJECT_BY_KEY[recommended].pattern.test(line));
          if (passage) return { suggested, recommended, section: section?.section || null, passage: passage.slice(0, 400) };
        }
      }
    }
  }
  return null;
}

export default buildInstallerDirectionBlock;