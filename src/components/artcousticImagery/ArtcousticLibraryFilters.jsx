import React from 'react';
import { Search } from 'lucide-react';
import {
  ARTCOUSTIC_IMAGE_CATEGORIES,
  ARTCOUSTIC_IMAGE_CATEGORY_LABELS,
} from '@/components/proposal/images/artcousticFallbackAuthority';
import { ALL_CATEGORIES } from './artcousticLibraryFilter';

const FONT = { fontFamily: 'Didact Gothic, sans-serif' };

/**
 * Category tabs, search and (when product models exist) a model filter. Shared
 * by the administrator's library and the designer's picker so both read alike.
 */
export default function ArtcousticLibraryFilters({
  category,
  onCategory,
  query,
  onQuery,
  models = [],
  model = '',
  onModel,
}) {
  const tabs = [[ALL_CATEGORIES, 'All images'], ...ARTCOUSTIC_IMAGE_CATEGORIES.map((key) => [key, ARTCOUSTIC_IMAGE_CATEGORY_LABELS[key]])];
  return (
    <div className="space-y-4" style={FONT}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2" role="tablist">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={category === key}
            onClick={() => onCategory(key)}
            className={`text-[15px] transition-colors ${category === key ? 'font-semibold text-[#1B1A1A]' : 'text-[#6B665C] hover:text-[#1B1A1A]'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative block w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A79E8C]" />
          <input
            type="search"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder="Search by name or model"
            aria-label="Search images"
            className="h-10 w-full rounded-lg border border-[#DCDBD6] bg-white pl-9 pr-3 text-sm text-[#1B1A1A] outline-none focus:border-[#213428]"
          />
        </label>
        {models.length > 0 && (
          <select
            value={model}
            onChange={(event) => onModel(event.target.value)}
            aria-label="Product model"
            className="h-10 rounded-lg border border-[#DCDBD6] bg-white px-3 text-sm text-[#1B1A1A]"
          >
            <option value="">All models</option>
            {models.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}