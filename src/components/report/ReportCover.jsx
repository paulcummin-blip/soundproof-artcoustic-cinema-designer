import React from 'react';
import { REPORT_FONT_BODY, reportRoleStyle } from '@/components/report/typography/reportTypography';
import ReportPrintHeader from '@/components/report/ReportPrintHeader';
import { REPORT_PRINT_HEADER, REPORT_STRAPLINE, reportBrandingPx } from '@/components/report/reportPrintHeader';
import { useStraplineLogoWidth } from '@/components/report/useStraplineLogoWidth';

export const LOGO_URL = REPORT_PRINT_HEADER.logoUrl;

// Single source of truth for the report cover branding — logo, positioning lines,
// rule, divider, title and project metadata line. Used by both the in-app screen
// header and the exported PDF cover page so the two stay visually identical.
//
// `title` is the report's own main headline, `meta` its project metadata line.
// A report that passes no meta keeps the standalone cover presentation.
export default function ReportCover({ variant = 'screen', project, title = 'RP22 Compliance Report', meta = null, className = '' }) {
    const { straplineRef, logoWidthPx } = useStraplineLogoWidth();
    // The shared branding proportions, in screen pixels: the same design the
    // printed header states in millimetres.
    const BRAND = reportBrandingPx;
    if (variant === 'print') {
        return <ReportPrintHeader title={title} project={project} meta={meta} className={className} />;
    }

    return (
        <div className={`flex flex-col items-center text-center mb-8 pb-6 ${className}`} style={{ borderBottom: '1px solid #DCDBD6' }}>
            <img
                src={LOGO_URL}
                alt="Sound Proof"
                style={{ width: logoWidthPx || BRAND.logoWidth, objectFit: 'contain', marginBottom: BRAND.logoGap }}
            />
            <div
                style={{
                    fontSize: BRAND.titleSize,
                    fontWeight: 600,
                    letterSpacing: '0.1em',
                    lineHeight: 1.25,
                    textTransform: 'uppercase',
                    color: '#1B1A1A',
                    fontFamily: REPORT_FONT_BODY,
                }}
            >
                <span ref={straplineRef} style={{ display: 'inline-block', whiteSpace: 'nowrap' }}>{REPORT_STRAPLINE.title}</span>
            </div>
            <div
                style={{
                    fontSize: BRAND.subSize,
                    fontWeight: 400,
                    letterSpacing: '0.06em',
                    lineHeight: 1.25,
                    textTransform: 'uppercase',
                    color: '#625143',
                    marginTop: BRAND.subGap,
                    fontFamily: REPORT_FONT_BODY,
                }}
            >
                <span style={{ display: 'inline-block', whiteSpace: 'nowrap' }}>{REPORT_STRAPLINE.sub}</span>
            </div>
            <div style={{ width: 64, height: 1, backgroundColor: '#C1B6AD', marginTop: BRAND.separation, marginBottom: 14 }} />
            {/* Same header role as the printed cover, so the on-screen header
                and the exported cover page stay visually identical. */}
            <h1
                className="font-report-heading"
                style={{ ...reportRoleStyle('header'), color: '#1B1A1A', margin: 0 }}
            >
                {title}
            </h1>
            {/* The project metadata line sits beneath the headline, centred and
                one step smaller than body copy: secondary, never the headline. */}
            {meta ? (
                <div
                    style={{
                        fontSize: 10,
                        fontWeight: 400,
                        letterSpacing: '0.05em',
                        color: '#625143',
                        marginTop: 10,
                        textAlign: 'center',
                        fontFamily: 'Didact Gothic, Century Gothic, sans-serif',
                    }}
                >
                    {meta}
                </div>
            ) : null}
        </div>
    );
}