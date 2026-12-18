import React from 'react';
import { ChevronRight } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';

/**
 * Private Team Notes as a disclosure, closed by default so a project can be shown to a
 * client without displaying private commercial information. The notes live in the
 * dialog's form state, not in this component, so collapsing or expanding never changes
 * or loses them. When notes exist a discreet "Notes added" marker is shown while closed;
 * the contents are not.
 */
export default function PrivateTeamNotes({ value, onChange }) {
  const hasNotes = typeof value === 'string' && value.trim().length > 0;
  return (
    <details className="group rounded-lg border border-[#deddd6] bg-[#faf9f6] p-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-[#3E4349] [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
        <span>Private Team Notes</span>
        {hasNotes && (
          <span className="rounded-full bg-[#EDF3EF] px-2 py-0.5 text-xs font-normal text-[#213428]">Notes added</span>
        )}
      </summary>
      <div className="mt-3 space-y-2">
        <p className="text-xs text-[#545953]">
          Internal information for the project team only. Never used by ADI, proposals or client documents.
        </p>
        <Textarea
          aria-label="Private Team Notes"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="bg-white border-[#DCDBD6] text-[#1B1A1A] h-24"
          placeholder="Internal information for the project team only."
        />
      </div>
    </details>
  );
}