import React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ARTCOUSTIC_IMAGE_CATEGORY_LABELS } from '@/components/proposal/images/artcousticFallbackAuthority';
import { imageDisplayName } from './artcousticLibraryFilter';

const FONT = { fontFamily: 'Didact Gothic, sans-serif' };

/** A large preview of one library image. `footer` holds the caller's own action, if any. */
export default function ArtcousticImagePreview({ image, onClose, footer = null }) {
  const name = image ? imageDisplayName(image) : 'Image preview';
  return (
    <Dialog open={Boolean(image)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-5xl rounded-2xl border-[#DCDBD6] bg-white p-5" style={FONT}>
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="text-lg font-semibold text-[#1B1A1A]">{name}</DialogTitle>
          <DialogDescription className="text-sm text-[#8A8477]">
            {image ? ARTCOUSTIC_IMAGE_CATEGORY_LABELS[image.category] || '' : ''}
            {image?.product_model ? ` · ${image.product_model}` : ''}
          </DialogDescription>
        </DialogHeader>
        {image && <img src={image.file_url} alt={name} className="max-h-[70vh] w-full rounded-lg object-contain" />}
        {footer}
      </DialogContent>
    </Dialog>
  );
}