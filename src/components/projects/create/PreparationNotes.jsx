import React from 'react';
import { describeDimensionReview } from '@/components/projects/create/briefPreparationMerge';

const LABEL = { length: 'Length', width: 'Width', height: 'Height' };
const link = 'text-sm text-[#213428] underline underline-offset-4';

/**
 * What ADI found but did not simply apply: points to check, measurements it would
 * not use, and professional suggestions that only the installer can adopt.
 */
export default function PreparationNotes({ result, onAddSuggestion, onDismiss }) {
  if (!result) return null;
  const { review, suggestions, dimension_review: dimensionReview = [], appliedDimensions = [], dropped = [] } = result;
  const hasNotes = review || suggestions || dimensionReview.length || appliedDimensions.length || dropped.length;
  if (!hasNotes) return null;
  return (
    <div className="space-y-3 rounded-lg bg-[#f7f0e5] p-3 text-sm text-[#1b1a1a]">
      {appliedDimensions.length > 0 && (
        <p>
          Room {appliedDimensions.map((f) => LABEL[f].toLowerCase()).join(', ')} filled in from the correspondence. Check
          {appliedDimensions.length > 1 ? ' them' : ' it'} below.
        </p>
      )}
      {dimensionReview.length > 0 && (
        <div>
          <strong className="block">Room measurements to check</strong>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {dimensionReview.map((entry) => <li key={entry.field}>{describeDimensionReview(entry)}</li>)}
          </ul>
        </div>
      )}
      {review && (
        <div>
          <strong className="block">Check before including</strong>
          <p className="mt-1">{review}</p>
          <p className="mt-1 text-xs text-[#545953]">This stays out of the brief. Edit the brief if you confirm it.</p>
        </div>
      )}
      {suggestions && (
        <div>
          <strong className="block">Professional suggestions in the correspondence</strong>
          <p className="mt-1 whitespace-pre-line">{suggestions}</p>
          <p className="mt-1 text-xs text-[#545953]">
            These are not the client's requirements and are not recorded as agreed. Add them to Installer's Comments only if you adopt them.
          </p>
          <button type="button" className={link} onClick={() => onAddSuggestion(suggestions)}>Add to Installer's Comments</button>
        </div>
      )}
      {dropped.length > 0 && (
        <p className="text-xs text-[#545953]">
          Some wording was left out of the brief because it contained {dropped.flatMap((d) => d.reasons).filter((r, i, a) => a.indexOf(r) === i).join(', ')}.
        </p>
      )}
      <button type="button" className={link} onClick={onDismiss}>Reviewed</button>
    </div>
  );
}