import { uploadPhoto, displayPhotos, releasePhotos } from '@/components/library/gallery/privateImage';
import { readProjectRecord } from '@/components/state/projectReadCache';
import { imageOwner } from '@/components/library/gallery/imageOwner';
import { imageDestination } from '@/components/library/libraryNavigation';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2, ImageOff, X } from 'lucide-react';
import LibraryReadError from '@/components/library/LibraryReadError';
import { notifyProjectImagesChanged, subscribeIssuedExportStored } from '@/components/library/issuedExportSignal';
import {
  createProjectAssetsRefreshState,
  requestRead,
  onReadEnd,
  consumePendingSilent,
} from '@/components/library/projectAssetsRefreshState';
import { isCoverAsset, slotAssetType, slotNumber } from '@/components/proposal/assetSlotAuthority';
import {
  IMAGE_SCOPE,
  IMAGE_SCOPE_FILTER,
  IMAGE_SCOPE_LABEL,
  groupImagesByScope,
  imageScopeLabel,
  imageScopeOptions,
  resolveScopedSlotAssignments,
  resolveUploadTarget,
  scopeKeyOfAsset,
} from '@/components/library/imageScopeAuthority';
import {
  IMAGE_PRESENTATION,
  IMAGE_PURPOSE,
  comparisonGroupsOf,
} from '@/components/proposal/images/proposalImagePlacementAuthority';
import {
  MAX_GALLERY_IMAGES,
  galleryItems,
  planReorder,
  planScopeMove,
  planUploads,
} from '@/components/library/gallery/galleryOrder';
import ImageDropArea from '@/components/library/gallery/ImageDropArea';
import ImageGalleryToolbar from '@/components/library/gallery/ImageGalleryToolbar';
import ImageGalleryGrid from '@/components/library/gallery/ImageGalleryGrid';
import ImageGalleryEmptyState from '@/components/library/gallery/ImageGalleryEmptyState';
import ImageDetailDialog from '@/components/library/gallery/ImageDetailDialog';
import ImageDeleteConfirm from '@/components/library/gallery/ImageDeleteConfirm';
import ArtcousticLibraryPicker from '@/components/artcousticImagery/ArtcousticLibraryPicker';
import { buildLibraryAssetRecord } from '@/components/library/gallery/artcousticLibraryAssetRecord';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';

/**
 * Project image gallery — the Library's Images tab.
 *
 * Images are shown as a thumbnail gallery with Upload images and Artcoustic Image
 * Library actions (library images become ordinary project images). Several
 * files at once, or dropped anywhere on the gallery). Each image keeps exactly
 * the stored record it always had: its position is its existing slot (Image 1 to
 * Image 10, so ordering is what proposals and reports already read), the cover is
 * the existing `usage: 'cover'` flag, and its scope is the existing scope /
 * version_id pair. New images are project-wide unless a version's gallery is the
 * one being viewed. One image at most is the cover of a scope; choosing another
 * releases the previous one, and nothing is moved, re-uploaded or swapped.
 *
 * Props:
 * - projectId: string (null if no active project)
 * - versions: the project's saved versions — the name authority, and the options
 *   on each stored image's scope choice.
 */
