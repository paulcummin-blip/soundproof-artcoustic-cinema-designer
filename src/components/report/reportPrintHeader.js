import { reportFirstPageMeta } from './reportFirstPageMeta.js';

/**
 * REPORT-05D.1 — the report branding block, stated once.
 *
 * The Sound Proof logo, its two positioning lines and the gaps between them are
 * one coherent element, and its proportions are defined here and nowhere else:
 * every report surface (Technical Report, Visual Report, printed cover, on-screen
 * cover) reads these values, so the branding can never drift between them.
 *
 * The logo is 1:1 with the FIRST strapline ("Professional Home Cinema
 * Engineering") — that line is the block's width authority, and the second line
 * sits smaller, lighter and centred beneath it. The logo keeps its original
 * aspect ratio (1024 × 480).
 *
 * The block is sized so that the strapline — and therefore the logo, which
 * matches it exactly — renders between 75 mm and 80 mm wide in the printed
 * page: 9.2 pt of Didact Gothic sets the line at 76 mm. The width is measured,
 * never assumed: `applyPrintHeaderLogoSizing` reads the strapline in the
 * document that is printed and sets the logo to that width, so a change of type
 * size, face or tracking moves the logo with the line.
 *
 * Screen surfaces state the same proportions in pixels (reportBrandingPx), so the
 * preview and the exported PDF are the same design.
 */
export const REPORT_BRANDING = Object.freeze({
  /**
   * Logo width — matched to the first strapline's rendered width. This is the
   * fallback used until the measurement resolves; at 9.2 pt the strapline sets
   * at 76 mm, so the logo lands in the 75–80 mm masthead range either way.
   */
  logoWidthMm: 76,
  logoAspectRatio: 1024 / 480,
  /** Logo → first strapline: tight, so they read as one element. */
  logoGapMm: 1.2,
  /** First strapline: uppercase, bold, generously tracked. */
  titleSizePt: 9.2,
  titleTrackingEm: 0.1,
  titleWeight: 600,
  /** Second strapline: smaller, lighter, centred beneath the first. */
  subSizePt: 7.8,
  subTrackingEm: 0.06,
  subWeight: 400,
  subGapMm: 0.6,
  /** Clear separation between the branding block and the report title. */
  separationMm: 4.5,
});

const PT_TO_PX = 4 / 3;
const MM_TO_PX = 96 / 25.4;
const px = (value) => Math.round(value * 100) / 100;

/** The same branding proportions for on-screen report surfaces. */
export const reportBrandingPx = Object.freeze({
  logoWidth: Math.round(REPORT_BRANDING.logoWidthMm * MM_TO_PX),
  logoGap: px(REPORT_BRANDING.logoGapMm * MM_TO_PX),
  titleSize: px(REPORT_BRANDING.titleSizePt * PT_TO_PX),
  subSize: px(REPORT_BRANDING.subSizePt * PT_TO_PX),
  subGap: px(REPORT_BRANDING.subGapMm * MM_TO_PX),
  separation: px(REPORT_BRANDING.separationMm * MM_TO_PX),
});

// Physical A4 masthead dimensions shared by Visual and Technical exports.
export const REPORT_PRINT_HEADER = Object.freeze({
  logoWidthMm: REPORT_BRANDING.logoWidthMm,
  logoAspectRatio: 1024 / 480,
  logoUrl: 'https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/a8e555dac_Screenshot2025-08-31at135313.jpg',
  logoGapMm: REPORT_BRANDING.logoGapMm,
  titleGapMm: 1.5,
  dividerGapMm: 2,
  bottomGapMm: 3,
});

/**
 * The two brand positioning lines every report cover carries, directly beneath
 * the Sound Proof logo. One source, so the on-screen cover and the exported PDF
 * cover state the same words in the same order.
 */
export const REPORT_STRAPLINE = Object.freeze({
  title: 'Professional Home Cinema Engineering',
  sub: 'Powered by Artcoustic Design Intelligence (ADI)',
});

/**
 * The first-page metadata line for a report's cover: Project · Client ·
 * Version · Reference · Date, composed by the shared builder so the Technical
 * Report, the Visual Report and their exported PDFs state one identity.
 *
 * @param {Object} project - the Project record
 * @param {{number?: number, name?: string}|null} [version] - the design version this report belongs to
 */
export function reportHeaderMetadata(project = {}, version = null) {
  return reportFirstPageMeta(project, version);
}