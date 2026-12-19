import React from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** "Version 2 · Level 4 plan (active)". */
export function versionLabel(version, activeVersionId) {
  const name = typeof version.version_name === 'string' && version.version_name.trim() ? ` \u00b7 ${version.version_name.trim()}` : '';
  const number = version.version_number != null ? `Version ${version.version_number}` : 'Design version';
  return `${number}${name}${version.id === activeVersionId ? ' (active)' : ''}`;
}

/** Every design version of the project. Changing it only changes which version is shown. */
export default function DesignContextVersionPicker({ versions, value, activeVersionId, disabled, onChange }) {
  return (
    <div className="space-y-1">
      <label className="text-xs font-medium text-[#3E4349]">Design version</label>
      <Select value={value || ''} onValueChange={onChange} disabled={disabled || versions.length < 2}>
        <SelectTrigger aria-label="Design version" className="bg-white border-[#DCDBD6] text-[#1B1A1A]">
          <SelectValue placeholder="Select a design version" />
        </SelectTrigger>
        <SelectContent className="bg-white border-[#DCDBD6]">
          {versions.map((version) => (
            <SelectItem key={version.id} value={version.id} className="text-[#1B1A1A]">
              {versionLabel(version, activeVersionId)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}