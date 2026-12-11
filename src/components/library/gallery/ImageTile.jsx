/**
 * ImageTile
 * ---------
 * One thumbnail in the Library gallery. Clicking it opens the image's details.
 * The actions the designer reaches for most sit on the thumbnail itself: make it
 * the cover, move it earlier or later, delete it. Presentation only: every action
 * is handed back to the gallery panel, which owns the writes.
 */

import React from 'react';
import { ChevronLeft, ChevronRight, EyeOff, Star, Trash2 } from 'lucide-react';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';

const ACTION =
  'inline-flex items-center justify-center w-7 h-7 rounded-full bg-white/95 text-[#213428] shadow-sm '
  + 'hover:bg-white disabled:opacity-30 disabled:pointer-events-none transition-colors';

function Pill({ children, dark = false }) {
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-[10px] font-medium tracking-wide ${
        dark ? 'bg-[#213428] text-white' : 'bg-white/95 text-[#3E4349]'
      }`}
      style={{ fontFamily: REPORT_FONT_BODY }}
    >
      {children}
    </span>
  );
}

export default function ImageTile({
  asset,
  index,
  count,
  isCover,
  versionLabel = null,
  dragging = false,
  onOpen,
  onToggleCover,
  onMove,
  onDelete,
  dragProps = {},
}) {
  const hidden = asset.usage === 'do_not_use';
  const stop = (handler) => (event) => { event.stopPropagation(); handler(); };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => { if (event.key === 'Enter') onOpen(); }}
      draggable
      {...dragProps}
      className={`group relative aspect-[4/3] overflow-hidden rounded-xl border bg-[#F5F4F0] cursor-pointer outline-none
        transition-all focus-visible:ring-2 focus-visible:ring-[#213428] ${
        isCover ? 'border-[#213428]' : 'border-[#E5E1D8] hover:border-[#213428]'
      } ${dragging ? 'opacity-40' : ''}`}
      data-image-tile={asset.id}
    >
      <img
        src={asset.file_url}
        alt={asset.caption || `Image ${index + 1}`}
        draggable={false}
        className={`w-full h-full object-cover ${hidden ? 'opacity-50' : ''}`}
      />

      <div className="absolute inset-x-0 top-0 flex items-start justify-between p-2 opacity-100 sm:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
        <button
          type="button"
          className={ACTION}
          onClick={stop(() => onToggleCover(!isCover))}
          aria-label={isCover ? 'Remove as cover' : 'Use as cover'}
          title={isCover ? 'Remove as cover' : 'Use as cover'}
        >
          <Star className={`w-3.5 h-3.5 ${isCover ? 'fill-[#213428]' : ''}`} />
        </button>
        <button type="button" className={ACTION} onClick={stop(onDelete)} aria-label="Delete image" title="Delete image">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2">
        <div className="flex flex-wrap gap-1 min-w-0">
          {isCover && <Pill dark>Cover</Pill>}
          {versionLabel && <Pill>{versionLabel}</Pill>}
          {asset.artcoustic_library_id && <Pill>Artcoustic</Pill>}
          {hidden && (
            <Pill><span className="inline-flex items-center gap-1"><EyeOff className="w-3 h-3" />Not in proposal</span></Pill>
          )}
        </div>
        <div className="flex gap-1 shrink-0 opacity-100 sm:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
          <button type="button" className={ACTION} disabled={index === 0} onClick={stop(() => onMove(-1))} aria-label="Move earlier" title="Move earlier">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button type="button" className={ACTION} disabled={index === count - 1} onClick={stop(() => onMove(1))} aria-label="Move later" title="Move later">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}