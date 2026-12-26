/**
 * reportTypography.js
 * -------------------
 * THE single shared typography system for every generated client-facing
 * Sound Proof output:
 *
 *   - Visual Report (RP22ClientReport)
 *   - Technical Report (RP22Report)
 *   - Proposal / System Design Summary / System Design Comparison documents
 *   - every exported PDF and on-screen preview of the above
 *
 * Nothing in this file changes report content, calculations, scoring or
 * layout logic. It only decides how type is set.
 *
 * ── FONT RULES ────────────────────────────────────────────────────────────
 *   Headings: Didact Gothic
 *   Body:     Didact Gothic Regular, Didact Gothic Italic where italics apply
 *   Fallback: Century Gothic when a preferred face is unavailable
 *
 * ── RATIOS ────────────────────────────────────────────────────────────────
 *   A4 printed documents — the APPROVED physical sizes, taken from
 *   REPORT_TYPE_ROLES below, which is the one authority:
 *     document title   24pt   page heading     18pt   section heading 14pt
 *     parameter title  12pt   key result       16pt   body            11pt
 *     table content    10pt   table heading     9pt   pill            10pt
 *     drawing label     9pt   caption           9pt
 *
 *   Presentations (1920 x 1080)
 *     title 60pt   header 40pt   subheader 24pt   body 14pt   meta 12pt
 *
 * The relationship between title, header, subheader and body is fixed. A
 * consumer may adapt absolute sizes to its output format, but always through
 * the profile here, never with a local number. REPORT-07B.4: the A4 profile's
 * numbers ARE the role sizes — the profile states no number of its own, so a
 * stylesheet token and an inline role can never disagree.
 *
 * Trackings are expressed in em: +100 = 0.1em, +50 = 0.05em.
 *
 * Pure module: no React, no side effects, no runtime APIs.
 */

/* ── Fonts ─────────────────────────────────────────────────────────────── */

/**
 * REPORT-06.1. Didact Gothic is the report family's ONE face.
 *
 * The PDF capture embeds Didact Gothic and nothing else (see reportCaptureFont),
 * so any face named ahead of it in a stack is a face the exported document does
 * not have: the capture substitutes its own default and the printed typography
 * stops matching the approved report. The heading token therefore names Didact
 * Gothic first, exactly as the body token always has, and the hierarchy, sizes,
 * weights, tracking and leading are unchanged.
 */
export const REPORT_FONT_HEADING =
  "'Didact Gothic', 'Century Gothic', sans-serif";

export const REPORT_FONT_BODY =
  "'Didact Gothic', 'Century Gothic', sans-serif";

/** Tracking values (+100 for headings, normal for body). */
export const REPORT_TRACKING_HEADING = '0.1em';
export const REPORT_TRACKING_BODY = 'normal';

/** Line heights for headings and body copy. */
export const REPORT_LEADING_HEADING = 1.2;
export const REPORT_LEADING_BODY = 1.4;

/**
 * The report masthead's title at the stronger of the two settings the report
 * family uses. The consolidated Project Report's opening page takes it: that
 * page is the document's own front door, so its title carries more presence
 * than the same title does on another report's cover. Everything else about the
 * masthead — its fonts, colour, tracking and the divider that closes it — is
 * unchanged, and every other report keeps the standard masthead size.
 *
 * REPORT-07B.4: the title is a document title, and a document title has ONE
 * approved printed size (24pt). The lead setting therefore states the same size
 * and differs only in the space around it — the branding above it is given more
 * room — so the Project Report's opening page reads stronger without the
 * document title ever printing at two different physical sizes.
 */
export const REPORT_MASTHEAD_TITLE_LEAD = '24pt';

