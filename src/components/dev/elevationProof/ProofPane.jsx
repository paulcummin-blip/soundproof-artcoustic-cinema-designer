import React, { useEffect, useRef, useState } from 'react';
import { renderArea } from './inspectProofPdf';

const POINTS_PER_CSS_PX = 72 / 96;
const A4 = { width: 595.28, height: 841.89 };

/**
 * One view of a finished PDF page. Zoom and centre come from the parent, so every
 * pane shown together looks at the same place. Drag to move; on the whole page,
 * click to choose where the enlarged views look.
 */
export default function ProofPane({ pdf, page, zoom, centre, onCentre, height = 420, title }) {
  const holder = useRef(null);
  const drag = useRef(null);
  const [width, setWidth] = useState(0);
  const fit = zoom === 'fit';
  const scale = fit ? width / (A4.width / POINTS_PER_CSS_PX) : zoom;
  const shownHeight = fit ? Math.round(width * A4.height / A4.width) : height;

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(holder.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!width) return undefined;
    let live = true;
    const density = window.devicePixelRatio || 1;
    const [w, h] = [width, shownHeight].map((v) => (v / scale) * POINTS_PER_CSS_PX / 2);
    const box = fit ? null : [centre[0] - w, centre[1] - h, centre[0] + w, centre[1] + h];
    renderArea(pdf, page, scale * density, box).then((canvas) => {
      if (!live) return;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${shownHeight}px`;
      canvas.style.display = 'block';
      holder.current?.replaceChildren(canvas);
    });
    return () => { live = false; };
  }, [pdf, page, scale, width, shownHeight, fit, centre]);

  const toPoints = (px) => (px / scale) * POINTS_PER_CSS_PX;
  const release = (event) => {
    const start = drag.current;
    drag.current = null;
    if (!start) return;
    if (fit) {
      const rect = event.currentTarget.getBoundingClientRect();
      onCentre([toPoints(event.clientX - rect.left), A4.height - toPoints(event.clientY - rect.top)]);
    } else {
      onCentre([centre[0] - toPoints(event.clientX - start.x), centre[1] + toPoints(event.clientY - start.y)]);
    }
  };

  return (
    <figure className="m-0 min-w-0">
      <figcaption className="mb-2 min-h-10 text-sm">{title}</figcaption>
      <div
        ref={holder}
        className={`touch-none overflow-hidden border border-border bg-background ${fit ? 'cursor-crosshair' : 'cursor-grab'}`}
        style={{ height: shownHeight || height }}
        onPointerDown={(event) => { drag.current = { x: event.clientX, y: event.clientY }; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerUp={release}
        onPointerCancel={() => { drag.current = null; }}
      />
    </figure>
  );
}