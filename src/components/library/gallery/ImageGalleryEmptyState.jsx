/**
 * ImageGalleryEmptyState
 * ----------------------
 * The calm empty gallery: one message, and the whole area opens the file picker.
 */

import React from 'react';
import { Images } from 'lucide-react';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';

export default function ImageGalleryEmptyState({ onAdd }) {
  return (
    <button
      type="button"
      onClick={onAdd}
      className="w-full flex flex-col items-center justify-center py-20 rounded-xl border border-[#E5E1D8] bg-[#F8F7F4] hover:bg-[#F5F4F0] transition-colors"
      style={{ fontFamily: REPORT_FONT_BODY }}
    >
      <Images className="w-9 h-9 text-[#8A8477] mb-4" strokeWidth={1.5} />
      <span className="text-[15px] font-semibold text-[#1B1A1A]">No images added yet</span>
      <span className="text-sm text-[#8A8477] mt-1">Drag and drop images here to get started.</span>
    </button>
  );
}