import React from 'react';
import { ArrowLeft, Languages } from 'lucide-react';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';

/**
 * The single Language & Region header. It carries the section identity always,
 * and gains the selected project's identity when Project settings is active,
 * so no second green banner is stacked beneath it.
 */
export default function LanguageHeader({ project, showProject, backLabel, onBack, disabled }) {
  const facts = [
    ['Client', project?.client_name],
    ['Reference', project?.project_reference],
    ['Applies to', showProject ? 'All design versions' : null],
  ];
  return (
    <header
      className="rounded-xl bg-[#213428] px-6 pb-5 pt-6 text-white sm:px-8 sm:pb-6 sm:pt-8"
      style={{ fontFamily: REPORT_FONT_BODY }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em]"><Languages size={18}/> Sound Proof</div>
          <h1 className="mt-3 text-3xl font-bold">Language &amp; region</h1>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-lg bg-[#F5F4F0] px-4 py-2.5 text-sm font-bold text-[#213428] hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white disabled:opacity-60"
        >
          <ArrowLeft size={17} aria-hidden="true" />
          {backLabel}
        </button>
      </div>
      {showProject && (
        <div className="mt-5 border-t border-white/25 pt-4">
          <p className="text-xs uppercase tracking-[0.12em] text-[#D5DCD2]">Project language settings</p>
          <h2 className="mt-1 text-3xl font-bold leading-tight [overflow-wrap:anywhere] sm:text-4xl">
            {project?.name || 'Loading project…'}
          </h2>
          <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3">
            {facts.map(([label, value]) => value ? (
              <div key={label} className="min-w-0 max-w-full">
                <dt className="text-xs uppercase tracking-[0.1em] text-[#D5DCD2]">{label}</dt>
                <dd className="mt-0.5 text-lg font-bold [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ) : null)}
          </dl>
        </div>
      )}
    </header>
  );
}