/**
 * ImageDropArea
 * -------------
 * Wraps the gallery so image files can be dropped anywhere on it. Only dragged
 * files are accepted here; moving a thumbnail within the gallery is handled by
 * the thumbnails themselves. Presentation only: the dropped files are handed to
 * `onFiles`.
 */

import React from 'react';
import { ImagePlus } from 'lucide-react';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';

const hasFiles = (event) => Array.from(event.dataTransfer?.types || []).includes('Files');

export default function ImageDropArea({ onFiles, disabled = false, children }) {
  const [over, setOver] = React.useState(false);
  const depth = React.useRef(0);

  const reset = () => { depth.current = 0; setOver(false); };

  return (
    <div
      className="relative"
      onDragEnter={(event) => {
        if (disabled || !hasFiles(event)) return;
        event.preventDefault();
        depth.current += 1;
        setOver(true);
      }}
      onDragOver={(event) => { if (!disabled && hasFiles(event)) event.preventDefault(); }}
      onDragLeave={(event) => {
        if (!hasFiles(event)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        reset();
        if (!disabled) onFiles(Array.from(event.dataTransfer.files));
      }}
    >
      {children}
      {over && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#213428] bg-white/90">
          <ImagePlus className="w-8 h-8 text-[#213428] mb-2" />
          <span className="text-sm font-medium text-[#213428]" style={{ fontFamily: REPORT_FONT_BODY }}>
            Drop images to add them
          </span>
        </div>
      )}
    </div>
  );
}