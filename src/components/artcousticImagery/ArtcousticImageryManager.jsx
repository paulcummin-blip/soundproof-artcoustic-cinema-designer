import React, { useMemo, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { ImagePlus, Loader2, Plus } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import ImageDropArea from '@/components/library/gallery/ImageDropArea';
import ArtcousticImageTile from './ArtcousticImageTile';
import ArtcousticImagePreview from './ArtcousticImagePreview';
import ArtcousticImageEditDialog from './ArtcousticImageEditDialog';
import ArtcousticUploadDialog from './ArtcousticUploadDialog';
import ArtcousticLibraryFilters from './ArtcousticLibraryFilters';
import { useArtcousticLibrary } from './useArtcousticLibrary';
import { ALL_CATEGORIES, filterLibraryImages, productModelsOf } from './artcousticLibraryFilter';

const FONT = { fontFamily: 'Didact Gothic, sans-serif' };
const ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX_BYTES = 20 * 1024 * 1024;
const GRID = 'grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5';

const invoke = async (payload) => {
  const response = await base44.functions.invoke('manageArtcousticImagery', payload);
  if (response?.data?.error) throw new Error(response.data.error);
  return response?.data;
};

/**
 * The Artcoustic Image Library, as the administrator manages it. Writes go
 * through manageArtcousticImagery, which accepts only the verified master
 * administrator; designers can only browse and choose.
 */
export default function ArtcousticImageryManager() {
  const { images, loading, error: loadError, reload } = useArtcousticLibrary({ includeArchived: true });
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [query, setQuery] = useState('');
  const [model, setModel] = useState('');
  const [pendingFiles, setPendingFiles] = useState([]);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(null);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(null);
  const addInputRef = useRef(null);
  const replaceInputRef = useRef(null);
  const replaceTargetRef = useRef(null);

  const models = useMemo(() => productModelsOf(images), [images]);
  const visible = useMemo(() => filterLibraryImages(images, { category, query, model }), [images, category, query, model]);

  const stageFiles = (files) => {
    const list = (files || []).filter((file) => file?.type?.startsWith('image/'));
    if (!list.length) { setError('Add JPEG, PNG or WebP images.'); return; }
    if (list.some((file) => !ACCEPT.split(',').includes(file.type) || file.size > MAX_BYTES)) {
      setError('Use JPEG, PNG or WebP images up to 20 MB.');
      return;
    }
    setError(null);
    setPendingFiles(list);
  };

  const confirmAdd = async ({ category: chosen, product_model }) => {
    setProgress({ done: 0, total: pendingFiles.length });
    try {
      for (let index = 0; index < pendingFiles.length; index += 1) {
        const file = pendingFiles[index];
        const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
        await invoke({ action: 'create', file_url, file_name: file.name, category: chosen, product_model });
        setProgress({ done: index + 1, total: pendingFiles.length });
      }
      setPendingFiles([]);
    } catch (e) {
      setError(e?.message || 'The images could not be added. Please try again.');
      setPendingFiles([]);
    } finally {
      setProgress(null);
      await reload();
    }
  };

  const run = async (payload, failure) => {
    try {
      await invoke(payload);
      setError(null);
    } catch (e) {
      setError(e?.message || failure);
    }
    await reload();
  };

  const saveEdit = async (values) => {
    setSaving(true);
    await run({ action: 'update', id: editing.id, ...values }, 'The image could not be updated. Please try again.');
    setSaving(false);
    setEditing(null);
  };

  const handleReplace = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    const target = replaceTargetRef.current;
    if (!file || !target) return;
    if (!ACCEPT.split(',').includes(file.type) || file.size > MAX_BYTES) { setError('Use a JPEG, PNG or WebP image up to 20 MB.'); return; }
    try {
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
      await run({ action: 'replace', id: target.id, file_url, file_name: file.name }, 'The image could not be replaced.');
    } catch (e) {
      setError(e?.message || 'The image could not be replaced. Please try again.');
    }
  };

  const confirmRemove = async () => {
    const target = removing;
    setRemoving(null);
    if (target) await run({ action: 'delete', id: target.id }, 'The image could not be removed. Please try again.');
  };

  return (
    <ImageDropArea onFiles={stageFiles} disabled={Boolean(progress)}>
      <div className="w-full" style={FONT}>
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-normal text-[#1B1A1A]">Artcoustic Image Library</h1>
            <p className="mt-2 text-sm text-[#625143]">Manage imagery available to Sound Proof designers.</p>
          </div>
          <button
            type="button"
            onClick={() => addInputRef.current?.click()}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#213428] px-5 text-sm font-medium text-white transition-colors hover:bg-[#2A4434]"
          >
            <Plus className="h-4 w-4" /> Add images
          </button>
        </div>

        <input ref={addInputRef} type="file" accept={ACCEPT} multiple className="hidden"
          onChange={(e) => { const files = Array.from(e.target.files || []); e.target.value = ''; stageFiles(files); }} />
        <input ref={replaceInputRef} type="file" accept={ACCEPT} className="hidden" onChange={handleReplace} />

        <ArtcousticLibraryFilters
          category={category} onCategory={setCategory}
          query={query} onQuery={setQuery}
          models={models} model={model} onModel={setModel}
        />

        {(error || loadError) && <p role="alert" className="mt-5 text-sm text-[#7A2E10]">{error || loadError}</p>}

        {loading ? (
          <div className="flex justify-center py-24"><Loader2 className="h-5 w-5 animate-spin text-[#A79E8C]" /></div>
        ) : (
          <>
            {visible.length === 0 ? (
              <p className="py-16 text-center text-sm text-[#8A8477]">
                {images.length === 0 ? 'No images yet. Add images to build the library.' : 'No images match.'}
              </p>
            ) : (
              <div className={`${GRID} mt-8`}>
                {visible.map((image) => (
                  <ArtcousticImageTile
                    key={image.id}
                    image={image}
                    onPreview={setPreview}
                    onEdit={setEditing}
                    onReplace={(target) => { replaceTargetRef.current = target; replaceInputRef.current?.click(); }}
                    onArchive={(target) => run({ action: 'update', id: target.id, archived: target.archived !== true }, 'The image could not be updated.')}
                    onRemove={setRemoving}
                  />
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => addInputRef.current?.click()}
              className="mt-10 flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#DCDBD6] bg-white/60 py-10 text-[#625143] transition-colors hover:border-[#213428] hover:bg-white"
            >
              <ImagePlus className="mb-2 h-7 w-7 text-[#8A8477]" strokeWidth={1.5} />
              <span className="text-[15px] font-semibold text-[#1B1A1A]">Drag and drop images</span>
              <span className="mt-1 text-sm text-[#8A8477]">Upload multiple images at once</span>
            </button>
          </>
        )}

        <ArtcousticUploadDialog
          files={pendingFiles}
          defaultCategory={category === ALL_CATEGORIES ? 'cinema' : category}
          progress={progress}
          onConfirm={confirmAdd}
          onClose={() => setPendingFiles([])}
        />
        <ArtcousticImagePreview image={preview} onClose={() => setPreview(null)} />
        <ArtcousticImageEditDialog image={editing} saving={saving} onSave={saveEdit} onClose={() => setEditing(null)} />

        <Dialog open={Boolean(removing)} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
          <DialogContent className="max-w-md rounded-2xl border-[#DCDBD6] bg-white p-8" style={FONT}>
            <DialogHeader className="space-y-3 text-left">
              <DialogTitle className="text-2xl font-normal text-[#1B1A1A]">Remove this image?</DialogTitle>
              <DialogDescription className="text-sm leading-relaxed text-[#625143]">
                It leaves the library. Projects and issued proposals that already use it are not affected.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-4 gap-3 sm:justify-start">
              <button type="button" onClick={confirmRemove} className="h-10 rounded-lg bg-[#213428] px-5 text-sm font-medium text-white hover:bg-[#2A4434]">
                Remove image
              </button>
              <button type="button" onClick={() => setRemoving(null)} className="h-10 px-3 text-sm text-[#625143] hover:text-[#1B1A1A]">
                Cancel
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </ImageDropArea>
  );
}