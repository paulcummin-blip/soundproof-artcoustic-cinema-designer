/**
 * ImageryPrompt
 * -------------
 * The two quiet questions asked when a Client Proposal is created for a project
 * whose Library holds no usable image:
 *
 *   1. "Make it personal." — add images first, or continue.
 *   2. "Use Artcoustic imagery?" — add images first, or create the proposal with
 *      Artcoustic brand imagery.
 *
 * It decides nothing itself: the wizard owns the choice and the navigation.
 */

import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export const IMAGERY_PROMPT = Object.freeze({ PERSONAL: 'personal', BRAND: 'brand' });

const FONT = { fontFamily: 'Didact Gothic, sans-serif' };

const COPY = {
  [IMAGERY_PROMPT.PERSONAL]: {
    title: 'Make it personal.',
    body: 'Add renders, room images, floor plans and product images to your Project Library before creating your Client Proposal.',
    primary: 'Continue',
  },
  [IMAGERY_PROMPT.BRAND]: {
    title: 'Use Artcoustic imagery?',
    body: 'There are no project-specific images available. Your Client Proposal will be created using Artcoustic brand imagery instead.',
    primary: 'Create Client Proposal',
  },
};

export default function ImageryPrompt({ stage, onOpenLibrary, onPrimary, onClose }) {
  const copy = stage ? COPY[stage] : null;
  return (
    <Dialog open={Boolean(copy)} onOpenChange={(open) => { if (!open) onClose(); }}>
      {copy && (
        <DialogContent className="max-w-md rounded-none border-[#DCDBD6] bg-white p-8">
          <DialogHeader className="space-y-3 text-left">
            <DialogTitle className="text-2xl font-normal text-[#1B1A1A]" style={FONT}>
              {copy.title}
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-[#625143]" style={FONT}>
              {copy.body}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onOpenLibrary}
              className="px-6 py-2.5 text-xs uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#3E4349]"
              style={{ backgroundColor: '#213428', ...FONT }}
            >
              Open Project Library
            </button>
            <button
              type="button"
              onClick={onPrimary}
              className="px-2 py-2.5 text-xs uppercase tracking-[0.14em] text-[#625143] transition-colors hover:text-[#1B1A1A]"
              style={FONT}
            >
              {copy.primary}
            </button>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}