/* ── THE approved Technical Report type hierarchy ──────────────────────── */
/**
 * REPORT-07. The approved A4 printed hierarchy, by ROLE.
 *
 * This table is the single authority for report type roles. A component names
 * the role its text serves and reads the size, weight, tracking, leading, case
 * and colour from here; it never states a number of its own. Equivalent text
 * therefore prints at the same physical size on every page, whatever frame it
 * sits in, and a future change to the hierarchy is one edit rather than a
 * search for scattered point sizes.
 *
 * Sizes are the approved standard:
 *   document title 24 · page heading 18 · section heading 14 · parameter title 12
 *   key result 16 · body 11 · product justification 11 · product name 11
 *   table content 10 · table heading 9 · performance pill 10
 *   drawing label 9 · caption 9
 *
 * Case is deliberate, not decorative: headings may carry the restrained
 * uppercase treatment, body copy and ordinary supporting information stay in
 * sentence case.
 */
export const REPORT_TYPE_ROLES = Object.freeze({
  /** The document's own title, on its masthead. */
  documentTitle: Object.freeze({
    size: '24pt', weight: 400, tracking: '0.1em', leading: 1.15,
    transform: 'uppercase', colour: '#213428', family: REPORT_FONT_HEADING,
  }),
  /** A page's main heading, e.g. RP22 PARAMETERS. */
  pageHeading: Object.freeze({
    size: '18pt', weight: 400, tracking: '0.08em', leading: 1.2,
    transform: 'uppercase', colour: '#213428', family: REPORT_FONT_HEADING,
  }),
  /** A section or category heading within a page. */
  sectionHeading: Object.freeze({
    size: '14pt', weight: 400, tracking: '0.08em', leading: 1.25,
    transform: 'uppercase', colour: '#213428', family: REPORT_FONT_HEADING,
  }),
  /** A parameter card's title. Sentence case: it names a subject, not a section. */
  parameterTitle: Object.freeze({
    size: '12pt', weight: 400, tracking: '0.005em', leading: 1.2,
    transform: 'none', colour: '#213428', family: REPORT_FONT_HEADING,
  }),
  /** The parameter's own achieved result — the one emphasised number on a card. */
  keyResult: Object.freeze({
    size: '16pt', weight: 700, tracking: '0.02em', leading: 1.1,
    transform: 'none', colour: '#213428', family: REPORT_FONT_HEADING,
  }),
  /** Ordinary body copy and technical explanation. */
  body: Object.freeze({
    size: '11pt', weight: 400, tracking: REPORT_TRACKING_BODY, leading: 1.4,
    transform: 'none', colour: '#3E4349', family: REPORT_FONT_BODY,
  }),
  /** The product selection justification beneath a result. */
  productJustification: Object.freeze({
    size: '11pt', weight: 400, tracking: REPORT_TRACKING_BODY, leading: 1.35,
    transform: 'none', colour: '#3E4349', family: REPORT_FONT_BODY,
  }),
  /** A specified product name — the same size as its justification, emphasised. */
  productName: Object.freeze({
    size: '11pt', weight: 700, tracking: REPORT_TRACKING_BODY, leading: 1.35,
    transform: 'none', colour: '#213428', family: REPORT_FONT_BODY,
  }),
  /** Table cell content. */
  tableContent: Object.freeze({
    size: '10pt', weight: 400, tracking: REPORT_TRACKING_BODY, leading: 1.35,
    transform: 'none', colour: '#3E4349', family: REPORT_FONT_BODY,
  }),
  /** Table column and row headings. */
  tableHeading: Object.freeze({
    size: '9pt', weight: 600, tracking: '0.08em', leading: 1.25,
    transform: 'uppercase', colour: '#625143', family: REPORT_FONT_BODY,
  }),
  /** An RP22 performance pill's label. */
  performancePill: Object.freeze({
    size: '10pt', weight: 600, tracking: '0.04em', leading: 1,
    transform: 'uppercase', colour: '#FFFFFF', family: REPORT_FONT_HEADING,
  }),
  /** Drawing labels, dimensions and annotations. */
  drawingLabel: Object.freeze({
    size: '9pt', weight: 400, tracking: '0.02em', leading: 1.2,
    transform: 'none', colour: '#3E4349', family: REPORT_FONT_BODY,
  }),
  /** Secondary captions, metadata and small supporting lines. */
  caption: Object.freeze({
    size: '9pt', weight: 400, tracking: '0.04em', leading: 1.35,
    transform: 'none', colour: '#625143', family: REPORT_FONT_BODY,
  }),
});

