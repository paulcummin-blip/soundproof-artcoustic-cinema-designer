/**
 * ImageGalleryGrid
 * ----------------
 * One gallery's thumbnails, in order. Dragging a thumbnail onto another moves it
 * there; the arrows on each thumbnail do the same one step at a time. Files
 * dragged in from outside are not handled here: the gallery's drop area takes
 * them. Presentation only: the move is handed back as (fromIndex, toIndex).
 */

import React from 'react';
import ImageTile from './ImageTile';
import { isCoverAsset } from '@/components/proposal/assetSlotAuthority';
import { resolveImageVersionId } from '@/components/library/imageScopeAuthority';

export default function ImageGalleryGrid({
  items,
  versionNameById = new Map(),
  showVersionLabel = false,
  onOpen,
  onToggleCover,
  onReorder,
  onDelete,
}) {
  const [dragIndex, setDragIndex] = React.useState(null);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-4">
      {items.map(({ asset }, index) => {
        const versionId = resolveImageVersionId(asset);
        return (
          <ImageTile
            key={asset.id}
            asset={asset}
            index={index}
            count={items.length}
            isCover={isCoverAsset(asset)}
            versionLabel={showVersionLabel && versionId ? (versionNameById.get(versionId) || 'Version-specific') : null}
            dragging={dragIndex === index}
            onOpen={() => onOpen(asset.id)}
            onToggleCover={(makeCover) => onToggleCover(asset, makeCover)}
            onMove={(step) => onReorder(index, index + step)}
            onDelete={() => onDelete(asset)}
            dragProps={{
              onDragStart: (event) => {
                setDragIndex(index);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('application/x-library-image', asset.id);
              },
              onDragOver: (event) => {
                if (dragIndex !== null) event.preventDefault();
              },
              onDrop: (event) => {
                if (dragIndex === null) return;
                event.preventDefault();
                event.stopPropagation();
                const from = dragIndex;
                setDragIndex(null);
                onReorder(from, index);
              },
              onDragEnd: () => setDragIndex(null),
            }}
          />
        );
      })}
    </div>
  );
}