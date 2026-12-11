import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ArtcousticLibraryFilters from './ArtcousticLibraryFilters';
import ArtcousticLibraryTile from './ArtcousticLibraryTile';
import ArtcousticImagePreview from './ArtcousticImagePreview';
import { useArtcousticLibrary } from './useArtcousticLibrary';
import { ALL_CATEGORIES, filterLibraryImages, productModelsOf } from './artcousticLibraryFilter';

const FONT = { fontFamily: 'Didact Gothic, sans-serif' };

/**
 * The designer's view of the Artcoustic Image Library: browse, preview and tick
 * several images to add to the project. `capacity` is how many more the gallery
 * can take; `addedIds` are library images the gallery already holds.
 */
export default function ArtcousticLibraryPicker({ open, onClose, onAdd, capacity, addedIds = new Set(), adding = false }) {
  const { images, loading, error } = useArtcousticLibrary();
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [query, setQuery] = useState('');
  const [model, setModel] = useState('');
  const [selected, setSelected] = useState([]);
  const [preview, setPreview] = useState(null);

  useEffect(() => { if (open) setSelected([]); }, [open]);

  const models = useMemo(() => productModelsOf(images), [images]);
  const visible = useMemo(() => filterLibraryImages(images, { category, query, model }), [images, category, query, model]);
  const selectedIds = useMemo(() => new Set(selected.map((image) => image.id)), [selected]);
  const full = selected.length >= capacity;

  const toggle = (image) => setSelected((prev) => (
    prev.some((item) => item.id === image.id) ? prev.filter((item) => item.id !== image.id) : [...prev, image]
  ));

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !adding) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] max-w-6xl flex-col gap-5 rounded-2xl border-[#DCDBD6] bg-white p-7" style={FONT}>
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="text-2xl font-normal text-[#1B1A1A]">Artcoustic Image Library</DialogTitle>
          <DialogDescription className="text-sm text-[#625143]">Choose images to add to this project.</DialogDescription>
        </DialogHeader>

        <ArtcousticLibraryFilters
          category={category} onCategory={setCategory}
          query={query} onQuery={setQuery}
          models={models} model={model} onModel={setModel}
        />

        <div className="min-h-[240px] flex-1 overflow-y-auto pr-1">
          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="h-5 w-5 animate-spin text-[#A79E8C]" /></div>
          ) : error ? (
            <p role="alert" className="py-10 text-center text-sm text-[#7A2E10]">{error}</p>
          ) : visible.length === 0 ? (
            <p className="py-16 text-center text-sm text-[#8A8477]">
              {images.length === 0 ? 'The library has no images yet.' : 'No images match.'}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
              {visible.map((image) => (
                <ArtcousticLibraryTile
                  key={image.id}
                  image={image}
                  selected={selectedIds.has(image.id)}
                  added={addedIds.has(image.id)}
                  disabled={full}
                  onToggle={toggle}
                  onPreview={setPreview}
                />
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E1D8] pt-4">
          <p className="text-sm text-[#625143]">
            {capacity <= 0
              ? 'This gallery is full. Delete an image to add another.'
              : selected.length === 0
                ? 'Select one or more images.'
                : `${selected.length} selected${full ? ' (gallery full)' : ''}`}
          </p>
          <div className="flex items-center gap-3">
            <button type="button" disabled={adding} onClick={onClose} className="h-10 px-3 text-sm text-[#625143] hover:text-[#1B1A1A]">Cancel</button>
            <button
              type="button"
              disabled={adding || selected.length === 0}
              onClick={() => onAdd(selected)}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#213428] px-5 text-sm font-medium text-white hover:bg-[#2A4434] disabled:opacity-50"
            >
              {adding && <Loader2 className="h-4 w-4 animate-spin" />}
              {adding ? 'Adding…' : selected.length > 1 ? `Add ${selected.length} images` : 'Add to project'}
            </button>
          </div>
        </div>

        <ArtcousticImagePreview
          image={preview}
          onClose={() => setPreview(null)}
          footer={preview && !addedIds.has(preview.id) ? (
            <button
              type="button"
              disabled={full && !selectedIds.has(preview.id)}
              onClick={() => { toggle(preview); setPreview(null); }}
              className="h-10 self-start rounded-lg bg-[#213428] px-5 text-sm font-medium text-white hover:bg-[#2A4434] disabled:opacity-50"
            >
              {selectedIds.has(preview.id) ? 'Deselect' : 'Select'}
            </button>
          ) : null}
        />
      </DialogContent>
    </Dialog>
  );
}