import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Compact disclosure for acoustic centre height settings.
 *
 * Collapsed, it states the current height, whether positioning is Automatic or
 * Manual, and the existing assessment. Expanded, it shows every existing control.
 * Content stays mounted while collapsed, so opening and closing is a pure
 * presentation action: it never changes, resets or recalculates a position.
 *
 * With nothing chosen by the designer the section follows `attention`: closed
 * while automatic positioning is operating normally, open when the height is
 * manual or not ideal. Once the designer opens or closes it, their choice holds.
 */
export default function AcousticCentreDisclosure({
  title = 'Acoustic Centre Height',
  heightText,
  modeText,
  statusText = null,
  statusColor = '#625143',
  attention = false,
  openSignal = null,
  titleHint,
  children,
}) {
  const [userOpen, setUserOpen] = useState(null);
  const open = userOpen === null ? !!attention : userOpen;

  // Once attention has opened the section it stays open, so switching a manual
  // override off never collapses the control the designer is using.
  useEffect(() => {
    if (attention) setUserOpen((current) => (current === null ? true : current));
  }, [attention]);

  // A request from elsewhere (a speaker picked in the drawing) opens the section.
  useEffect(() => {
    if (openSignal) setUserOpen(true);
  }, [openSignal]);

  return (
    <div className="rounded-lg border border-[#DCDBD6] bg-[#F8F8F7]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setUserOpen(!open)}
        title={titleHint}
        className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left"
      >
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#625143] transition-transform ${open ? 'rotate-180' : ''}`}
        />
        <span className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[#625143]">{title}</span>
        <span className="ml-auto flex flex-wrap items-center gap-x-2 text-xs">
          {heightText && <span className="font-semibold text-[#1B1A1A]">{heightText}</span>}
          {modeText && <span className="text-[#625143]">{modeText}</span>}
          {statusText && (
            <span className="font-semibold" style={{ color: statusColor }}>{statusText}</span>
          )}
        </span>
      </button>
      <div hidden={!open} className="px-4 pb-3 space-y-2">
        {children}
      </div>
    </div>
  );
}