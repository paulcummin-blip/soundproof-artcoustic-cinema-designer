/**
 * ProposalCoverPage
 * -----------------
 * The client-facing cover page for a proposal / client design report.
 *
 * Used for BOTH the on-screen Proposal Editor cover and the exported PDF
 * cover, so the two are identical by construction.
 *
 * Cover hierarchy (top → bottom):
 *   1. full-bleed background image, cropped to cover, with a dark overlay so
 *      white text stays readable
 *   2. top third — the stacked Sound Proof × partner lockup, using the same
 *      brand hierarchy as the app header (see BrandLockup)
 *   3. middle / lower-middle — the report type, then the project name, client,
 *      dealer and project reference. Deliberately small: the project name is
 *      identity, never the visual hero of the cover.
 *   4. bottom — the generated date and the approved Sound Proof strap line
 *
 * The cover carries NO document title. The document type is metadata and lives
 * in the workspace toolbar, not in a large generic headline on the page.
 *
 * The design version is stated for a COMPARISON only, and the proposal's own
 * report type decides it — never the number of versions the project holds. A
 * document that presents ONE design shows no version slot, no version number and
 * no "original design" wording anywhere on its cover.
 *
 * Background priority:
 *   1. the project's selected cover image (ProposalAsset cover_image)
 *   2. the Sound Proof / dealer hero image — the same image as the app header
 *
 * Every identity element is pure white, matching the Sound Proof wordmark.
 * Nothing on this cover is ever grey placeholder text.
 */

import React from 'react';
import { useBrandImage } from '@/components/account/useBrandImage';
import { APPROVED_DEALER_BRANDING } from '@/components/account/defaultDealerBranding';
import BrandLockup from '@/components/ui/BrandLockup';
import CoverVersionBlock from '@/components/proposal/cover/CoverVersionBlock';
import { objectPositionForFocalPoint } from '@/components/proposal/images/proposalImagePlacementAuthority';
import { REPORT_FONT_BODY as FONT } from '@/components/report/typography/reportTypography';
import {
  PROPOSAL_FONT_HEADING,
  PROPOSAL_FONT_BODY,
  PROPOSAL_TRACKING_HEADING,
  PROPOSAL_LEADING_HEADING,
} from '@/components/proposal/typography/proposalTypography';

const WHITE = '#FFFFFF';

