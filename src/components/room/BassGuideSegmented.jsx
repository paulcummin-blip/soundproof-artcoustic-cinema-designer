import React from 'react';

export default function BassGuideSegmented({ label, value, options, onChange, disabled = false, emphasizeFractions = false }) {
  return <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col rounded-lg border bg-background p-1 text-xs font-medium">
    {options.map(([option, text]) => <button key={option} type="button" disabled={disabled} aria-pressed={value === option} aria-label={text}
      onClick={() => onChange(option)}
      className="min-h-8 rounded-md px-2 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 aria-pressed:bg-primary aria-pressed:text-primary-foreground">
      {emphasizeFractions && (option === 'quarter' || option === 'third') ? (
        <span className="inline-flex items-baseline justify-center gap-1.5 whitespace-nowrap">
          <span className="text-base font-semibold leading-none tabular-nums">{option === 'quarter' ? '1/4' : '1/3'}</span>
          <span className="text-[10px] font-normal opacity-75">width</span>
        </span>
      ) : text}
    </button>)}
  </div>;
}