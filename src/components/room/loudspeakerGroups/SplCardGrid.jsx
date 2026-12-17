import React from 'react';

/**
 * The "SPL @ RSP" card row used by every loudspeaker group. Every card has the
 * same minimum width, so cards line up and never overflow a narrow panel.
 */
export default function SplCardGrid({ children }) {
  return (
    <div className="space-y-2">
      <div className="text-xs font-medium text-[#625143]">SPL @ RSP</div>
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(92px,1fr))] [&>*]:min-w-0">
        {children}
      </div>
    </div>
  );
}