import React from 'react';

export default function BassGuideSegmented({ label, value, options, onChange, disabled = false }) {
  return <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col rounded-lg border bg-background p-1 text-xs font-medium">
    {options.map(([option, text]) => <button key={option} type="button" disabled={disabled} aria-pressed={value === option}
      onClick={() => onChange(option)}
      className="min-h-8 rounded-md px-2 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 aria-pressed:bg-primary aria-pressed:text-primary-foreground">
      {text}
    </button>)}
  </div>;
}