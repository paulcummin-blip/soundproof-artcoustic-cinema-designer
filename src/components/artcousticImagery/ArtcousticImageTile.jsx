import React from 'react';
import { Trash2 } from 'lucide-react';

/** One approved image: click to preview, remove with the corner action. */
export default function ArtcousticImageTile({ image, onPreview, onRemove }) {
  return (
    <div className="group relative aspect-[4/3] overflow-hidden border border-[#DCDBD6] bg-white">
      <button
        type="button"
        onClick={() => onPreview(image)}
        className="block h-full w-full"
        aria-label={`Preview ${image.file_name || 'image'}`}
      >
        <img src={image.file_url} alt={image.file_name || 'Artcoustic image'} className="h-full w-full object-cover" loading="lazy" />
      </button>
      <button
        type="button"
        onClick={() => onRemove(image)}
        className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center bg-white/90 text-[#625143] opacity-0 transition-opacity hover:text-[#7A2E10] focus:opacity-100 group-hover:opacity-100"
        aria-label={`Remove ${image.file_name || 'image'}`}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}