/** Every role name, in document order. */
export const REPORT_TYPE_ROLE_NAMES = Object.freeze(Object.keys(REPORT_TYPE_ROLES));

/**
 * The full type recipe for one role, as a style object.
 *
 * @param {string} role - a key of REPORT_TYPE_ROLES
 * @param {Object} [overrides] - colour or spacing only; never size, weight or case
 * @returns {React.CSSProperties}
 */
export function reportTypeRole(role, overrides = {}) {
  const token = REPORT_TYPE_ROLES[role] || REPORT_TYPE_ROLES.body;
  return {
    fontFamily: token.family,
    fontSize: token.size,
    fontWeight: token.weight,
    letterSpacing: token.tracking,
    lineHeight: token.leading,
    textTransform: token.transform,
    color: token.colour,
    ...overrides,
  };
}

/**
 * The approved printed size of one role — for the places that must state a
 * size without the rest of the recipe (a CSS string, an SVG attribute).
 *
 * @param {string} role
 * @returns {string}
 */
export function reportTypeSize(role) {
  return (REPORT_TYPE_ROLES[role] || REPORT_TYPE_ROLES.body).size;
}

/* ── Section heading gap ───────────────────────────────────────────────── */

/**
 * The vertical space between a report section heading and the copy beneath it.
 *
 * One value governs every section on every Technical Report surface: screen
 * output states the gap in px, the printed PDF carries the same distance in
 * millimetres. ReportPrintStyles applies it to every element carrying the
 * `data-report-section-heading` marker — on screen and in print — and states
 * the print rule last in its stylesheet so no component-level heading margin
 * can outrank it.
 */
export const REPORT_SECTION_HEADING_GAP_PX = 18;
/** 4.8 mm ≈ 18 px — the printed statement of the same gap. */
export const REPORT_SECTION_HEADING_GAP_PRINT = '4.8mm';

/* ── Profiles ──────────────────────────────────────────────────────────── */

export const REPORT_PROFILES = {
  /**
   * A4 printed / exported documents.
   *
   * REPORT-07B.4: every entry resolves to the APPROVED ROLE SIZE above — this
   * table states no number of its own. It exists so a stylesheet can name a
   * role (`--report-header-size`) without importing the role table; the number
   * it resolves to is the role's, so a printed page and an inline role can
   * never print the same text at two different sizes.
   *
   * title 24 · header 18 · subheader 14 · body 11 · meta 9.
   */
  a4: {
    key: 'a4',
    label: 'A4 document',
    title: REPORT_TYPE_ROLES.documentTitle.size,
    header: REPORT_TYPE_ROLES.pageHeading.size,
    subheader: REPORT_TYPE_ROLES.sectionHeading.size,
    body: REPORT_TYPE_ROLES.body.size,
    meta: REPORT_TYPE_ROLES.caption.size,
  },
  /** 16:9 presentation output (1920 x 1080). */
  presentation: {
    key: 'presentation',
    label: 'Presentation (1920 x 1080)',
    title: '60pt',
    header: '40pt',
    subheader: '24pt',
    body: '14pt',
    meta: '12pt',
  },
};

export const DEFAULT_REPORT_PROFILE = 'a4';

/**
 * @param {string} [profile]
 * @returns {{key: string, label: string, title: string, header: string, subheader: string, body: string}}
 */
export function resolveReportProfile(profile = DEFAULT_REPORT_PROFILE) {
  return REPORT_PROFILES[profile] || REPORT_PROFILES[DEFAULT_REPORT_PROFILE];
}

/**
 * The canonical CSS custom properties for a profile. Consumers set these once
 * on their report root and then reference them (var(--report-body-size) etc.)
 * so a size is never written twice.
 *
 * @param {string} [profile]
 * @returns {Record<string, string>}
 */
