import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import AutoGrowTextarea from '@/components/projects/AutoGrowTextarea';
import { NOTE_MAX } from './designContextEditModel';

/**
 * The optional Design Note of the selected version. Empty by default: "Add Design Note"
 * simply reveals the field. Clearing the text and saving removes the note.
 */
export default function DesignNoteField({ value, disabled, onChange }) {
  const [revealed, setRevealed] = useState(false);
  const hasNote = value.trim().length > 0;
  if (!hasNote && !revealed) {
    return (
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setRevealed(true)}>
        Add Design Note
      </Button>
    );
  }
  return (
    <div className="space-y-2">
      <label htmlFor="design-note" className="text-sm font-medium text-[#1B1A1A]">
        Design Note <span className="text-xs font-normal text-[#545953]">· optional</span>
      </label>
      <p className="text-xs text-[#545953]">
        Anything worth knowing about this version, such as how the room is used or why a choice was made. It guides the wording of documents and never changes an engineering result.
      </p>
      <AutoGrowTextarea
        id="design-note"
        rows={3}
        value={value}
        maxLength={NOTE_MAX}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="bg-white border-[#DCDBD6] text-[#1B1A1A] leading-relaxed"
      />
      {hasNote && (
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onChange('')} className="text-[#8b4025]">
          Remove note
        </Button>
      )}
    </div>
  );
}