import React, { useLayoutEffect, useRef, useState } from 'react';
import { REPORT_PRINT_HEADER, REPORT_STRAPLINE } from '@/components/report/reportPrintHeader';

/**
 * The single authoritative Sound Proof brand lockup — the official logo with its
 * two positioning lines centred directly beneath it.
 *
 * The logo's width is set to the rendered width of the
 * "PROFESSIONAL HOME CINEMA ENGINEERING" line, so the logo and that line share
 * exactly the same left and right edges. Only the width is set, so the logo
 * keeps its original aspect ratio: no stretching, cropping or distortion. The
 * second line is centred beneath it.
 *
 * Every typographic value — face, size, weight, case, tracking, colour and the
 * vertical gaps — is defined here and nowhere else. Callers cannot pass their
 * own styling, so the main menu, the report generation, completion and failure
 * screens and every other surface state one identical brand block. When the
 * available space is narrower than that line, the whole arrangement scales down
 * together, so it never wraps or clips and its proportions never change.
 */
const FONT = 'Didact Gothic, Century Gothic, sans-serif';

const TITLE_STYLE = {
  fontFamily: FONT,
  fontSize: 10,
  fontWeight: 600,
  fontStyle: 'normal',
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
  lineHeight: 1.3,
  color: '#1B1A1A',
  textAlign: 'center',
};

const SUB_STYLE = {
  fontFamily: FONT,
  fontSize: 8,
  fontWeight: 500,
  fontStyle: 'normal',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  lineHeight: 1.3,
  color: '#625143',
  textAlign: 'center',
};

const LOGO_GAP_PX = 6;
const SUB_GAP_PX = 2;

export default function SoundProofBrandLockup({ style, className = '', alt = 'Sound Proof', matchWidthTo = null }) {
  const containerRef = useRef(null);
  const probeRef = useRef(null);
  const [fit, setFit] = useState({ width: null, scale: 1 });

  useLayoutEffect(() => {
    const measure = () => {
      const probe = probeRef.current;
      const container = containerRef.current;
      if (!probe || !container) return;
      // The probe carries the line at its base size and never wraps, so its
      // width is that line's true width whatever the container is doing.
      const width = matchWidthTo ? probe.getBoundingClientRect().width : probe.offsetWidth;
      const available = container.clientWidth;
      if (!(width > 0) || !(available > 0)) return;
      // On the generation screen, follow the actual heading as fonts and
      // viewport size change. Other surfaces keep the original sizing.
      const target = matchWidthTo?.getBoundingClientRect().width;
      const scale = target > 0
        ? Math.min(target, available) / width
        : width > available ? Math.max(0.1, (available - 1) / width) : 1;
      setFit((previous) => (
        previous.width === width && previous.scale === scale
          ? previous
          : { width, scale }
      ));
    };

    measure();
    // The line's width depends on the resolved face, so measure again once the
    // web fonts have settled.
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(measure).catch(() => {});
    }
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(measure);
    if (containerRef.current) observer.observe(containerRef.current);
    if (matchWidthTo) {
      observer.observe(matchWidthTo);
      if (probeRef.current) observer.observe(probeRef.current);
    }
    return () => observer.disconnect();
  }, [matchWidthTo]);

  const logoWidth = fit.width ? fit.width * fit.scale : null;
  const gapScale = matchWidthTo ? fit.scale : 1;

  return (
    <div
      ref={containerRef}
      className={className}
      data-soundproof-brand-lockup="true"
      style={{ position: 'relative', textAlign: 'center', ...style }}
    >
      <span
        ref={probeRef}
        aria-hidden="true"
        style={{
          ...TITLE_STYLE,
          whiteSpace: 'nowrap',
          position: 'absolute',
          left: 0,
          top: 0,
          visibility: 'hidden',
          pointerEvents: 'none',
        }}
      >
        {REPORT_STRAPLINE.title}
      </span>
      <img
        src={REPORT_PRINT_HEADER.logoUrl}
        alt={alt}
        style={{
          display: 'block',
          margin: '0 auto',
          height: 'auto',
          maxWidth: '100%',
          ...(logoWidth ? { width: `${logoWidth}px` } : null),
        }}
      />
      <div style={{ ...TITLE_STYLE, fontSize: TITLE_STYLE.fontSize * fit.scale, marginTop: LOGO_GAP_PX * gapScale }}>
        {REPORT_STRAPLINE.title}
      </div>
      <div style={{ ...SUB_STYLE, fontSize: SUB_STYLE.fontSize * fit.scale, marginTop: SUB_GAP_PX * gapScale }}>
        {REPORT_STRAPLINE.sub}
      </div>
    </div>
  );
}