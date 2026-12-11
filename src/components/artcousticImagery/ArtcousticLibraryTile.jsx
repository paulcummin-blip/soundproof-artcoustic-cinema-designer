import React from 'react';
import { Check, Expand } from 'lucide-react';
import { ARTCOUSTIC_IMAGE_CATEGORY_LABELS } from '@/components/proposal/images/artcousticFallbackAuthority';
import { imageDisplayName } from './artcousticLibraryFilter';

const FONT = { fontFamily: 'Didact Gothic, sans-serif' };

/** A selectable library image for the designer: click to choose, expand to preview. */
export default function ArtcousticLibraryTile({ image, selected, added, disabled, onToggle, onPreview }) {
  const name = imageDisplayName(image);
  const blocked = added || (disabled && !selected);
  return (
    <div style={FONT}>
      <div
        role="button"
        tabIndex={blocked ? -1 : 0}
        aria-pressed={selected}
        aria-disabled={blocked}
        aria-label={`${selected ? 'Deselect' : 'Select'} ${name}`}
        onClick={() => { if (!blocked) onToggle(image); }}
        onKeyDown={(event) => { if (!blocked && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onToggle(image); } }}
        className={`group relative aspect-[4/3] w-full overflow-hidden rounded-2xl border-2 bg-[#F5F4F0] outline-none transition-all focus-visible:ring-2 focus-visible:ring-[#213428] ${
          selected ? 'border-[#213428]' : 'border-transparent'
        } ${blocked ? 'cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <img src={image.file_url} alt={name} loading="lazy" className={`h-full w-full object-cover ${added ? 'opacity-40' : ''}`} />
        <span
          className={`absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border ${
            selected ? 'border-[#213428] bg-[#213428] text-white' : 'border-white bg-white/70 text-transparent group-hover:text-[#213428]'
          }`}
        >
          <Check className="h-3.5 w-3.5" />
        </span>
        <button
          type="button"
          aria-label={`Preview ${name}`}
          onClick={(event) => { event.stopPropagation(); onPreview(image); }}
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-[#213428] opacity-0 shadow-sm transition-opacity hover:bg-white focus:opacity-100 group-hover:opacity-100"
        >
          <Expand className="h-3.5 w-3.5" />
        </button>
        {added && (
          <span className="absolute bottom-2 left-2 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-medium text-[#3E4349]">Added</span>
        )}
      </div>
      <p className="mt-2 truncate text-sm font-semibold text-[#1B1A1A]">{name}</p>
      <p className="truncate text-xs text-[#8A8477]">
        {ARTCOUSTIC_IMAGE_CATEGORY_LABELS[image.category] || image.category}
        {image.product_model ? ` · ${image.product_model}` : ''}
      </p>
    </div>
  );
}