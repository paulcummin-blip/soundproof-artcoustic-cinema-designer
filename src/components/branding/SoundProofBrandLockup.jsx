import React, { useLayoutEffect, useRef, useState } from 'react';
import { REPORT_PRINT_HEADER, REPORT_STRAPLINE } from '@/components/report/reportPrintHeader';

/**
 * The Sound Proof brand lockup — the official logo with its two positioning
 * lines centred directly beneath it.
 *
 * The logo's width is set to the rendered width of the
 * "Professional Home Cinema Engineering" line, so the logo and that line share
 * exactly the same left and right edges. Only the width is set, so the logo
 * keeps its original aspect ratio: no stretching, cropping or distortion.
 *
 * When the available space is narrower than that line, the whole arrangement
 * (logo and both lines) scales down together, so it never wraps or clips on a
 * small screen.
 *
 * The typography, tracking and colours of both lines are supplied by the
 * caller, so every surface keeps exactly the styling it already had.
 */
export default function SoundProofBrandLockup({
  titleStyle,
  subStyle,
  logoStyle,
  style,
  className = '',
  alt = 'Sound Proof',
}) {
  const containerRef = useRef(null);
  const probeRef = useRef(null);
  const [fit, setFit] = useState({ width: null, scale: 1 });

  const titleSize = Number.parseFloat(titleStyle?.fontSize) || 12;
  const subSize = Number.parseFloat(subStyle?.fontSize) || titleSize * 0.8;

  useLayoutEffect(() => {
    const measure = () => {
      const probe = probeRef.current;
      const container = containerRef.current;
      if (!probe || !container) return;
      // The probe carries the line at its base size and never wraps, so its
      // width is that line's true width whatever the container is doing.
      const width = probe.offsetWidth;
      const available = container.clientWidth;
      if (!(width > 0) || !(available > 0)) return;
      // Exact 1:1 whenever the line fits, so the logo edge and the line edge
      // agree precisely. Only when the space is genuinely too narrow does the
      // arrangement scale down, with a hair of margin so it cannot round over
      // the container's edge.
      const scale = width > available ? Math.max(0.1, (available - 1) / width) : 1;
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
    return () => observer.disconnect();
  }, []);

  const logoWidth = fit.width ? fit.width * fit.scale : null;

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ position: 'relative', textAlign: 'center', ...style }}
    >
      <span
        ref={probeRef}
        aria-hidden="true"
        style={{
          ...titleStyle,
          fontSize: titleSize,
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
          ...logoStyle,
        }}
      />
      <div style={{ ...titleStyle, fontSize: titleSize * fit.scale, whiteSpace: 'nowrap' }}>
        {REPORT_STRAPLINE.title}
      </div>
      <div style={{ ...subStyle, fontSize: subSize * fit.scale }}>
        {REPORT_STRAPLINE.sub}
      </div>
    </div>
  );
}