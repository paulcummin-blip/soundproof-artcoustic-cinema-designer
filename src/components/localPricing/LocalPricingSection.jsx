import React, { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import LocalPricingForm from './LocalPricingForm';

export default function LocalPricingSection() {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const show = (next) => { if (sending) return; if (next) setSent(false); setOpen(next); };

  return (
    <section className="rounded-xl border bg-white p-5 sm:p-7">
      <h2 className="text-2xl font-bold">Local pricing</h2>
      <p className="mt-1 text-sm text-[#625143]">Request local pricing for your territory.</p>
      <button type="button" onClick={() => show(true)} className="mt-4 min-h-11 rounded-lg bg-[#213428] px-5 py-3 font-bold text-white">Request local prices</button>
      <Dialog open={open} onOpenChange={show}>
        <DialogContent className="max-h-[100dvh] max-w-xl overflow-y-auto text-[#213428] sm:max-h-[90dvh]">
          {sent ? (
            <div role="status" className="py-4">
              <DialogTitle className="pr-6 text-xl font-bold leading-snug">Your request has been sent to Sound Proof.</DialogTitle>
              <DialogDescription className="mt-2 text-[#625143]">Sound Proof will contact you when your local price list is available.</DialogDescription>
              <button type="button" onClick={() => show(false)} className="mt-6 min-h-11 rounded-lg bg-[#213428] px-5 py-3 font-bold text-white">Done</button>
            </div>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="text-left text-xl font-bold">Request local prices</DialogTitle>
                <DialogDescription className="text-left text-[#625143]">You can send your price list now, or ask for help first.</DialogDescription>
              </DialogHeader>
              <LocalPricingForm onSending={setSending} onSent={() => setSent(true)} />
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}