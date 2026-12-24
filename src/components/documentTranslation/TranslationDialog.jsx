import React, { useCallback, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import TranslationWorkspace from './TranslationWorkspace';

const TITLE = { technical: 'Translate Technical Report', proposal: 'Translate Client Proposal' };

/** ADI-INT-02. Opened from the document itself. Mounted only while open. */
export default function TranslationDialog({ document, onClose }) {
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const onDirty = useCallback((value) => { setDirty(value); if (!value) setLeaving(false); }, []);
  return (
    <Dialog open onOpenChange={(open) => { if (open) return; if (dirty) setLeaving(true); else onClose(); }}>
      <DialogContent className="h-[100dvh] max-w-5xl content-start overflow-y-auto bg-[#F5F4F0] sm:h-[92dvh]" onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="pr-8 text-left text-xl font-bold text-[#213428]">{TITLE[document.type]}</DialogTitle>
          <DialogDescription className="text-left text-[#625143]">Create, check and approve a translation of the accepted English document.</DialogDescription>
        </DialogHeader>
        {leaving && (
          <p role="alert" className="rounded-lg bg-[#FFF1E1] p-3 text-sm">You have unsaved edits.
            <button type="button" className="ml-3 font-semibold underline" onClick={onClose}>Discard and close</button>
            <button type="button" className="ml-3 font-semibold underline" onClick={() => setLeaving(false)}>Keep editing</button>
          </p>
        )}
        <TranslationWorkspace document={document} onDirty={onDirty} />
      </DialogContent>
    </Dialog>
  );
}