import React, { useState } from 'react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getSpeakerModelMeta } from '@/components/models/speakers/registry';
import { useProductRoleOptions } from '@/components/products/useProductMaster';
import { PRODUCT_ROLES } from '@/components/products/productMaster';
import {
  ModelSelectLabel,
  ModelSelectTrigger,
  ModelValueText,
} from '@/components/speakers/SpeakerModelField';

export default function OverheadChannelSelector({
  overheadCount,
  globalModel,
  onGlobalModelChange,
  frontOverride,
  midOverride,
  rearOverride,
  onFrontOverrideChange,
  onMidOverrideChange,
  onRearOverrideChange,
  useFrontGlobal,
  useMidGlobal,
  useRearGlobal,
  onUseFrontGlobalChange,
  onUseMidGlobalChange,
  onUseRearGlobalChange,
  disabled,
  // 'model' = the global model field only, 'config' = the individual controls,
  // 'all' = both (the original single-column arrangement).
  section = 'all'
}) {
  const showModelSection = section !== 'config';
  const showConfigSection = section !== 'model';
  const [showIndividualOverheads, setShowIndividualOverheads] = useState(false);
  const { options: overheadModels } = useProductRoleOptions(PRODUCT_ROLES.OVERHEAD);

  const showFront = overheadCount === 4 || overheadCount === 6;
  const showMid = overheadCount === 2 || overheadCount === 6;
  const showRear = overheadCount === 4 || overheadCount === 6;

  const isOff = !globalModel || globalModel === 'OFF';
  const rowsDisabled = disabled || isOff;

  const frontHasOverride = !useFrontGlobal && frontOverride;
  const midHasOverride = !useMidGlobal && midOverride;
  const rearHasOverride = !useRearGlobal && rearOverride;

  // Look up display label from registry (canonical source)
  const getModelLabel = (modelKey) => {
    if (!modelKey || modelKey === 'OFF') return 'OFF — (no overheads active)';
    
    const product = overheadModels.find(m => m.key === modelKey);
    if (product?.label) return product.label;

    // Historical inactive products still resolve through the engineering registry.
    const meta = getSpeakerModelMeta(modelKey);
    return meta?.label && !meta.notFound ? meta.label : modelKey;
  };

  if (overheadCount === 0) {
    return (
      <div className="text-sm text-gray-500 italic">
        No overhead channels in current system configuration.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {showModelSection && (
      <div className="space-y-2">
        <ModelSelectLabel>Overhead Model (All)</ModelSelectLabel>
        <Select
          value={globalModel || 'OFF'}
          onValueChange={(val) => onGlobalModelChange(val === 'OFF' ? null : val)}
          disabled={disabled}
        >
          <ModelSelectTrigger>
            <ModelValueText muted={isOff}>
              {isOff ? 'Select overhead model' : getModelLabel(globalModel)}
            </ModelValueText>
          </ModelSelectTrigger>
          <SelectContent className="bg-white border-[#DCDBD6]">
            <SelectItem value="OFF" className="hover:bg-[#F8F8F7] focus:bg-[#F1F0EE]" style={{ color: "#213428" }}>
              OFF — (no overheads active)
            </SelectItem>
            {overheadModels.map((model) => (
              <SelectItem key={model.key} value={model.key} className="hover:bg-[#F8F8F7] focus:bg-[#F1F0EE]" style={{ color: "#213428" }}>
                {model.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      )}

      {showConfigSection && !isOff && (
      <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowIndividualOverheads(v => !v)}
            style={{
              padding: 0,
              border: "none",
              background: "none",
              cursor: "pointer",
              fontSize: 13,
              fontStyle: "italic",
              textDecoration: "underline",
              color: "#625143",
            }}
          >
            {showIndividualOverheads ? "Hide individual control" : "Individual Control"}
          </button>
      </div>
      )}

      {showConfigSection && showIndividualOverheads && !isOff && (
        <>
          <div className="border-t border-[#E5E5E5]" />

          <div className="space-y-3">
            {showFront && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium text-[#3E4349]">Front Overhead</Label>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#625143]">Use Global</span>
                    <Switch
                      checked={!!useFrontGlobal}
                      onCheckedChange={(next) => {
                        if (typeof onUseFrontGlobalChange === "function") onUseFrontGlobalChange(!!next);
                      }}
                      disabled={rowsDisabled}
                    />
                  </div>
                </div>
                {!useFrontGlobal ? (
                  <Select
                    value={frontOverride}
                    onValueChange={(val) => {
                      onFrontOverrideChange(val);
                      onUseFrontGlobalChange(false);
                    }}
                    disabled={rowsDisabled}
                  >
                    <SelectTrigger className="w-full bg-white border-[#DCDBD6] text-[#1B1A1A] hover:border-[#213428] focus:border-[#213428] focus:ring-1 focus:ring-[#213428]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-white border-[#DCDBD6]">
                      {overheadModels.map((model) => (
                        <SelectItem key={model.key} value={model.key} className="text-[#1B1A1A] hover:bg-[#F8F8F7] focus:bg-[#F1F0EE]">
                          {model.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="text-xs text-[#625143] italic">Using: {getModelLabel(globalModel)}</div>
                )}
              </div>
            )}

            {showMid && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium text-[#3E4349]">Mid Overhead</Label>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#625143]">Use Global</span>
                    <Switch
                      checked={!!useMidGlobal}
                      onCheckedChange={(next) => {
                        if (typeof onUseMidGlobalChange === "function") onUseMidGlobalChange(!!next);
                      }}
                      disabled={rowsDisabled}
                    />
                  </div>
                </div>
                {!useMidGlobal ? (
                  <Select
                    value={midOverride}
                    onValueChange={(val) => {
                      onMidOverrideChange(val);
                      onUseMidGlobalChange(false);
                    }}
                    disabled={rowsDisabled}
                  >
                    <SelectTrigger className="w-full bg-white border-[#DCDBD6] text-[#1B1A1A] hover:border-[#213428] focus:border-[#213428] focus:ring-1 focus:ring-[#213428]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-white border-[#DCDBD6]">
                      {overheadModels.map((model) => (
                        <SelectItem key={model.key} value={model.key} className="text-[#1B1A1A] hover:bg-[#F8F8F7] focus:bg-[#F1F0EE]">
                          {model.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="text-xs text-[#625143] italic">Using: {getModelLabel(globalModel)}</div>
                )}
              </div>
            )}

            {showRear && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium text-[#3E4349]">Rear Overhead</Label>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#625143]">Use Global</span>
                    <Switch
                      checked={!!useRearGlobal}
                      onCheckedChange={(next) => {
                        if (typeof onUseRearGlobalChange === "function") onUseRearGlobalChange(!!next);
                      }}
                      disabled={rowsDisabled}
                    />
                  </div>
                </div>
                {!useRearGlobal ? (
                  <Select
                    value={rearOverride}
                    onValueChange={(val) => {
                      onRearOverrideChange(val);
                      onUseRearGlobalChange(false);
                    }}
                    disabled={rowsDisabled}
                  >
                    <SelectTrigger className="w-full bg-white border-[#DCDBD6] text-[#1B1A1A] hover:border-[#213428] focus:border-[#213428] focus:ring-1 focus:ring-[#213428]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-white border-[#DCDBD6]">
                      {overheadModels.map((model) => (
                        <SelectItem key={model.key} value={model.key} className="text-[#1B1A1A] hover:bg-[#F8F8F7] focus:bg-[#F1F0EE]">
                          {model.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="text-xs text-[#625143] italic">Using: {getModelLabel(globalModel)}</div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}