export function reportTypographyVars(profile = DEFAULT_REPORT_PROFILE) {
  const resolved = resolveReportProfile(profile);
  return {
    '--report-font-heading': REPORT_FONT_HEADING,
    '--report-font-body': REPORT_FONT_BODY,
    '--report-title-size': resolved.title,
    '--report-header-size': resolved.header,
    '--report-subheader-size': resolved.subheader,
    '--report-body-size': resolved.body,
    '--report-meta-size': resolved.meta,
    '--report-heading-tracking': REPORT_TRACKING_HEADING,
    '--report-body-tracking': REPORT_TRACKING_BODY,
    '--report-heading-leading': String(REPORT_LEADING_HEADING),
    '--report-body-leading': String(REPORT_LEADING_BODY),
    // The approved role sizes, so a stylesheet states the ROLE and never a number.
    '--report-document-title-size': REPORT_TYPE_ROLES.documentTitle.size,
    '--report-page-heading-size': REPORT_TYPE_ROLES.pageHeading.size,
    '--report-section-heading-size': REPORT_TYPE_ROLES.sectionHeading.size,
    '--report-parameter-title-size': REPORT_TYPE_ROLES.parameterTitle.size,
    '--report-key-result-size': REPORT_TYPE_ROLES.keyResult.size,
    '--report-table-content-size': REPORT_TYPE_ROLES.tableContent.size,
    '--report-table-heading-size': REPORT_TYPE_ROLES.tableHeading.size,
    '--report-pill-size': REPORT_TYPE_ROLES.performancePill.size,
    '--report-drawing-label-size': REPORT_TYPE_ROLES.drawingLabel.size,
    '--report-caption-size': REPORT_TYPE_ROLES.caption.size,
    '--report-product-justification-size': REPORT_TYPE_ROLES.productJustification.size,
    '--report-product-name-size': REPORT_TYPE_ROLES.productName.size,
  };
}

/* ── Inline role styles ────────────────────────────────────────────────── */
/**
 * Inline counterparts of the CSS roles, for components that must set type
 * through the style attribute (cover pages, SVG text, portals).
 *
 * Roles: 'title' | 'header' | 'subheader' | 'body'
 *
 * @param {'title'|'header'|'subheader'|'body'} role
 * @param {string} [profile]
 * @returns {React.CSSProperties}
 */
export function reportRoleStyle(role, profile = DEFAULT_REPORT_PROFILE) {
  const resolved = resolveReportProfile(profile);
  if (role === 'body') {
    return {
      fontFamily: REPORT_FONT_BODY,
      fontSize: resolved.body,
      letterSpacing: REPORT_TRACKING_BODY,
      lineHeight: REPORT_LEADING_BODY,
      textTransform: 'none',
    };
  }
  const sizeByRole = {
    title: resolved.title,
    header: resolved.header,
    subheader: resolved.subheader,
  };
  return {
    fontFamily: REPORT_FONT_HEADING,
    fontSize: sizeByRole[role] || resolved.subheader,
    fontWeight: 300,
    letterSpacing: REPORT_TRACKING_HEADING,
    lineHeight: REPORT_LEADING_HEADING,
    textTransform: 'uppercase',
  };
}

/* ── Section-heading and body roles ────────────────────────────────────── */

/**
 * The brand recipe for a report SECTION heading — a page title, a section
 * heading or a card heading — at the size the caller's frame can carry.
 *
 * Family (Didact Gothic), weight, tracking (+100), line height (1.2) and case
 * all come from the tokens above, so no report surface can set its own: the
 * Technical Report, the Visual Report and the proposal pack read this one
 * function. Only the size is the caller's, because the Technical Report's A4
 * frames are fixed-height and carry a smaller size where the frame cannot hold
 * the profile's 22pt.
 *
 * @param {string|number} fontSize - the frame's size, e.g. '18pt'
 * @param {Object} [overrides]     - colour, margins and the like (never type)
 * @returns {React.CSSProperties}
 */
export function reportSectionHeadingStyle(fontSize, overrides = {}) {
  return {
    fontFamily: REPORT_FONT_HEADING,
    fontWeight: 300,
    letterSpacing: REPORT_TRACKING_HEADING,
    lineHeight: REPORT_LEADING_HEADING,
    textTransform: 'uppercase',
    fontSize,
    ...overrides,
  };
}

