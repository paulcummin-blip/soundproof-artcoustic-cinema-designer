import React from 'react';
import AutoGrowTextarea from '@/components/projects/AutoGrowTextarea';

export const INSTALLER_COMMENTS_MAX = 5000;

/**
 * Installer's Comments: the installer's own professional design direction. Used by
 * both New Project and Edit Project so the two behave identically. The field grows as
 * text is typed or pasted. It is distinct from the Client Brief (the client's
 * requirements) and from Private Team Notes.
 */
export default function InstallerCommentsField({ value, onChange, disabled = false }) {
  const length = value.length;
  return (
    <section aria-label="Installer's Comments" className="space-y-2">
      <div>
        <h3 className="text-base font-semibold text-[#1B1A1A]">
          Installer's Comments <span className="text-xs font-normal text-[#545953]">· optional</span>
        </h3>
        <p id="installer-comments-help" className="text-sm text-[#545953]">
          Explain your design recommendations, priorities or any changes you would make to the client's original request.
        </p>
      </div>
      <AutoGrowTextarea
        aria-label="Installer's Comments"
        aria-describedby="installer-comments-help"
        rows={6}
        value={value}
        maxLength={INSTALLER_COMMENTS_MAX}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="bg-white border-[#DCDBD6] text-[#1B1A1A] leading-relaxed"
        placeholder="For example: the layout you recommend, what you would prioritise, and your reasons where you would depart from the original request."
      />
      {length >= INSTALLER_COMMENTS_MAX * 0.9 && (
        <p className="text-xs text-[#545953]">
          {length.toLocaleString('en-GB')} of {INSTALLER_COMMENTS_MAX.toLocaleString('en-GB')} characters
        </p>
      )}
    </section>
  );
}