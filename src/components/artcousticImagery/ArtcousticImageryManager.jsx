import React, { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2, Plus } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  ARTCOUSTIC_IMAGE_CATEGORIES,
  ARTCOUSTIC_IMAGE_CATEGORY_LABELS,
} from '@/components/proposal/images/artcousticFallbackAuthority';
import ArtcousticImageTile from './ArtcousticImageTile';

const FONT = { fontFamily: 'Didact Gothic, sans-serif' };
const ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Approved Artcoustic imagery: the default images a Client Proposal draws on when
 * a project's own Library has none to give. Kept apart from dealer branding.
 * Writes go through manageArtcousticImagery, which accepts only the verified
 * master administrator.
 */
export default function ArtcousticImageryManager() {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyCategory, setBusyCategory] = useState(null);
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(null);
  const [removing, setRemoving] = useState(null);
  const inputRef = useRef(null);
  const uploadCategoryRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const result = await base44.entities.ArtcousticImage.list('created_date', 300);
      setImages(Array.isArray(result) ? result : (result?.items || []));
      setError(null);
    } catch (e) {
      setError('The approved images could not be loaded. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const invoke = async (payload) => {
    const response = await base44.functions.invoke('manageArtcousticImagery', payload);
    if (response?.data?.error) throw new Error(response.data.error);
    return response?.data;
  };

  const chooseFiles = (category) => {
    uploadCategoryRef.current = category;
    inputRef.current?.click();
  };

  const handleFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    const category = uploadCategoryRef.current;
    if (!files.length || !category) return;
    const invalid = files.find((file) => !ACCEPT.split(',').includes(file.type) || file.size > MAX_BYTES);
    if (invalid) {
      setError('Use JPEG, PNG or WebP images up to 20 MB.');
      return;
    }
    setBusyCategory(category);
    setError(null);
    try {
      for (const file of files) {
        const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
        await invoke({ action: 'create', file_url, file_name: file.name, category });
      }
    } catch (e) {
      setError(e?.message || 'The image could not be added. Please try again.');
    } finally {
      setBusyCategory(null);
      await refresh();
    }
  };

  const confirmRemove = async () => {
    const target = removing;
    setRemoving(null);
    if (!target) return;
    try {
      await invoke({ action: 'delete', id: target.id });
    } catch (e) {
      setError(e?.message || 'The image could not be removed. Please try again.');
    }
    await refresh();
  };

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-normal text-[#1B1A1A]" style={FONT}>Artcoustic Imagery</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#625143]" style={FONT}>
        Approved images a Client Proposal uses to fill remaining image placements when a project&apos;s own
        Library has none to give. Project images always come first, and these are captioned as Artcoustic imagery.
      </p>

      <input ref={inputRef} type="file" accept={ACCEPT} multiple className="hidden" onChange={handleFiles} />

      {error && <p role="alert" className="mt-6 text-sm text-[#7A2E10]">{error}</p>}

      {loading ? (
        <div className="flex justify-center py-24"><Loader2 className="h-5 w-5 animate-spin text-[#A79E8C]" /></div>
      ) : (
        ARTCOUSTIC_IMAGE_CATEGORIES.map((category) => {
          const list = images.filter((image) => image.category === category);
          const busy = busyCategory === category;
          return (
            <section key={category} className="mt-10 border-t border-[#E5E1D8] pt-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-[11px] uppercase tracking-[0.2em] text-[#8A8477]" style={FONT}>
                  {ARTCOUSTIC_IMAGE_CATEGORY_LABELS[category]} · {list.length}
                </h2>
                <button
                  type="button"
                  onClick={() => chooseFiles(category)}
                  disabled={busyCategory !== null}
                  className="flex items-center gap-2 px-4 py-2 text-xs uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#3E4349] disabled:opacity-40"
                  style={{ backgroundColor: '#213428', ...FONT }}
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  {busy ? 'Adding…' : 'Add images'}
                </button>
              </div>
              {list.length === 0 ? (
                <p className="text-sm text-[#A79E8C]" style={FONT}>No images yet.</p>
              ) : (
                <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  {list.map((image) => (
                    <ArtcousticImageTile key={image.id} image={image} onPreview={setPreview} onRemove={setRemoving} />
                  ))}
                </div>
              )}
            </section>
          );
        })
      )}

      <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent className="max-w-4xl rounded-none border-[#DCDBD6] bg-white p-4">
          <DialogHeader className="sr-only">
            <DialogTitle>{preview?.file_name || 'Image preview'}</DialogTitle>
            <DialogDescription>Preview of the approved Artcoustic image.</DialogDescription>
          </DialogHeader>
          {preview && <img src={preview.file_url} alt={preview.file_name || 'Artcoustic image'} className="max-h-[75vh] w-full object-contain" />}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(removing)} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
        <DialogContent className="max-w-md rounded-none border-[#DCDBD6] bg-white p-8">
          <DialogHeader className="space-y-3 text-left">
            <DialogTitle className="text-2xl font-normal text-[#1B1A1A]" style={FONT}>Remove this image?</DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-[#625143]" style={FONT}>
              It will no longer be used in new or reopened Client Proposals. Dealer project images are not affected.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-6 gap-4 sm:justify-start">
            <button
              type="button"
              onClick={confirmRemove}
              className="px-6 py-2.5 text-xs uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#3E4349]"
              style={{ backgroundColor: '#213428', ...FONT }}
            >
              Remove image
            </button>
            <button
              type="button"
              onClick={() => setRemoving(null)}
              className="px-2 py-2.5 text-xs uppercase tracking-[0.14em] text-[#625143] hover:text-[#1B1A1A]"
              style={FONT}
            >
              Cancel
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}