export default function ProposalAssetsPanel({
  projectId,
  activeVersionId = null,
  versions = [],
  scopeFilter: selectedScope, onBusy, onCounts,
  versionNameById = new Map(),
}) {
  const [assets, setAssets] = useState([]);
  const localPhotos = useRef([]);
  const mounted=useRef(false);
  useEffect(() => {
    mounted.current=true;
    return () => { mounted.current=false; releasePhotos(localPhotos.current); localPhotos.current=[]; };
  },[projectId]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [localScope, setScopeFilter] = useState(IMAGE_SCOPE_FILTER.PROJECT);
  const scopeFilter=selectedScope ?? localScope;
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const fileInputRef = useRef(null);

  // The current project identity is held in a ref so the stable load callback
  // always reads the live project. The state machine's activeProjectId is
  // managed solely by requestRead so the visit generation is bumped on every
  // switch — an obsolete response from an earlier visit is never committed.
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;
  const refreshStateRef = useRef(createProjectAssetsRefreshState());

  const load = useCallback(async ({ silent = false } = {}) => {
    const currentProjectId = projectIdRef.current;
    if (!currentProjectId) {
      setAssets([]);
      setLoading(false);
      return;
    }
    const { shouldRun, generation } = requestRead(refreshStateRef.current, { projectId: currentProjectId, silent });
    if (!shouldRun) return;
    if (!silent) setLoading(true);
    let resultData = null;
    let caughtError = null;
    try {
      const rows = await base44.entities.ProposalAsset.filter({ project_id: currentProjectId });
      resultData = await displayPhotos(base44,currentProjectId,Array.isArray(rows)?rows:rows.items);
    } catch (err) {
      caughtError = err;
      console.error('Failed to load project images:', err);
    }
    const { shouldCommit, pendingRefresh } = onReadEnd(refreshStateRef.current, { projectId: currentProjectId, generation });
    if (!mounted.current) { releasePhotos(resultData); return; }
    if (!shouldCommit || currentProjectId!==projectIdRef.current) releasePhotos(resultData);
    if (shouldCommit && currentProjectId===projectIdRef.current) {
      if (resultData) {
        releasePhotos(localPhotos.current);
        localPhotos.current=resultData;
        setAssets(resultData);
        setError(null);
      } else {
        setError(caughtError || new Error('Images could not be loaded.'));
      }
      setLoading(false);
    }
    if (pendingRefresh) {
      load({ silent: consumePendingSilent(refreshStateRef.current) });
    }
  }, []);

  // Switching projects clears the gallery immediately so images from the
  // previous project never appear while the new project's read is outstanding.
  useEffect(() => {
    setAssets([]);
    setError(null);
    setLoading(true);
    load();
  }, [load, projectId]);

  // An image created, replaced or deleted in another view is reflected here
  // immediately. The notification is project-scoped and coalesced with the
  // shared issued-export signal.
  useEffect(() => subscribeIssuedExportStored((storedProjectId) => {
    if (!projectIdRef.current || storedProjectId !== projectIdRef.current) return;
    load({ silent: true });
  }), [load]);

  const grouped = useMemo(() => groupImagesByScope(assets), [assets]);

  // The comparison groups this project's images already name, offered as a
  // shortcut on each image so a second image joins the same group by name. Read
  // from the one comparison authority, never re-derived here.
  const comparisonGroupOptions = useMemo(
    () => comparisonGroupsOf(assets).map((group) => group.name),
    [assets],
  );

  // The galleries on screen: the project-wide gallery, and each version's own.
  // Each scope keeps its own ordered images and its own cover, so an image
  // assigned to a version never displaces the project-wide image in that slot.
  // 'all' lists every gallery the project holds; a named scope shows that
  // gallery alone, even while it is still empty.
  const groups = useMemo(() => {
    const list = [];
    const scopedVersionKey = typeof scopeFilter === 'string' && scopeFilter.startsWith('version:') ? scopeFilter : null;

    if (!scopedVersionKey) {
      list.push({
        key: 'project',
        scope: IMAGE_SCOPE.PROJECT,
        versionId: null,
        label: IMAGE_SCOPE_LABEL[IMAGE_SCOPE.PROJECT],
        assets: grouped.project,
      });
    }

    if (scopedVersionKey) {
      const versionId = scopedVersionKey.slice('version:'.length);
      list.push({
        key: scopedVersionKey,
        scope: IMAGE_SCOPE.VERSION,
        versionId,
        label: imageScopeLabel({ scope: IMAGE_SCOPE.VERSION, version_id: versionId }, versionNameById),
        assets: grouped.versions.find((entry) => entry.versionId === versionId)?.assets || [],
      });
    } else if (scopeFilter !== IMAGE_SCOPE_FILTER.PROJECT) {
      grouped.versions.forEach((entry) => list.push({
        key: `version:${entry.versionId}`,
        scope: IMAGE_SCOPE.VERSION,
        versionId: entry.versionId,
        label: imageScopeLabel({ scope: IMAGE_SCOPE.VERSION, version_id: entry.versionId }, versionNameById),
        assets: entry.assets,
      }));
    }

    return list;
  }, [grouped, scopeFilter, versionNameById]);

  const assignmentsFor = useCallback(
    (group) => resolveScopedSlotAssignments(assets, group.key),
    [assets],
  );

  // Where new images go: the version gallery being viewed, otherwise the
  // project-wide gallery.
  const uploadGroup = imageDestination(groups,scopeFilter,versions);
  useEffect(()=>{onBusy?.(uploading||libraryOpen);},[uploading,libraryOpen,onBusy]);
  useEffect(()=>{
    const counts={all:assets.length,project:grouped.project.length};
    for(const entry of grouped.versions) counts['version:'+entry.versionId]=entry.assets.length;
    onCounts?.(counts);
  },[grouped,onCounts,assets.length]);

  const patchAssets = (id, patch) => setAssets((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));

  const verifiedOwner = async () => {
    try {
      const accountId = await imageOwner(projectId, readProjectRecord);
      if (projectIdRef.current !== projectId) throw new Error('Project switched');
      return accountId;
    } catch {
      setUploading(false);
      setLibraryOpen(false);
      setNotice('We couldn’t verify the project owner. No images were added. Check the project and try again.');
      return;
    }
  };

  /** Add one or several image files, each into the next free position. */
  const handleFiles = async (files) => {
    if (!uploadGroup || uploading) return;
    const images = (files || []).filter((file) => file?.type?.startsWith('image/'));
    if (images.length === 0) {
      setNotice('Only image files can be added.');
      return;
    }
    const { slots, accepted, skipped } = planUploads(assignmentsFor(uploadGroup), images.length);
    if (accepted === 0) {
      setNotice(`A gallery holds ${MAX_GALLERY_IMAGES} images. Delete one to add another.`);
      return;
    }
    setNotice(null);
    setUploading(true);
    const accountId = await verifiedOwner();
    if (!accountId) return;
    const results = await Promise.allSettled(images.slice(0, accepted).map(async (file, index) => {
      const file_url = await uploadPhoto(base44,projectId,file);
      await base44.entities.ProposalAsset.create({
        project_id: projectId,
        account_id: accountId,
        slot: slots[index],
        asset_type: slotAssetType(slots[index]),
        file_url,
        caption: '',
        order_index: slotNumber(slots[index]) ?? 0,
        category: 'Other',
        proposal_importance: 'Preferred',
        // The gallery being viewed decides the scope; the default is project-wide.
        scope: uploadGroup.scope,
        version_id: uploadGroup.versionId,
        // Sound Proof default presentation settings for a newly added image.
        // Both remain editable per image afterwards.
        image_purpose: IMAGE_PURPOSE.WHOLE_ROOM,
        image_presentation: IMAGE_PRESENTATION.FULL_WIDTH,
      });
    }));
    const failed = results.filter((result) => result.status === 'rejected');
    if (failed.length) console.warn('Could not add all project photographs.');
    if (failed.length < results.length) notifyProjectImagesChanged(projectId);
    const messages = [];
    if (failed.length > 0) messages.push(`${failed.length === 1 ? '1 image' : `${failed.length} images`} could not be added. Please try again.`);
    if (skipped > 0) messages.push(`A gallery holds ${MAX_GALLERY_IMAGES} images, so ${skipped === 1 ? '1 image was' : `${skipped} images were`} not added.`);
    setNotice(messages.length ? messages.join(' ') : null);
    setUploading(false);
  };

  /**
   * Add images chosen from the Artcoustic Image Library. Each becomes an ordinary
   * project image in the next free position, reusing the library's stored file.
   */
  const handleAddFromLibrary = async (selected) => {
    if (!uploadGroup || uploading) return;
    const { slots, accepted } = planUploads(assignmentsFor(uploadGroup), selected.length);
    if (accepted === 0) {
      setNotice(`A gallery holds ${MAX_GALLERY_IMAGES} images. Delete one to add another.`);
      setLibraryOpen(false);
      return;
    }
    setNotice(null);
    setUploading(true);
    const accountId = await verifiedOwner();
    if (!accountId) return;
    const results = await Promise.allSettled(selected.slice(0, accepted).map((image, index) => (
      base44.entities.ProposalAsset.create(buildLibraryAssetRecord({
        image,
        slot: slots[index],
        projectId,
        accountId,
        scope: uploadGroup.scope,
        versionId: uploadGroup.versionId,
      }))
    )));
    const failed = results.filter((result) => result.status === 'rejected');
    failed.forEach((result) => console.error('Failed to add library image:', result.reason));
    if (failed.length < results.length) notifyProjectImagesChanged(projectId);
    setNotice(failed.length > 0
      ? `${failed.length === 1 ? '1 image' : `${failed.length} images`} could not be added. Please try again.`
      : null);
    setUploading(false);
    setLibraryOpen(false);
  };

  const handlePicked = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length) handleFiles(files);
  };

  /** Move an image to a new position; the gallery closes up in its new order. */
  const handleReorder = async (group, fromIndex, toIndex) => {
    const changes = planReorder(galleryItems(assignmentsFor(group)), fromIndex, toIndex);
    if (changes.length === 0) return;
    setAssets((prev) => prev.map((a) => {
      const change = changes.find((entry) => entry.id === a.id);
      return change ? { ...a, ...change.patch } : a;
    }));
    try {
      await Promise.all(changes.map(({ id, patch }) => base44.entities.ProposalAsset.update(id, patch)));
      notifyProjectImagesChanged(projectId);
    } catch (err) {
      console.error('Failed to save image order:', err);
      setNotice('The new order could not be saved. Please try again.');
      await load({ silent: true });
    }
  };

  const handleDelete = async (asset) => {
    setPendingDelete(null);
    if (!asset?.id) return;
    try {
      await base44.entities.ProposalAsset.delete(asset.id);
      if (openId === asset.id) setOpenId(null);
      notifyProjectImagesChanged(projectId);
    } catch (err) {
      console.error('Failed to remove image:', err);
      setNotice('This image could not be deleted. Please try again.');
    }
  };

  const handleCaption = async (asset, caption) => {
    if (!asset?.id) return;
    try {
      // Stamping the slot here is what moves a legacy image onto the simple
      // gallery model — the file, the caption and the record all stay.
      const slot = resolveScopedSlotAssignments(assets, scopeKeyOfAsset(asset)).byId[asset.id] || asset.slot;
      await base44.entities.ProposalAsset.update(asset.id, { caption, ...(slot ? { slot } : {}) });
      patchAssets(asset.id, { caption, ...(slot ? { slot } : {}) });
    } catch (err) {
      console.error('Failed to update caption:', err);
    }
  };

  /**
   * Move an image between the project-wide gallery and any saved version's. The
   * file, the caption and the record all stay as they are: the image changes
   * which scope it belongs to, and takes a free position there if its own is
   * already used.
   */
  const handleScopeChange = async (asset, nextScopeKey) => {
    if (!asset?.id) return;
    const target = resolveUploadTarget({ scopeKey: nextScopeKey });
    const patch = {
      scope: target.scope,
      version_id: target.versionId,
      ...planScopeMove(assets, asset, nextScopeKey, scopeKeyOfAsset(asset)),
    };
    try {
      await base44.entities.ProposalAsset.update(asset.id, patch);
      patchAssets(asset.id, patch);
    } catch (err) {
      console.error('Failed to change image scope:', err);
      setNotice('This image could not be moved. Please try again.');
    }
  };

  /** Whether the proposal's image plan may place this image. */
  const handleUsageChange = async (asset, usage) => {
    if (!asset?.id) return;
    try {
      await base44.entities.ProposalAsset.update(asset.id, { usage });
      patchAssets(asset.id, { usage });
    } catch (err) {
      console.error('Failed to change image usage:', err);
      alert('Failed to change this image usage. Please try again.');
    }
  };

  /** The seating-style alternative this image stands for, if any. */
  const handleSeatingChange = async (asset, seating_style) => {
    if (!asset?.id) return;
    const value = seating_style || null;
    try {
      await base44.entities.ProposalAsset.update(asset.id, { seating_style: value });
      patchAssets(asset.id, { seating_style: value });
    } catch (err) {
      console.error('Failed to change the seating option:', err);
      alert('Failed to change this seating option. Please try again.');
    }
  };

  /**
   * How this image is presented in the proposal: the large editorial image, a
   * smaller whole drawing that is never cropped, or a smaller editorial crop.
   * A stored presentation preference only — the file, the caption, the scope,
   * the slot, the seating grouping, the comparison and every engineering value
   * stay exactly as they are.
   */
  const handlePresentationChange = async (asset, value) => {
    if (!asset?.id) return;
    const patch = { image_presentation: value || null };
    try {
      await base44.entities.ProposalAsset.update(asset.id, patch);
      patchAssets(asset.id, patch);
    } catch (err) {
      console.error('Failed to change the image presentation:', err);
      alert('Failed to change this image presentation. Please try again.');
    }
  };

  /**
   * What this image is intended to communicate. The composer reads it to keep
   * the image near the copy it explains, and to know whether it is a drawing that
   * must be shown whole. Editorial context only: nothing about the stored file,
   * the caption, the scope, the seating grouping, the comparison or any
   * engineering value changes.
   */
  const handlePurposeChange = async (asset, value) => {
    if (!asset?.id) return;
    const patch = { image_purpose: value || null };
    try {
      await base44.entities.ProposalAsset.update(asset.id, patch);
      patchAssets(asset.id, patch);
    } catch (err) {
      console.error('Failed to change the image purpose:', err);
      alert('Failed to change this image purpose. Please try again.');
    }
  };

  /**
   * PLACE WITH — the Proposal section an Inline Detail image is composed with. It
   * is the ONLY authority for that image's section: the composer reads this value
   * and infers nothing from the purpose, the product, the file name or the space
   * left on a page. An Inline Detail image with no section stored here is placed
   * nowhere until the designer chooses one.
   */
  const handleSectionTargetChange = async (asset, value) => {
    if (!asset?.id) return;
    const patch = { section_target: value || null };
    try {
      await base44.entities.ProposalAsset.update(asset.id, patch);
      patchAssets(asset.id, patch);
    } catch (err) {
      console.error('Failed to change the image section:', err);
      alert('Failed to change this image’s section. Please try again.');
    }
  };

  /** Which part of the frame this image's crops keep. */
  const handleFocalChange = async (asset, patch) => {
    if (!asset?.id) return;
    try {
      await base44.entities.ProposalAsset.update(asset.id, patch);
      patchAssets(asset.id, patch);
    } catch (err) {
      console.error('Failed to change the focal point:', err);
      alert('Failed to change this focal point. Please try again.');
    }
  };

  /**
   * This image's part in a deliberate comparison: whether it is marked, which
   * group it belongs to, what option it stands for, the group's message and
   * where it reads. Presentation only — the file, the caption, the scope and
   * every engineering value stay exactly as they are.
   */
  const handleComparisonChange = async (asset, patch) => {
    if (!asset?.id) return;
    try {
      await base44.entities.ProposalAsset.update(asset.id, patch);
      patchAssets(asset.id, patch);
    } catch (err) {
      console.error('Failed to change the comparison:', err);
      alert('Failed to change this comparison. Please try again.');
    }
  };

  /**
   * Mark one image as the cover, or clear the cover. Only the existing `usage`
   * field moves: 'cover' marks the cover, 'gallery' releases it. The file, the
   * caption, the scope and the slot all stay exactly as they are, and selecting
   * another cover automatically releases the previous one in the same scope.
   * Deleting the cover image clears the selection safely — no other image is
   * silently made the cover.
   */
  const handleCoverChange = async (asset, makeCover) => {
    if (!asset?.id) return;
    try {
      if (makeCover) {
        const scoped = resolveScopedSlotAssignments(assets, scopeKeyOfAsset(asset)).assets || [];
        const previousCover = scoped.find((a) => a.id !== asset.id && isCoverAsset(a));
        if (previousCover) {
          await base44.entities.ProposalAsset.update(previousCover.id, { usage: 'gallery' });
        }
        await base44.entities.ProposalAsset.update(asset.id, { usage: 'cover' });
      } else {
        await base44.entities.ProposalAsset.update(asset.id, { usage: 'gallery' });
      }
      await load({ silent: true });
    } catch (err) {
      console.error('Failed to change the cover image:', err);
      setNotice('The cover image could not be changed. Please try again.');
    }
  };

  if (!projectId) {
    return (
      <div className="p-8 text-center bg-white border border-[#DCDBD6] rounded-lg">
        <ImageOff className="w-8 h-8 text-[#625143] mx-auto mb-3" />
        <p className="text-[#625143]">
          No active project selected. Open a project from the Projects page first.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 text-[#625143] animate-spin" />
      </div>
    );
  }

  // A failed read shows the error with Retry, not an empty gallery. When
  // previous images from the current project are still loaded, they remain
  // visible below a compact error banner.
  if (error && assets.length === 0) {
    return (
      <LibraryReadError onRetry={() => load()} />
    );
  }

  const visibleGroups = scopeFilter === IMAGE_SCOPE_FILTER.ALL
    ? groups.filter((group) => group.assets.length > 0)
    : groups;
  const totalShown = visibleGroups.reduce((sum, group) => sum + group.assets.length, 0);
  const showScopeFilter = selectedScope==null && (versions.length > 0 || grouped.versions.length > 0);
  const scopeOptions = showScopeFilter
    ? [
      { key: IMAGE_SCOPE_FILTER.ALL, label: 'All images' },
      ...imageScopeOptions({ versions, activeVersionId }).map(({ key, label }) => ({
        key,
        label: key === 'project' ? IMAGE_SCOPE_LABEL[IMAGE_SCOPE.PROJECT] : label,
      })),
    ]
    : [];
  const openAsset = assets.find((asset) => asset.id === openId) || null;
  const openPicker = () => fileInputRef.current?.click();

  return (
    <div>
      <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handlePicked} />

      <ImageDropArea onFiles={handleFiles} disabled={uploading || !uploadGroup}>
{['preview--sound-proof-cinema-designer.base44.app','preview-sandbox--6a1166c68ddc81e5ea2cdf6b.base44.app'].includes(location.hostname) && ['6b2d6c0a8d4097f2be9c6633','6b2d6c0a8d4097f2be9c6634'].includes(projectId) && <div style={{padding:8}}>
<button type="button" disabled={uploading||!uploadGroup} onClick={async()=>{
const isA=projectId.endsWith('33'); const me=await base44.auth.me();
if(me.email!=='sp-isolation-'+(isA?'a':'b')+'-241226-7c93@example.com'){setNotice('QA dealer required');return;}
const c=document.createElement('canvas');c.width=720;c.height=480;const x=c.getContext('2d');
x.fillStyle=isA?'#ff9900':'#0066ff';x.fillRect(0,0,720,480);x.font='36px sans-serif';x.fillStyle='#fff';x.fillText(isA?'QA 06B AMBER':'QA 06B BLUE',150,220);
c.toBlob(blob=>handleFiles([new File([blob],'QA06B.png',{type:'image/png'})]),'image/png')
}}>06B add sample</button> · <button type="button" onClick={async()=>{
const isA=projectId.endsWith('33'),me=await base44.auth.me(),other=isA?'6b2d6c0a8d4097f2be9c6634':'6b2d6c0a8d4097f2be9c6633';
if(me.email!=='sp-isolation-'+(isA?'a':'b')+'-241226-7c93@example.com'){setNotice('QA dealer required');return;}
const read=async (pid,aid)=>{try{let r=await base44.functions.invoke('privateProjectImage',{action:'read',project_id:pid,asset_id:aid});return r.data?.content?'image returned':'empty'}catch(e){return String(e.status||e.response?.status||'unknown')}};
const own=assets.find(a=>a.privateReference&&a.created_date?.startsWith('2026-12-25'));
if(!own){setNotice('No new sample yet');return;}
localStorage.setItem('report-06b-'+projectId,own.id);
const foreign=localStorage.getItem('report-06b-'+other);
const ok=await read(projectId,own.id);
setNotice('QA 06B own '+ok+(foreign?' other '+await read(other,foreign)+' swapped '+await read(projectId,foreign):' awaiting other sample'))
}}>06B check test pair</button></div>}
        {!uploadGroup && selectedScope!=null ? <p className="mb-4 text-sm text-[#625143]">Choose All versions or a specific design above to add images.</p> : <ImageGalleryToolbar
          count={totalShown}
          uploading={uploading}
          scopeOptions={scopeOptions}
          scopeValue={scopeFilter}
          onScopeChange={setScopeFilter}
          destinationLabel={uploadGroup ? (uploadGroup.versionId ? uploadGroup.label+' only' : 'All versions') : null}
          onAdd={openPicker}
          onOpenLibrary={() => setLibraryOpen(true)}
        />}

        {error && assets.length > 0 && (
          <LibraryReadError onRetry={() => load()} variant="banner" />
        )}

        {notice && (
          <div
            className="flex items-center justify-between gap-3 mb-4 px-4 py-2.5 rounded-lg bg-[#F5F4F0] text-sm text-[#3E4349]"
            style={{ fontFamily: REPORT_FONT_BODY }}
            role="status"
          >
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss" className="text-[#8A8477] hover:text-[#1B1A1A]">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {totalShown === 0 ? (
          uploadGroup ? <ImageGalleryEmptyState onAdd={openPicker} /> : <p>No images to display.</p>
        ) : (
          <div className="space-y-8">
            {visibleGroups.filter((group) => group.assets.length > 0).map((group) => {
              const assignments = assignmentsFor(group);
              const items = galleryItems(assignments);
              return (
                <section key={group.key} data-image-group={group.key}>
                  {(selectedScope!=null || visibleGroups.length > 1 || group.scope === IMAGE_SCOPE.VERSION) && (
                    <h3
                      className="text-base font-bold text-[#213428] mb-3"
                      style={{ fontFamily: REPORT_FONT_BODY }}
                    >
                      {group.versionId ? group.label+' only' : 'All versions · Shared images'}
                    </h3>
                  )}
                  <ImageGalleryGrid
                    items={items}
                    onOpen={setOpenId}
                    onToggleCover={handleCoverChange}
                    onReorder={(from, to) => handleReorder(group, from, to)}
                    onDelete={setPendingDelete}
                  />
                  {assignments.surplus.length > 0 && (
                    <p className="mt-3 text-xs text-[#8A8477]" style={{ fontFamily: REPORT_FONT_BODY }}>
                      {assignments.surplus.length} more stored {assignments.surplus.length === 1 ? 'image is' : 'images are'} kept
                      safe but not shown. Delete an image to bring {assignments.surplus.length === 1 ? 'it' : 'them'} in.
                    </p>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </ImageDropArea>

      <ImageDetailDialog
        asset={openAsset}
        versions={versions}
        activeVersionId={activeVersionId}
        comparisonGroupOptions={comparisonGroupOptions}
        onClose={() => setOpenId(null)}
        onCaption={handleCaption}
        onScope={handleScopeChange}
        handlers={{
          onUsageChange: handleUsageChange,
          onSeatingChange: handleSeatingChange,
          onPresentationChange: handlePresentationChange,
          onPurposeChange: handlePurposeChange,
          onSectionTargetChange: handleSectionTargetChange,
          onFocalChange: handleFocalChange,
          onComparisonChange: handleComparisonChange,
          onCoverChange: handleCoverChange,
        }}
      />
      <ImageDeleteConfirm asset={pendingDelete} onCancel={() => setPendingDelete(null)} onConfirm={handleDelete} />
      <ArtcousticLibraryPicker
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        onAdd={handleAddFromLibrary}
        adding={uploading}
        capacity={uploadGroup ? planUploads(assignmentsFor(uploadGroup), MAX_GALLERY_IMAGES).accepted : 0}
        addedIds={new Set((uploadGroup?.assets || []).map((asset) => asset.artcoustic_library_id).filter(Boolean))}
      />
    </div>
  );
}