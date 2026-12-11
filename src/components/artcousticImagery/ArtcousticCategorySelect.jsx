import React from 'react';
import {
  ARTCOUSTIC_IMAGE_CATEGORIES,
  ARTCOUSTIC_IMAGE_CATEGORY_LABELS,
} from '@/components/proposal/images/artcousticFallbackAuthority';

/** The five library categories as a plain select. */
export default function ArtcousticCategorySelect({ value, onChange, id }) {
  return (
    <select
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-10 w-full rounded-lg border border-[#DCDBD6] bg-white px-3 text-sm text-[#1B1A1A]"
    >
      {ARTCOUSTIC_IMAGE_CATEGORIES.map((key) => (
        <option key={key} value={key}>{ARTCOUSTIC_IMAGE_CATEGORY_LABELS[key]}</option>
      ))}
    </select>
  );
}