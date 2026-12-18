import React from 'react';
import { Button } from '@/components/ui/button';

/**
 * What the Installer's Comments section shows instead of the field while the saved text
 * is loading or could not be read. The editable field is never shown in either case, so
 * existing comments can never be replaced without having been seen.
 */
export default function InstallerCommentsLoadState({ failed, onRetry }) {
  return (
    <section aria-label="Installer's Comments" className="space-y-2">
      <h3 className="text-base font-semibold text-[#1B1A1A]">Installer's Comments</h3>
      {failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-[#DCDBD6] bg-[#faf9f6] px-3 py-2 text-sm text-[#3E4349]">
          <span>
            Installer's Comments could not be loaded. Your other project details can still be saved.
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onRetry} className="border-[#DCDBD6] text-[#3E4349]">
            Retry
          </Button>
        </div>
      ) : (
        <p role="status" className="text-sm text-[#545953]">Loading Installer's Comments…</p>
      )}
    </section>
  );
}