import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ArtcousticCategorySelect from './ArtcousticCategorySelect';
import { imageDisplayName } from './artcousticLibraryFilter';

const FONT = { fontFamily: 'Didact Gothic, sans-serif' };
const INPUT = 'h-10 w-full rounded-lg border border-[#DCDBD6] bg-white px-3 text-sm text-[#1B1A1A] outline-none focus:border-[#213428]';

/** Edit an image's name, category and optional product model. */
export default function ArtcousticImageEditDialog({ image, saving, onSave, onClose }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('cinema');
  const [model, setModel] = useState('');

  useEffect(() => {
    if (!image) return;
    setName(imageDisplayName(image));
    setCategory(image.category || 'cinema');
    setModel(image.product_model || '');
  }, [image]);

  return (
    <Dialog open={Boolean(image)} onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-w-lg rounded-2xl border-[#DCDBD6] bg-white p-7" style={FONT}>
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="text-xl font-semibold text-[#1B1A1A]">Edit image</DialogTitle>
          <DialogDescription className="text-sm text-[#8A8477]">Changes apply to the library only. Projects already using the image keep it.</DialogDescription>
        </DialogHeader>
        {image && <img src={image.file_url} alt="" className="aspect-[16/9] w-full rounded-xl object-cover" />}
        <div className="space-y-4">
          <label className="block text-sm text-[#3E4349]">Name
            <input className={`${INPUT} mt-1`} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block text-sm text-[#3E4349]">Category
            <div className="mt-1"><ArtcousticCategorySelect value={category} onChange={setCategory} /></div>
          </label>
          <label className="block text-sm text-[#3E4349]">Product model <span className="text-[#A79E8C]">(optional)</span>
            <input className={`${INPUT} mt-1`} value={model} maxLength={60} placeholder="For example Q6-3" onChange={(e) => setModel(e.target.value)} />
          </label>
        </div>
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={() => onSave({ name, category, product_model: model })}
            className="h-10 rounded-lg bg-[#213428] px-5 text-sm font-medium text-white hover:bg-[#2A4434] disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" disabled={saving} onClick={onClose} className="h-10 px-3 text-sm text-[#625143] hover:text-[#1B1A1A]">Cancel</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}