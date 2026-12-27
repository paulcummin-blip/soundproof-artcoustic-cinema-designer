import React from 'react';

export default function PreliminaryQuantity({quantity, onChange}) {
  return <div role="group" aria-label="Preliminary bass arrangement" onPointerDown={e=>e.stopPropagation()}
    className="bass-plan-quantity absolute left-2 top-2 z-20 inline-flex rounded-lg border bg-background/95 p-1 text-xs font-medium shadow-sm">
    {[1,2,4].map(q => <button key={q} type="button" aria-pressed={quantity === q} onClick={()=>onChange(q)}
      className="min-h-10 rounded-md px-2 text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground sm:px-3">
      {q} {q === 1 ? 'sub' : 'subs'}
    </button>)}
  </div>;
}