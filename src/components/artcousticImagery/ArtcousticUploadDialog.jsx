import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ArtcousticCategorySelect from './ArtcousticCategorySelect';

const FONT = { fontFamily: 'Didact Gothic, sans-serif' };

/** Choose the category (and optional product model) for the images about to be added. */
export default function ArtcousticUploadDialog({ files, defaultCategory, progress, onConfirm, onClose }) {
  const [category, setCategory] = useState(defaultCategory);
  const [model, setModel] = useState('');
  const busy = Boolean(progress);

  useEffect(() => { setCategory(defaultCategory); setModel(''); }, [files, defaultCategory]);

  const previews = useMemo(() => (files || []).slice(0, 4).map((file) => ({ name: file.name, url: URL.createObjectURL(file) })), [files]);
  useEffect(() => () => previews.forEach((item) => URL.revokeObjectURL(item.url)), [previews]);

  const count = files?.length || 0;
  return (
    <Dialog open={count > 0} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-w-lg rounded-2xl border-[#DCDBD6] bg-white p-7" style={FONT}>
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="text-xl font-semibold text-[#1B1A1A]">
            Add {count} {count === 1 ? 'image' : 'images'}
          </DialogTitle>
          <DialogDescription className="text-sm text-[#8A8477]">
            Choose where {count === 1 ? 'it' : 'they'} belong. You can change this later.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-4 gap-2">
          {previews.map((item) => (
            <img key={item.url} src={item.url} alt={item.name} className="aspect-[4/3] w-full rounded-lg object-cover" />
          ))}
        </div>
        <div className="space-y-4">
          <label className="block text-sm text-[#3E4349]">Category
            <div className="mt-1"><ArtcousticCategorySelect value={category} onChange={setCategory} /></div>
          </label>
          <label className="block text-sm text-[#3E4349]">Product model <span className="text-[#A79E8C]">(optional)</span>
            <input
              value={model}
              maxLength={60}
              placeholder="For example Q6-3"
              onChange={(e) => setModel(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-[#DCDBD6] bg-white px-3 text-sm outline-none focus:border-[#213428]"
            />
          </label>
        </div>
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm({ category, product_model: model })}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#213428] px-5 text-sm font-medium text-white hover:bg-[#2A4434] disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? `Adding ${progress.done + 1} of ${progress.total}…` : 'Add to library'}
          </button>
          <button type="button" disabled={busy} onClick={onClose} className="h-10 px-3 text-sm text-[#625143] hover:text-[#1B1A1A]">Cancel</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}