/**
 * The body-copy counterpart: Didact Gothic, sentence case, normal tracking and
 * 1.4 leading. A4 report copy is 11pt; a caller passes the size its frame can
 * carry, as the fixed Technical Report frames do.
 *
 * @param {string|number} [fontSize]
 * @param {Object} [overrides]
 * @returns {React.CSSProperties}
 */
export function reportBodyStyle(fontSize = REPORT_TYPE_ROLES.body.size, overrides = {}) {
  return {
    fontFamily: REPORT_FONT_BODY,
    letterSpacing: REPORT_TRACKING_BODY,
    lineHeight: REPORT_LEADING_BODY,
    textTransform: 'none',
    fontSize,
    ...overrides,
  };
}

/* ── CSS builder ───────────────────────────────────────────────────────── */

/**
 * The shared typography stylesheet for one report root.
 *
 * Emits the profile's custom properties on the scope root, then:
 *   - the title role (.report-title) for a document title on its cover
 *   - the header role (h1, h2, .report-header) for section headings —
 *     in these reports h1 is a page's section heading, never the
 *     document title, so it stays at header scale
 *   - the subheader role (h3, h4, .report-subheader)
 *   - the body role (p, li, td, th, .report-body)
 *
 * A consumer that needs a narrower context (a print-only block, a specific
 * page frame) passes `scope` as that selector list and optionally `prefix`
 * to raise specificity to match surrounding rules.
 *
 * @param {Object} options
 * @param {string} options.scope   Root selector, e.g. '.rp22-report'
 * @param {string} [options.profile]
 * @param {string} [options.prefix] Optional selector prefix (e.g. 'body.printing ')
 * @param {boolean} [options.includeBodyRole] Set false on a screen-only
 *   preview that keeps its own screen-adapted body sizes but still shares
 *   the families, custom properties and heading roles.
 * @returns {string} CSS text
 */
export function buildReportTypographyCss({
  scope,
  profile = DEFAULT_REPORT_PROFILE,
  prefix = '',
  includeBodyRole = true,
} = {}) {
  const root = `${prefix}${scope}`;
  const vars = reportTypographyVars(profile);

  const varBlock = Object.entries(vars)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');

  /**
   * One CSS rule per ROLE, generated from the role table. A role's family, size,
   * weight, tracking, leading and case are therefore stated once, in
   * REPORT_TYPE_ROLES, and every element the rule reaches prints with exactly the
   * recipe an inline `reportTypeRole(...)` call would produce — which is what
   * makes a page heading on page 2 and a page heading on page 39 the same size.
   *
   * The heading family keeps `!important`: several report frames set a family
   * inline, and the approved face must win on every one of them.
   */
  const roleRule = (selectors, role, { importantFamily = false } = {}) => {
    const token = REPORT_TYPE_ROLES[role] || REPORT_TYPE_ROLES.body;
    return `${selectors} {
  font-family: ${token.family}${importantFamily ? ' !important' : ''};
  font-size: ${token.size};
  font-weight: ${token.weight};
  letter-spacing: ${token.tracking};
  line-height: ${token.leading};
  text-transform: ${token.transform};
}`;
  };

  const bodyRoleBlock = includeBodyRole
    ? `\n${roleRule(`${root} p,\n${root} li,\n${root} td,\n${root} th,\n${root} .report-body`, 'body')}\n`
    : '';

  return `
/* ── Shared report typography — generated by reportTypography.js ── */
${root} {
${varBlock}
  font-family: var(--report-font-body);
}

${roleRule(`${root} .report-title`, 'documentTitle', { importantFamily: true })}

${roleRule(`${root} h1,\n${root} h2,\n${root} .report-header`, 'pageHeading', { importantFamily: true })}

${roleRule(`${root} h3,\n${root} h4,\n${root} .report-subheader`, 'sectionHeading', { importantFamily: true })}
${bodyRoleBlock}`.trim();
}