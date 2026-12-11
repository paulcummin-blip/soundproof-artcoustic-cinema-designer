/**
 * ImageGalleryToolbar
 * -------------------
 * "Project images", the Upload images and Artcoustic Image Library actions, and (only when the project has
 * more than one design version, or version-specific images) a single view filter.
 * Presentation only.
 */

import React from 'react';
import { Images, Loader2, Plus } from 'lucide-react';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';

export default function ImageGalleryToolbar({
  count,
  uploading,
  scopeOptions = [],
  scopeValue,
  onScopeChange,
  destinationLabel = null,
  onAdd,
  onOpenLibrary = null,
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-5" style={{ fontFamily: REPORT_FONT_BODY }}>
      <div className="flex items-baseline gap-3">
        <h2 className="text-xl font-semibold text-[#1B1A1A]">Project images</h2>
        {count > 0 && <span className="text-sm text-[#8A8477]">{count}</span>}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {scopeOptions.length > 0 && (
          <select
            value={scopeValue}
            onChange={(event) => onScopeChange(event.target.value)}
            aria-label="Show images"
            className="h-10 rounded-lg border border-[#DCDBD6] bg-white px-3 text-sm text-[#1B1A1A]"
          >
            {scopeOptions.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
          </select>
        )}
        {destinationLabel && (
          <span className="text-xs text-[#8A8477]">Adding to {destinationLabel}</span>
        )}
        {onOpenLibrary && (
          <button
            type="button"
            onClick={onOpenLibrary}
            disabled={uploading}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-[#213428] bg-white text-[#213428] text-sm font-medium hover:bg-[#F5F4F0] disabled:opacity-60 transition-colors"
          >
            <Images className="w-4 h-4" />
            Artcoustic Image Library
          </button>
        )}
        <button
          type="button"
          onClick={onAdd}
          disabled={uploading}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#213428] text-white text-sm font-medium hover:bg-[#2A4434] disabled:opacity-60 transition-colors"
        >
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          {uploading ? 'Adding…' : 'Upload images'}
        </button>
      </div>
    </div>
  );
}