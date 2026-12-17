import React from 'react';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import RP22LabelledLevelPill from '@/components/ui/RP22LabelledLevelPill';

const ACTIVE = 'flex-1 bg-[#213428] text-white hover:bg-[#213428]/90';
const INACTIVE = 'flex-1 border-[#DCDBD6] text-[#3E4349] hover:bg-[#F8F8F7]';

/**
 * Minimum / Recommended selection and the group's RP22 result, in the same
 * order and with the same styling for LCR (P12), Surrounds (P13) and Overheads
 * (P13). The owner supplies the mode, the handler and the already-computed
 * level: nothing is graded here.
 */
export default function Rp22ResultControl({
  parameterLabel,
  mode,
  onModeChange,
  pillLabel,
  level,
  showPill = true,
  disabled,
}) {
  const isMinimum = mode === 'minimum';
  return (
    <div className="space-y-2">
      <Label className="text-xs text-[#625143]">{parameterLabel}</Label>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant={isMinimum ? 'default' : 'outline'}
          className={isMinimum ? ACTIVE : INACTIVE}
          onClick={() => onModeChange('minimum')}
          disabled={disabled}
        >
          Minimum
        </Button>
        <Button
          type="button"
          size="sm"
          variant={!isMinimum ? 'default' : 'outline'}
          className={!isMinimum ? ACTIVE : INACTIVE}
          onClick={() => onModeChange('recommended')}
          disabled={disabled}
        >
          Recommended
        </Button>
      </div>
      {showPill && <RP22LabelledLevelPill level={level} label={pillLabel} prominent />}
    </div>
  );
}