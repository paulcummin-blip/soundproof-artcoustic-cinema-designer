import React from 'react';
import { MoreHorizontal } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ARTCOUSTIC_IMAGE_CATEGORY_LABELS } from '@/components/proposal/images/artcousticFallbackAuthority';
import { imageDisplayName } from './artcousticLibraryFilter';

const FONT = { fontFamily: 'Didact Gothic, sans-serif' };

/** One library image: a large thumbnail, its name and category, and a quiet actions menu. */
export default function ArtcousticImageTile({ image, onPreview, onEdit, onReplace, onArchive, onRemove }) {
  const name = imageDisplayName(image);
  const archived = image.archived === true;
  return (
    <div style={FONT}>
      <button
        type="button"
        onClick={() => onPreview(image)}
        aria-label={`Preview ${name}`}
        className="group block aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#E5E1D8] bg-[#F5F4F0] transition-shadow hover:shadow-md"
      >
        <img
          src={image.file_url}
          alt={name}
          loading="lazy"
          className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] ${archived ? 'opacity-40' : ''}`}
        />
      </button>
      <div className="mt-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[#1B1A1A]">{name}</p>
          <p className="truncate text-xs text-[#8A8477]">
            {ARTCOUSTIC_IMAGE_CATEGORY_LABELS[image.category] || image.category}
            {image.product_model ? ` · ${image.product_model}` : ''}
            {archived ? ' · Archived' : ''}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Actions for ${name}`}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#625143] hover:bg-[#EDEAE3]"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" style={FONT}>
            <DropdownMenuItem onSelect={() => onEdit(image)}>Edit details</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onReplace(image)}>Replace image</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onArchive(image)}>{archived ? 'Restore' : 'Archive'}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onRemove(image)} className="text-[#7A2E10] focus:text-[#7A2E10]">
              Remove
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}