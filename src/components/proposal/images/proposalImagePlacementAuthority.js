/**
 * proposalImagePlacementAuthority.js
 * ----------------------------------
 * The vocabulary and crop rules of the Proposal's editorial image placement.
 *
 * The Proposal is image-led. Two or three strong renders carry it: one dominant
 * full-width landscape, smaller portrait editorial crops beside the copy, and the
 * deliberate RETURN of a source in a different crop later in the document. A
 * source image is never duplicated to make a second crop — a placement points at
 * the one stored asset and states how that file is framed.
 *
 * Presentation only. Nothing here reads a result, writes copy or saves a record,
 * and the module has no imports at all, so it can be run from a plain node script.
 */

export const EDITORIAL_ROLE = Object.freeze({
  /** The one cover image: a dramatic portrait crop. */
  COVER: 'cover',
  /** The dominant treatment: full-width, image-first. */
  LANDSCAPE_FEATURE: 'landscape_feature',
  /** The smaller accent: a portrait crop used among the copy. */
  PORTRAIT_EDITORIAL: 'portrait_editorial',
  /** A large lifestyle image on the seating-style page. */
  SEATING_OPTION: 'seating_option',
  /** One option on a comparison group's own page. */
  COMPARISON_OPTION: 'comparison_option',
  /** The closing full-width landscape. */
  CLOSING_FEATURE: 'closing_feature',
  /**
   * A photograph INTEGRATED INTO A NARRATIVE SECTION'S PAGE: it follows the copy
   * of the section it supports, so the document reads as one brochure instead of
   * carrying a gallery appendix. One or two of these share a page — two only when
   * they are composed together by their own layout (proposalImageFlow).
   */
  FLOW_IMAGE: 'flow_image',
});

export const CROP_ORIENTATION = Object.freeze({
  /** The cover crop: a tight portrait framing. */
  COVER_PORTRAIT: 'cover_portrait',
  /** A portrait editorial accent. */
  PORTRAIT: 'portrait',
  /** The original landscape composition, close to as shot. */
  LANDSCAPE_FULL: 'landscape_full',
});

export const FOCAL_HORIZONTAL = Object.freeze({
  LEFT: 'left',
  CENTRE: 'centre',
  RIGHT: 'right',
});

export const FOCAL_VERTICAL = Object.freeze({
  TOP: 'top',
  MIDDLE: 'middle',
  BOTTOM: 'bottom',
});

/** Centre / middle: what an image with no focal point recorded is framed on. */
export const DEFAULT_FOCAL_POINT = Object.freeze({
  horizontal: FOCAL_HORIZONTAL.CENTRE,
  vertical: FOCAL_VERTICAL.MIDDLE,
});

/**
 * ── Image presentation ──────────────────────────────────────────────────────
 * How ONE image is presented in the proposal, chosen by the designer on the
 * image's own card. It distinguishes the image that carries the document from
 * the image that supports it:
 *
 *   FULL WIDTH      the large editorial image: cinema photographs, interior
 *                   renders, hero images. The treatment the document has always
 *                   given a landscape feature.
 *   DETAIL          a deliberately SMALLER, supporting presentation at about 40
 *                   per cent of the usable content width (30 to 45 per cent is
 *                   the band): dimensioned floor plans, seating arrangements,
 *                   technical drawings, equipment details. It is never composed
 *                   as the page hero, is never promoted to the full content
 *                   width, and is NEVER cropped, so the whole drawing stays
 *                   visible with its dimensions, labels and annotations.
 *   CROPPED DETAIL  a smaller editorial presentation where cropping IS
 *                   permitted, framed on the image's own focal point.
 *
 * An image with NOTHING recorded keeps the behaviour it had before this choice
 * existed: the presentation is a preference, not a migration, and no stored
 * image is re-composed because a field was added. Cropping is only ever
 * permitted where the designer selected a crop-permitting mode.
 */
export const IMAGE_PRESENTATION = Object.freeze({
  FULL_WIDTH: 'full_width',
  DETAIL: 'detail',
  CROPPED_DETAIL: 'cropped_detail',
});