/** Cover date in UK format — DD/MM/YYYY. */
function formatCoverDate(value) {
  if (!value) return null;
  // Date-only strings (YYYY-MM-DD) are parsed as UTC midnight, which can shift
  // the day in a timezone behind UTC. Read the parts directly instead.
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()}`;
}

/** Small letterspaced label above an identity value. */
function IdentityValue({
  label,
  value,
  valueSize = 26,
  valueSpacing = '0.02em',
  valueClass,
  heading = false,
}) {
  if (!value) return null;
  return (
    <div>
      <div
        className="proposal-cover-label"
        style={{
          fontFamily: PROPOSAL_FONT_HEADING,
          fontSize: 8,
          fontWeight: 600,
          letterSpacing: '0.26em',
          textTransform: 'uppercase',
          color: WHITE,
        }}
      >
        {label}
      </div>
      <div
        className={valueClass}
        style={{
          fontFamily: PROPOSAL_FONT_HEADING,
          // The project name is the cover title and takes the proposal title
          // role, at a cover scale that never dominates the page. A reference
          // code is metadata and keeps its own small size.
          ...(heading
            ? {
                fontSize: 26,
                fontWeight: 300,
                letterSpacing: PROPOSAL_TRACKING_HEADING,
                lineHeight: PROPOSAL_LEADING_HEADING,
                textTransform: 'uppercase',
              }
            : {
                fontSize: valueSize,
                fontWeight: 300,
                letterSpacing: valueSpacing,
                lineHeight: PROPOSAL_LEADING_HEADING,
              }),
          color: WHITE,
          marginTop: 8,
        }}
      >
        {value}
      </div>
    </div>
  );
}

export default function ProposalCoverPage({
  projectName,
  clientName,
  dealerName,
  projectReference,
  // The exact saved names of the design versions this document was built from:
  // one name for a single-version document, every name for a comparison.
  versionNames = [],
  // The proposal's own report type. It — never the number of versions saved for
  // the project — decides whether this cover states a design version at all.
  proposalType = null,
  reportTypeLabel,
  coverImageUrl,
  heroImageUrl,
  logoUrl,
  generatedDate,
  // Where the cover crop is framed: the plan's focal point for the cover
  // placement, or null, which reads as centre / middle.
  focalPoint = null,
}) {
  // Approved art stays visible while a dealer upload loads, and a failed
  // upload returns to the approved default.
  const heroSrc = useBrandImage(heroImageUrl, APPROVED_DEALER_BRANDING.hero_background_url);
  const logoSrc = useBrandImage(logoUrl, APPROVED_DEALER_BRANDING.white_logo_url);
  const backgroundSrc = coverImageUrl || heroSrc;
  const dateLabel = formatCoverDate(generatedDate);
  const hasReference = !!(projectReference && String(projectReference).trim());
  // A comparison identifies the designs it compares. A System Design Summary
  // presents one design, so its cover states no version identity at all — even
  // where the project holds several saved versions.
  const isComparison = proposalType === 'comparison';

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      style={{ backgroundColor: '#1B1A1A', fontFamily: FONT }}
    >
      {/* ── 1. Full-bleed cover background ── */}
      <img
        data-photo-slot="cover" src={backgroundSrc}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full"
        style={{
          objectFit: 'cover',
          // The crop is framed on the planned focal point; centre / middle until
          // one is chosen, which is the framing the cover has always used.
          objectPosition: !coverImageUrl && backgroundSrc === APPROVED_DEALER_BRANDING.hero_background_url
            ? '0% 50%' : objectPositionForFocalPoint(focalPoint),
          filter: 'brightness(0.94)',
        }}
      />

      {/* Dark overlay — keeps white branding and text readable */}
      <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.42)' }} />
      {/* Top-weighted gradient so the lockup and identity block stay legible */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(to bottom, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.34) 40%, rgba(0,0,0,0.26) 64%, rgba(0,0,0,0.84) 100%)',
        }}
      />

      <div className="relative h-full flex flex-col">
        {/* ── 2. Top third — stacked brand lockup ── */}
        <div
          style={{
            flex: '1 1 0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '32px 32px 0',
          }}
        >
          <BrandLockup spFontSize={34} partnerLogoUrl={logoSrc} />
        </div>

        {/* ── 3. Middle / lower-middle — project identity ── */}
        <div
          style={{
            flex: '1 1 0',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: '0 32px',
          }}
        >
          {/* The report type is stated once, quietly, above the identity. */}
          {reportTypeLabel && (
            <div
              className="proposal-cover-type"
              style={{
                fontFamily: PROPOSAL_FONT_HEADING,
                fontSize: 10,
                fontWeight: 400,
                letterSpacing: '0.24em',
                textTransform: 'uppercase',
                color: WHITE,
                opacity: 0.85,
                marginBottom: 18,
              }}
            >
              {reportTypeLabel}
            </div>
          )}

          <div style={{ width: '100%' }}>
            <IdentityValue
              label="Project"
              value={projectName}
              heading
              valueClass="proposal-cover-name"
            />
          </div>

          {clientName && (
            <div style={{ marginTop: 20, width: '100%' }}>
              <IdentityValue label="Client" value={clientName} valueSize={13} />
            </div>
          )}

          {dealerName && (
            <div
              className="proposal-cover-partner"
              style={{
                fontFamily: PROPOSAL_FONT_HEADING,
                // The dealer sits below the project name in the hierarchy.
                fontSize: 13,
                fontWeight: 400,
                letterSpacing: '0.08em',
                lineHeight: 1.3,
                color: WHITE,
                marginTop: 18,
              }}
            >
              {dealerName}
            </div>
          )}

          {hasReference && (
            <div style={{ marginTop: 20, width: '100%' }}>
              <IdentityValue
                label="Reference"
                value={String(projectReference).trim()}
                valueSize={11}
                valueSpacing="0.10em"
              />
            </div>
          )}

          {/* A comparison names the designs it compares, under the comparison's
              own heading. A single-design document states no version at all: the
              version slot, its number and the saved name are internal identity
              and never reach a client cover. */}
          {isComparison && versionNames.length > 0 && (
            <div style={{ marginTop: 20, width: '100%' }}>
              <CoverVersionBlock versionNames={versionNames} comparing />
            </div>
          )}
        </div>

        {/* ── 4. Bottom — generated date and approved strap line ── */}
        <div
          className="px-8 py-4 flex items-center justify-between gap-6"
          style={{
            marginTop: 26,
            backgroundColor: 'rgba(0,0,0,0.42)',
            borderTop: '1px solid rgba(255,255,255,0.16)',
          }}
        >
          <span
            className="proposal-cover-meta"
            style={{
              fontFamily: PROPOSAL_FONT_BODY,
              fontSize: 12,
              letterSpacing: '0.08em',
              color: WHITE,
              whiteSpace: 'nowrap',
            }}
          >
            {dateLabel || ''}
          </span>
          <div style={{ textAlign: 'right', minWidth: 0 }}>
            <div
              style={{
                fontFamily: PROPOSAL_FONT_HEADING,
                fontSize: 11,
                fontWeight: 300,
                letterSpacing: PROPOSAL_TRACKING_HEADING,
                textTransform: 'uppercase',
                color: WHITE,
                lineHeight: 1.3,
              }}
            >
              {APPROVED_DEALER_BRANDING.heading}
            </div>
            <div
              style={{
                fontFamily: PROPOSAL_FONT_HEADING,
                fontSize: 9,
                fontWeight: 300,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: WHITE,
                lineHeight: 1.3,
                marginTop: 3,
              }}
            >
              {APPROVED_DEALER_BRANDING.subheading}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}