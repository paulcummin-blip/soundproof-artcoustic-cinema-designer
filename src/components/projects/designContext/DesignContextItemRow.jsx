import React from 'react';
import { Button } from '@/components/ui/button';
import AutoGrowTextarea from '@/components/projects/AutoGrowTextarea';
import { ANSWER_MAX } from './designContextEditModel';

/**
 * One saved question and answer. The dealer can correct the wording, confirm there is no
 * particular reason, or mark the answer for removal (deleted when the section is saved).
 */
export default function DesignContextItemRow({ item, changed, disabled, onAnswer, onNoReason, onRemove, onRestore, onRevert }) {
  const noReason = item.status === 'no_reason';
  if (item.removed) {
    return (
      <li className="flex items-center justify-between gap-3 rounded-md border border-dashed border-[#DCDBD6] bg-[#faf9f6] px-3 py-2 text-sm text-[#545953]">
        <span>Marked for removal. It will be deleted when you save.</span>
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onRestore}>Undo</Button>
      </li>
    );
  }
  return (
    <li className="space-y-2 rounded-md border border-[#DCDBD6] bg-white p-3">
      <div className="text-xs text-[#545953]">
        {item.area ? <span className="font-semibold uppercase tracking-wide">{item.area}</span> : null}
        {changed ? <span className="ml-2 rounded-full bg-[#EDF3EF] px-2 py-0.5 text-[#213428]">Edited</span> : null}
      </div>
      {item.question && <p className="text-sm font-medium text-[#1B1A1A]">{item.question}</p>}
      {noReason ? (
        <p className="text-sm italic text-[#545953]">Confirmed: no particular reason.</p>
      ) : (
        <AutoGrowTextarea
          aria-label={`Answer: ${item.question || item.area || 'Design Context'}`}
          rows={2}
          value={item.answer}
          maxLength={ANSWER_MAX}
          disabled={disabled}
          onChange={(e) => onAnswer(e.target.value)}
          className="bg-white border-[#DCDBD6] text-[#1B1A1A] leading-relaxed"
        />
      )}
      <div className="flex flex-wrap gap-2">
        {!noReason && (
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onNoReason}>No particular reason</Button>
        )}
        {noReason && (
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onAnswer('')}>Add an answer</Button>
        )}
        {changed && <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onRevert}>Undo changes</Button>}
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onRemove} className="text-[#8b4025]">Remove</Button>
      </div>
    </li>
  );
}