export const IMAGE_PRESENTATION_LABELS = Object.freeze({
  [IMAGE_PRESENTATION.FULL_WIDTH]: 'Full Width',
  [IMAGE_PRESENTATION.DETAIL]: 'Inline Detail',
  [IMAGE_PRESENTATION.CROPPED_DETAIL]: 'Cropped Detail',
});

export const IMAGE_PRESENTATION_HELP = Object.freeze({
  [IMAGE_PRESENTATION.FULL_WIDTH]: 'The large editorial image and the prominent place in the document. Cinema photographs, interior renders and hero images.',
  [IMAGE_PRESENTATION.DETAIL]: 'Shown smaller and never cropped: the whole drawing stays visible, with its dimensions, labels and annotations, it keeps its own proportions, and it can sit beside the copy it explains. Dimensioned plans, seating arrangements and technical drawings.',
  [IMAGE_PRESENTATION.CROPPED_DETAIL]: 'Shown smaller, with cropping allowed: the focal point below decides the part of the frame that is kept. Furniture details, materials, lighting and decorative photography.',
});

const PRESENTATION_VALUES = Object.values(IMAGE_PRESENTATION);

/**
 * The share of the usable content width each presented image is composed at.
 *
 * The two supporting modes take a deliberately SMALLER share of the content
 * column — the band is 30 to 45 per cent — so a detail reads as supporting
 * evidence beside the copy rather than as a second hero, and the difference
 * between a Full Width image and a Detail image is obvious on the sheet. No
 * image is ever normalised to the same size as another: each is composed at the
 * share its own recorded presentation states, and where a page cannot hold a
 * composition properly the document paginates rather than resizing against the
 * designer's choice.
 */
export const PRESENTATION_WIDTH_PERCENT = Object.freeze({
  [IMAGE_PRESENTATION.FULL_WIDTH]: 100,
  [IMAGE_PRESENTATION.DETAIL]: 40,
  [IMAGE_PRESENTATION.CROPPED_DETAIL]: 40,
});

/**
 * HOW AN IMAGE IS SHOWN WHEN THE SOURCE ITSELF IS THE COMPOSITION.
 *
 * FULL WIDTH means the uploaded image is used AS UPLOADED: the full content
 * width, the image's own height and its own proportions. The uploaded
 * composition is intentional, so the renderer never re-crops it, never gives it
 * a fixed height and never imposes a template aspect ratio on it — a taller
 * source stays taller and a shorter source stays shorter. A source too tall for
 * the printable area is scaled as a whole to fit it, which is a scale and never
 * a crop. This is the one authority for that treatment, used by every surface
 * that composes a full-width image.
 */
export const SOURCE_PROPORTION_STYLE = Object.freeze({
  width: '100%',
  height: 'auto',
  maxHeight: 'none',
  objectFit: 'contain',
});

/**
 * The share a DIMENSIONED DRAWING keeps. A drawing that must be shown whole is
 * not reduced to the supporting share: at that size its dimensions, symbols and
 * annotations stop being readable, so it keeps the established legible frame on
 * the same supporting weight. This is about legibility, never prominence — a
 * drawing is still never promoted to the page hero and never leads a page.
 */
export const DRAWING_WIDTH_PERCENT = 58;

/** The two composition weights a recorded presentation choice maps to. */
export const COMPOSITION_WEIGHT = Object.freeze({
  /** The designer's Full Width choice: the prominent, image-first treatment. */
  PRIMARY: 'primary',
  /** A Detail or Cropped Detail choice: deliberately secondary, never the hero. */
  SUPPORTING: 'supporting',
  /** Nothing recorded: composed exactly as the document always composed it. */
  UNSTATED: 'unstated',
});

/**
 * The presentation the designer has chosen for this image, or null where none
 * is recorded. Only the three declared values are read: anything else is null,
 * which composes the image exactly as it was composed before this choice
 * existed, so a bad or unknown value can never crop or shrink an image.
 */
export function imagePresentationOf(asset) {
  const value = recorded(asset?.image_presentation);
  return PRESENTATION_VALUES.includes(value) ? value : null;
}

