import React from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';

/** Amplifier power input (watts). Presentational: the owner supplies the handlers. */
export default function AmplifierPowerField({ label = 'Amplifier Power', value, onChange, onBlur, disabled }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-[#625143]">{label}</Label>
      <div className="relative">
        <Input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          disabled={disabled}
          className="pr-8"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#625143] pointer-events-none">
          W
        </span>
      </div>
    </div>
  );
}