import React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/**
 * Protects an unsaved preference edit. Nothing is ever discarded silently: the
 * dealer saves, discards deliberately, or cancels and stays where they are.
 */
export default function UnsavedChangesDialog({ open, busy, onSave, onDiscard, onCancel }) {
  return (
    <Dialog open={open} onOpenChange={value => { if (!value && !busy) onCancel(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-[#213428]">Save your changes?</DialogTitle>
          <DialogDescription className="text-[#625143]">
            You have language settings that have not been saved.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" disabled={busy} onClick={onCancel}
            className="rounded-lg border border-[#C7C5BE] px-4 py-2.5 font-bold text-[#213428] hover:bg-[#F5F4F0]">
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={onDiscard}
            className="rounded-lg border border-[#C7C5BE] px-4 py-2.5 font-bold text-[#213428] hover:bg-[#F5F4F0]">
            Discard changes
          </button>
          <button type="button" disabled={busy} onClick={onSave}
            className="rounded-lg bg-[#213428] px-4 py-2.5 font-bold text-white disabled:opacity-50">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}