/**
 * ── Image purpose ───────────────────────────────────────────────────────────
 * WHAT ONE IMAGE IS FOR, told to the composer by the designer. The purpose is
 * the image's intended message, not a label for the file: it is the editorial
 * context the composer reads when it keeps an image near the copy that explains
 * it, and it decides whether the image is a drawing the document must show whole.
 *
 * A purpose is EDITORIAL CONTEXT ONLY. Nothing here reads a result, and a purpose
 * never adds, changes or supports a performance claim. Nothing is inferred from a
 * caption, a file name or the image itself, and an image with no purpose recorded
 * keeps exactly the placement it had before this field existed.
 */
export const IMAGE_PURPOSE = Object.freeze({
  /** The room as a whole: it introduces the design. */
  WHOLE_ROOM: 'whole_room',
  /** A seating arrangement the client is choosing between. */
  SEATING_OPTION: 'seating_option',
  /** A plan, elevation or other dimensioned / technical drawing. */
  LAYOUT_DRAWING: 'layout_drawing',
  /** A finish, material or furnishing detail. */
  INTERIOR_DETAIL: 'interior_detail',
  /** A close view of the equipment itself. */
  PRODUCT_DETAIL: 'product_detail',
  /** Nothing more specific. */
  OTHER: 'other',
});

export const IMAGE_PURPOSE_LABELS = Object.freeze({
  [IMAGE_PURPOSE.WHOLE_ROOM]: 'Whole room',
  [IMAGE_PURPOSE.SEATING_OPTION]: 'Seating option',
  [IMAGE_PURPOSE.LAYOUT_DRAWING]: 'Layout drawing',
  [IMAGE_PURPOSE.INTERIOR_DETAIL]: 'Interior detail',
  [IMAGE_PURPOSE.PRODUCT_DETAIL]: 'Product detail',
  [IMAGE_PURPOSE.OTHER]: 'Other',
});

export const IMAGE_PURPOSE_HELP = Object.freeze({
  [IMAGE_PURPOSE.WHOLE_ROOM]: 'The room as a whole. It introduces the design and can lead a section.',
  [IMAGE_PURPOSE.SEATING_OPTION]: 'A seating arrangement the client is choosing between. It stays with its written option.',
  [IMAGE_PURPOSE.LAYOUT_DRAWING]: 'A plan, elevation or other dimensioned drawing. It is always shown whole: no dimension, symbol or annotation is cropped away, whatever the page has room for.',
  [IMAGE_PURPOSE.INTERIOR_DETAIL]: 'An interior finish, material or furnishing detail that supports the design story.',
  [IMAGE_PURPOSE.PRODUCT_DETAIL]: 'A close view of the equipment itself, supporting the products schedule.',
  [IMAGE_PURPOSE.OTHER]: 'Nothing more specific. The image is composed as the document composes images of its kind.',
});

const PURPOSE_VALUES = Object.values(IMAGE_PURPOSE);

/**
 * The purpose the designer recorded for this image, or null where none is
 * recorded. Only the six declared values are read: anything else is null, which
 * composes the image exactly as it was composed before this choice existed.
 */
export function imagePurposeOf(asset) {
  const value = recorded(asset?.image_purpose);
  return PURPOSE_VALUES.includes(value) ? value : null;
}

/**
 * The purposes whose images are dimensioned or technical work. A drawing
 * identified this way is NEVER cropped, and no page-fit decision may override
 * that: a page that cannot hold the whole drawing gives up space elsewhere.
 */
export const DRAWING_PURPOSES = Object.freeze([IMAGE_PURPOSE.LAYOUT_DRAWING]);

/** Whether this purpose identifies a dimensioned or technical drawing. */
export function isDrawingPurpose(purpose) {
  return DRAWING_PURPOSES.includes(purpose);
}

