/**
 * ImageUploadScopeControl
 * -----------------------
 * The Image Library's structure, in one control: every scope the project has,
 * named exactly as it is saved.
 *
 *   All images        — every gallery, each labelled with its own scope
 *   Project-wide      — images used by every design version
 *   Level 1 version   — images used by that version only
 *   Level 4 version   — images used by that version only
 *
 * Selecting a version shows that version's own slots (Cover Image, Image 1 to
 * Image 10) and makes it the destination for new uploads — so images for Level 4
 * version are added without switching the project's active design version.
 *
 * Names come from the saved ProjectVersion.version_name values. A slot number is
 * never turned into a label.
 *
 * Props:
 * - value: the selected key — 'all', 'project', or 'version:<id>'
 * - onChange: (key) => void
 * - versions: the project's saved versions
 * - activeVersionId: the version that is open, marked as such
 */

import React from 'react';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';
import { IMAGE_SCOPE_FILTER, imageScopeOptions } from './imageScopeAuthority';

export default function ImageUploadScopeControl({
  value = IMAGE_SCOPE_FILTER.ALL,
  onChange, disabled, counts = {},
  versions = [],
  activeVersionId = null,
}) {
  const options = React.useMemo(
    () => imageScopeOptions({ versions, activeVersionId }),
    [versions, activeVersionId],
  );

  const tabs=[...options,{key:IMAGE_SCOPE_FILTER.ALL,label:'View all images'}];
  return <div className="bg-white border border-[#DCDBD6] rounded-lg p-5" data-image-library-scope={value} style={{fontFamily:REPORT_FONT_BODY}}>
    <h3 className="text-lg font-bold text-[#213428]">Where should these images appear?</h3>
    <p className="text-sm text-[#625143] mt-1">Use All versions for shared plans. Choose a design for images that belong to that version only.</p>
    <div className="flex flex-wrap gap-3 mt-4">
      {tabs.map(({key,label,isActiveVersion})=>{
        const selected=value===key;
        return <button key={key} type="button" disabled={disabled} data-image-upload-scope-option={key}
          data-checked={selected?'true':'false'} aria-pressed={selected} onClick={()=>onChange(key)}
          className={'rounded-lg border px-4 py-2 text-left '+(isActiveVersion?'ring-[3px] ring-[#213428] ring-offset-2 ':'')+(selected?'bg-[#213428] text-white border-[#213428]':'bg-white text-[#213428] border-[#CDC9BE] hover:border-[#213428]')}>
          <span className="font-bold">{key==='project'?'All versions':label}</span>
          <span className="ml-2 text-sm">{counts[key]??0}</span>
          {isActiveVersion ? <span className="block text-xs mt-1 font-bold tracking-widest">ACTIVE</span>
            : (key==='project'||key==='all') && <span className="block text-xs mt-1">{key==='project'?'Shared images':'Grouped by version'}</span>}
        </button>;
      })}
    </div>
  </div>;
}
