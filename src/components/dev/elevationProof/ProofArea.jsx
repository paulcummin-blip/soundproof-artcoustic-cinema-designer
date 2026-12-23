import React, { useEffect, useRef } from 'react';
import { renderArea } from './inspectProofPdf';

/** One rendered area of a finished proof PDF, at a stated magnification. */
export default function ProofArea({ pdf, page, scale, box = null, label }) {
  const holder = useRef(null);
  useEffect(() => {
    let live = true;
    renderArea(pdf, page, scale, box).then((canvas) => {
      if (live) holder.current?.replaceChildren(canvas);
    });
    return () => { live = false; };
  }, [pdf, page, scale, box]);
  return (
    <figure className="m-0">
      <figcaption className="mb-1 text-xs text-muted-foreground">{label}</figcaption>
      <div ref={holder} className="inline-block border border-border bg-background" />
    </figure>
  );
}