/** Whether this image is a drawing the document must show whole. */
export function isProtectedDrawing(asset) {
  return isDrawingPurpose(imagePurposeOf(asset)) || ['Plan','Elevation'].includes(asset?.category)
    || ['plan','elevation','technical_drawings','documents','client_logo'].includes(asset?.asset_type)
    || /\.(pdf|svg)([?#]|$)/i.test(asset?.file_url || '');
}

/**
 * THE ONE CROP PERMISSION for a placement.
 *
 * Cropping happens only where the designer selected a crop-permitting mode AND
 * the image is not a drawing the document must show whole. A drawing is protected
 * whatever presentation was selected, so no composition, page-fit or composer
 * decision can ever crop a dimension, a symbol or an annotation away.
 */
export function placementCropAllowed({ presentation = null, purpose = null } = {}) {
  if (isDrawingPurpose(purpose)) return false;
  return presentationCropAllowed(presentation);
}

/**
 * The narrative section a purpose belongs with, where the document has one. The
 * planner uses this to keep a supporting image near the copy it explains; a
 * purpose with no natural section, or a document with none of the listed
 * sections, falls back to the placement the document has always used.
 */
export const PURPOSE_SECTION_TYPES = Object.freeze({
  [IMAGE_PURPOSE.WHOLE_ROOM]: ['system_design_summary', 'executive_summary', 'design_philosophy'],
  [IMAGE_PURPOSE.SEATING_OPTION]: ['seating_style', 'presented_options'],
  // A drawing belongs with the account it explains, and the design overview is
  // where the room, the seating and the system arrangement are introduced: the
  // seating discussion a plan supports is read there.
  [IMAGE_PURPOSE.LAYOUT_DRAWING]: ['system_design_summary', 'spatial_resolution', 'presented_options', 'seating_style'],
  [IMAGE_PURPOSE.INTERIOR_DETAIL]: ['design_philosophy', 'timbre_matching'],
  [IMAGE_PURPOSE.PRODUCT_DETAIL]: ['products', 'system_design_summary'],
  [IMAGE_PURPOSE.OTHER]: [],
});

/** The section types a purpose prefers, in reading order, or an empty list. */
export function purposeSectionTypes(purpose) {
  return PURPOSE_SECTION_TYPES[purpose] || [];
}

/**
 * Whether the chosen presentation permits cropping at all. FULL WIDTH and
 * CROPPED DETAIL crop; DETAIL never does, whatever the space on the page.
 * An image with no preference recorded reads as true, because that is the
 * behaviour it already had.
 */
export function presentationCropAllowed(presentation) {
  if (presentation === null || presentation === undefined || presentation === '') return true;
  return presentation !== IMAGE_PRESENTATION.DETAIL;
}

/** Whether the focal point controls apply to this presentation. */
export function presentationFocalApplies(presentation) {
  return presentationCropAllowed(presentation);
}

/** Whether the designer recorded a presentation choice for this image. */
export function hasRecordedPresentation(asset) {
  return imagePresentationOf(asset) !== null;
}

/**
 * ── The one composition reading of the designer's choice ────────────────────
 * How the presentation recorded on an image composes it in the document, in ONE
 * place, so every surface — the image pages, the section block and the printed
 * pack — reads exactly the same answer and none of them decides for itself.
 *
 *   Full Width        PRIMARY: the prominent image, full content width, its own
 *                     natural proportions, eligible to lead a page.
 *   Detail / Cropped  SUPPORTING: smaller, never the hero, never promoted to the
 *     Detail          full content width; a drawing shown whole keeps the
 *                     legible drawing share.
 *   nothing recorded  UNSTATED: composed exactly as the document always did.
 *
 * @returns {{presentation: string|null, weight: string, widthPercent: number|null,
 *   cropAllowed: boolean, drawing: boolean, heroEligible: boolean}}
 */
export function presentationComposition(asset) {
  const presentation = imagePresentationOf(asset);
  const purpose = imagePurposeOf(asset);
  const drawing = isDrawingPurpose(purpose);
  if (presentation === null) {
    return {
      presentation: null,
      weight: COMPOSITION_WEIGHT.UNSTATED,
      widthPercent: null,
      cropAllowed: true,
      drawing,
      heroEligible: !drawing,
    };
  }
  const primary = presentation === IMAGE_PRESENTATION.FULL_WIDTH;
  return {
    presentation,
    weight: primary ? COMPOSITION_WEIGHT.PRIMARY : COMPOSITION_WEIGHT.SUPPORTING,
    widthPercent: drawing && !primary
      ? DRAWING_WIDTH_PERCENT
      : PRESENTATION_WIDTH_PERCENT[presentation],
    cropAllowed: placementCropAllowed({ presentation, purpose }),
    drawing,
    // Only the Full Width choice may lead a page. A Detail image is supporting
    // evidence and is never promoted to the page hero, whatever the page has
    // room for.
    heroEligible: primary,
  };
}

/** Whether this image carries the document's prominent treatment. */
export function isPrimaryComposition(asset) {
  return presentationComposition(asset).weight === COMPOSITION_WEIGHT.PRIMARY;
}

/** Whether this image is deliberately composed smaller than the content column. */
export function isSupportingComposition(asset) {
  return presentationComposition(asset).weight === COMPOSITION_WEIGHT.SUPPORTING;
}

/**
 * ── PLACE WITH: the section an Inline Detail image belongs with ─────────────
 * An INLINE DETAIL image is supporting evidence, so it is read with the copy it
 * explains. The designer states that in ONE place — the image's own PLACE WITH
 * choice — and that choice is the ONLY authority for where the image is composed.
 *
 * Nothing is inferred for it: not from the image purpose, not from the product or
 * the model, not from the space left on a page, not from a previous placement, and
 * not from the file name. Where no section is chosen the image is placed NOWHERE
 * and the Image Library asks for one ('Choose Proposal section') rather than
 * silently guessing a section, and a page with room for it never claims it.
 *
 * Key Performance Highlights is deliberately absent: that page is an evidence and
 * table-led statement, so it is never offered as a general image-placement target.
 */
export const PROPOSAL_SECTION_TARGET = Object.freeze({
  SYSTEM_DESIGN_SUMMARY: 'system_design_summary',
  SPATIAL_RESOLUTION: 'spatial_resolution',
  DYNAMIC_RANGE: 'dynamic_range',
  TIMBRE_MATCHING: 'timbre_matching',
  OVERALL_DESIGN: 'overall_design',
});

/** The targets in the order the Image Library offers them. */
export const PROPOSAL_SECTION_TARGET_ORDER = Object.freeze([
  PROPOSAL_SECTION_TARGET.SYSTEM_DESIGN_SUMMARY,
  PROPOSAL_SECTION_TARGET.SPATIAL_RESOLUTION,
  PROPOSAL_SECTION_TARGET.DYNAMIC_RANGE,
  PROPOSAL_SECTION_TARGET.TIMBRE_MATCHING,
  PROPOSAL_SECTION_TARGET.OVERALL_DESIGN,
]);

export const PROPOSAL_SECTION_TARGET_LABELS = Object.freeze({
  [PROPOSAL_SECTION_TARGET.SYSTEM_DESIGN_SUMMARY]: 'System Design Summary',
  [PROPOSAL_SECTION_TARGET.SPATIAL_RESOLUTION]: 'Spatial Resolution',
  [PROPOSAL_SECTION_TARGET.DYNAMIC_RANGE]: 'Dynamic Range',
  [PROPOSAL_SECTION_TARGET.TIMBRE_MATCHING]: 'Timbre Matching',
  [PROPOSAL_SECTION_TARGET.OVERALL_DESIGN]: 'Overall Design',
});

/** The control's own label, and what it reads before a section is chosen. */
export const SECTION_TARGET_LABEL = 'Place with';
export const SECTION_TARGET_CHOOSE = 'Choose Proposal section';

const SECTION_TARGET_VALUES = Object.values(PROPOSAL_SECTION_TARGET);

/** Whether this image is presented as an INLINE DETAIL: shown whole, supporting. */
export function isInlineDetail(asset) {
  return imagePresentationOf(asset) === IMAGE_PRESENTATION.DETAIL;
}

/**
 * The Proposal section this image is composed with, or null where none is
 * recorded. Only the five declared sections are read: anything else is null, so a
 * bad value can never place an image in a section that does not exist.
 */
export function sectionTargetOf(asset) {
  const value = recorded(asset?.section_target);
  return SECTION_TARGET_VALUES.includes(value) ? value : null;
}

/**
 * Whether this image still needs its section chosen: an Inline Detail image with
 * no target recorded. The Library asks for one, and the composer places the image
 * nowhere until it is given.
 */
export function inlineDetailAwaitingSection(asset) {
  return isInlineDetail(asset) && sectionTargetOf(asset) === null;
}

/** The two seating styles a Library image may be grouped as. */
export const SEATING_STYLE = Object.freeze({
  LOUNGE: 'lounge',
  RECLINER: 'recliner',
});

export const SEATING_STYLE_LABELS = Object.freeze({
  [SEATING_STYLE.LOUNGE]: 'Lounge seating',
  [SEATING_STYLE.RECLINER]: 'Cinema recliners',
});

/** The section id the seating-style page carries: it is not a stored section. */
export const SEATING_STYLE_SECTION_ID = 'seating_style';

/**
 * ── Comparison images ───────────────────────────────────────────────────────
 * A comparison image is not a gallery image. It is one option in a deliberate
 * visual comparison the designer has marked: two (or more) images that answer
 * the same question — a seating style, a finish, a screen wall — shown together
 * on their own page, full width, each captioned with what it is, with the
 * designer's own message above them.
 *
 * The designer states what is being compared and what the client should
 * understand from it. Nothing here infers a comparison from a caption, a file
 * name or the image itself, and nothing here invents the message: where no note
 * exists anywhere, the page carries neutral text stating that the images are two
 * visual options for the same design.
 */
export const COMPARISON_SECTION_ID = 'comparison_options';

/** The group an image marked as a comparison belongs to when it names none. */
export const DEFAULT_COMPARISON_GROUP = 'Comparison options';

/** The neutral message, used only where no note exists anywhere for the group. */
export const NEUTRAL_COMPARISON_MESSAGE = 'These images show two visual options for the same design. Review the differences in style and layout before selecting the preferred direction.';

/** The question proposal creation asks when comparison images exist. */
export const COMPARISON_MESSAGE_QUESTION = 'What are we comparing, and what is the message?';

/** The helper text that question carries. */
export const COMPARISON_MESSAGE_HELPER = 'These images are marked as comparison images. Add a short note explaining what the client should understand from the comparison.';

const recorded = (value) => String(value ?? '').trim();

/**
 * Whether the designer has marked an image as part of a comparison set.
 * The flag is the statement of intent; an image whose flag is unset but which
 * carries a group name or an option label is read as marked, so a value written
 * elsewhere is never silently lost.
 */
export function isComparisonImage(asset) {
  if (!asset) return false;
  if (asset.comparison_enabled === true) return true;
  if (asset.comparison_enabled === false) return false;
  return recorded(asset.comparison_group).length > 0
    || recorded(asset.comparison_option_label).length > 0;
}

/** The comparison set an image belongs to, by name, or null when it is not one. */
export function comparisonGroupNameOf(asset) {
  if (!isComparisonImage(asset)) return null;
  return recorded(asset.comparison_group) || DEFAULT_COMPARISON_GROUP;
}

/** What the option this image stands for is called, or null when none is stated. */
export function comparisonOptionLabelOf(asset) {
  if (!isComparisonImage(asset)) return null;
  return recorded(asset.comparison_option_label) || null;
}

/** The designer's own message recorded on this image, or null. */
export function comparisonNoteOf(asset) {
  return recorded(asset?.comparison_note) || null;
}

/** The display order this image states inside its group, or null when unstated. */
export function comparisonOrderOf(asset) {
  const value = Number(asset?.comparison_order);
  return Number.isFinite(value) ? value : null;
}

/**
 * The images of one comparison set in the order the page shows them: a stated
 * display order leads (lowest number first), then the gallery order, so an
 * unstated order is never guessed at.
 */
export function orderedComparisonImages(assets = []) {
  return (Array.isArray(assets) ? assets : [])
    .filter((asset) => comparisonGroupNameOf(asset))
    .map((asset, index) => ({ asset, index, order: comparisonOrderOf(asset) }))
    .sort((a, b) => {
      if (a.order !== null && b.order !== null && a.order !== b.order) return a.order - b.order;
      if (a.order !== null && b.order === null) return -1;
      if (a.order === null && b.order !== null) return 1;
      return a.index - b.index;
    })
    .map((entry) => entry.asset);
}

/**
 * The comparison sets a project's images state, in the order the groups are first
 * named, each with the message its page carries.
 *
 * The message is the designer's own note, read from the group's images in
 * display order; where the group states no note, the message supplied for the
 * proposal is used; where neither exists, the neutral message is used. The source
 * travels with the message, so a surface can state which one it is reading.
 *
 * @param {Array} assets — the project's images (any mix of scopes and slots)
 * @param {{proposalMessage?: string|null}} [options]
 * @returns {Array<{id: string, name: string, images: Array, message: string,
 *   message_source: 'image_note'|'proposal'|'neutral'}>}
 */
export function comparisonGroupsOf(assets = [], { proposalMessage = null } = {}) {
  const list = Array.isArray(assets) ? assets : [];
  const names = [];
  list.forEach((asset) => {
    const name = comparisonGroupNameOf(asset);
    if (name && !names.includes(name)) names.push(name);
  });

  return names.map((name) => {
    const images = orderedComparisonImages(list.filter((asset) => comparisonGroupNameOf(asset) === name));
    const note = images.map((image) => comparisonNoteOf(image)).find(Boolean) || null;
    const stated = recorded(proposalMessage) || null;
    return {
      id: name,
      name,
      images,
      message: note || stated || NEUTRAL_COMPARISON_MESSAGE,
      message_source: note ? 'image_note' : (stated ? 'proposal' : 'neutral'),
    };
  });
}

/** The title a comparison group's page carries: the group's own name. */
export function comparisonPageTitle(group) {
  return recorded(group?.name) || DEFAULT_COMPARISON_GROUP;
}

/** Mirrors ASSET_SLOT.COVER: the cover image's slot in the project gallery. */
export const PROPOSAL_COVER_SLOT = 'cover';

const HORIZONTAL_VALUES = Object.values(FOCAL_HORIZONTAL);
const VERTICAL_VALUES = Object.values(FOCAL_VERTICAL);
const SEATING_VALUES = Object.values(SEATING_STYLE);

/** The crop a role is framed in. */
export function cropOrientationForRole(role) {
  if (role === EDITORIAL_ROLE.COVER) return CROP_ORIENTATION.COVER_PORTRAIT;
  if (role === EDITORIAL_ROLE.PORTRAIT_EDITORIAL) return CROP_ORIENTATION.PORTRAIT;
  return CROP_ORIENTATION.LANDSCAPE_FULL;
}

/**
 * An image is available to the proposal unless the designer has hidden it.
 * An image with nothing recorded is available — that is what keeps every image
 * uploaded before these controls existed composed exactly as it was.
 */
export function isUsableInProposal(asset) {
  if (!asset || !asset.file_url) return false;
  if (asset.usage === 'do_not_use') return false;
  if (String(asset.proposal_importance || '').trim().toLowerCase() === 'do not use') return false;
  return true;
}

/** The seating style an image is grouped under, or null when it is not one. */
export function seatingStyleOf(asset) {
  const value = asset?.seating_style;
  return SEATING_VALUES.includes(value) ? value : null;
}

/**
 * Whether this image's CURRENT purpose is a seating option — the one authority
 * for whether seating-specific proposal logic applies to it. The seating_style
 * field is preserved metadata (it still drives the Seating type dropdown and the
 * seating page labels), but an image only enters the seating page, the option
 * guidance and the report's alternative exclusion when its purpose is
 * Seating option. Changing the purpose away hides the seating selector without
 * destroying the saved seating_style, and the image re-enters the narrative.
 */
export function isSeatingOptionImage(asset) {
  return imagePurposeOf(asset) === IMAGE_PURPOSE.SEATING_OPTION;
}

/**
 * The focal point an image is framed on. Only the two declared values are read:
 * anything else is the default, so a bad value can never crop an image oddly.
 */
export function assetFocalPoint(asset) {
  const horizontal = HORIZONTAL_VALUES.includes(asset?.focal_horizontal)
    ? asset.focal_horizontal
    : DEFAULT_FOCAL_POINT.horizontal;
  const vertical = VERTICAL_VALUES.includes(asset?.focal_vertical)
    ? asset.focal_vertical
    : DEFAULT_FOCAL_POINT.vertical;
  return { horizontal, vertical };
}

/** The CSS object-position a focal point frames an image on. */
export function objectPositionForFocalPoint(focalPoint) {
  const horizontal = focalPoint?.horizontal || DEFAULT_FOCAL_POINT.horizontal;
  const vertical = focalPoint?.vertical || DEFAULT_FOCAL_POINT.vertical;
  const x = { left: '0%', centre: '50%', right: '100%' }[horizontal] || '50%';
  const y = { top: '0%', middle: '50%', bottom: '100%' }[vertical] || '50%';
  return `${x} ${y}`;
}

/**
 * One placement of one stored source image.
 *
 * The placement carries the source's identity AND the framing decision, so the
 * same file can be composed twice in two different ways without a second copy of
 * the image ever existing.
 *
 * @param {Object} args
 * @param {Object} args.source      the stored Library image
 * @param {string} args.role        one of EDITORIAL_ROLE
 * @param {string} args.sectionId   the section the placement belongs to
 * @param {number} args.pagePosition the page in the document's narrative order (cover = 1)
 * @param {number} args.order        the placement's order in the document
 */
export function makePlacement({ source, role, sectionId, pagePosition, order, comparison_group = null, comparison_option_label = null }) {
  const presentation = imagePresentationOf(source);
  // The purpose travels with the placement: the composer reads it to keep the
  // image near the copy it explains, and the crop permission below reads it so a
  // drawing is never cropped, whatever presentation was selected.
  const purpose = imagePurposeOf(source);
  const cropAllowed = !isProtectedDrawing(source) && placementCropAllowed({ presentation, purpose });
  return {
    id: `${role}:${source?.id || 'unknown'}:${order}`,
    source_asset_id: source?.id || null,
    source_file_url: source?.file_url || null,
    // Carried so a page can caption its image without a second lookup.
    // An image chosen from the Artcoustic Library always states what it is, even
    // when the designer has edited its caption.
    source_caption: source?.artcoustic_label && !String(source?.caption || '').includes(source.artcoustic_label)
      ? [source?.caption, source.artcoustic_label].filter(Boolean).join(' · ')
      : (source?.caption || null),
    // True for approved Artcoustic imagery, which is captioned as such and is
    // never presented as the client's own cinema.
    is_artcoustic_fallback: source?.is_artcoustic_fallback === true,
    editorial_role: role,
    crop_orientation: cropOrientationForRole(role),
    focal_point: assetFocalPoint(source),
    // THE DESIGNER'S PRESENTATION CHOICE, carried on the placement so the
    // composer and the renderer honour it without a second lookup. Null where
    // none is recorded, which is composed exactly as the document always
    // composed it. crop_allowed is the permission itself: where it is false the
    // image is shown whole, whatever the page has room for.
    image_presentation: presentation,
    // WHAT THE IMAGE IS FOR — editorial context for the composer, carried on the
    // placement so a page does not have to look the source up again.
    image_purpose: purpose,
    // PLACE WITH — the Proposal section the designer chose for this image, where
    // one is recorded. Carried so the composer and the pack state which section an
    // Inline Detail image belongs with without looking the source up again. It is
    // read ONLY for an Inline Detail presentation, and there it is the authority:
    // nothing else decides the section that image is composed in.
    section_target: sectionTargetOf(source),
    crop_allowed: cropAllowed,
    // Stated so the renderer and the composer can say WHY an image is shown
    // whole rather than appearing to ignore the presentation that was selected.
    crop_protected: isProtectedDrawing(source),
    // The share the composer and the renderer compose this image at. A
    // dimensioned drawing that must be shown whole keeps the legible drawing
    // share rather than the supporting share, because at the supporting size its
    // dimensions and annotations stop being readable. A Full Width choice always
    // keeps the full content width.
    presentation_width_percent: presentation
      ? (isDrawingPurpose(purpose) && presentation !== IMAGE_PRESENTATION.FULL_WIDTH
        ? DRAWING_WIDTH_PERCENT
        : PRESENTATION_WIDTH_PERCENT[presentation])
      : null,
    section_id: sectionId ?? null,
    page_position: pagePosition ?? null,
    placement_order: order ?? null,
    // A comparison option carries its own group and what it stands for, so its
    // page states the option under the image without a second lookup. Null on
    // every other placement.
    comparison_group: comparison_group || null,
    comparison_option_label: comparison_option_label || null,
  };
}