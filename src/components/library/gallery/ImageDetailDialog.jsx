/**
 * ImageDetailDialog
 * -----------------
 * One image, larger: its caption, where it is used (the whole project, or one
 * design version) and the existing proposal choices. Everything here is the
 * Library's existing per-image control, only moved off the thumbnail so the
 * gallery stays clean. Presentation only: every change is handed back to the
 * gallery panel, which owns the writes.
 */

import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import ImageScopeSelect from '@/components/library/ImageScopeSelect';
import ImageProposalControls from '@/components/library/ImageProposalControls';
import { isCoverAsset } from '@/components/proposal/assetSlotAuthority';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';

export default function ImageDetailDialog({
  asset,
  versions = [],
  activeVersionId = null,
  comparisonGroupOptions = [],
  onClose,
  onCaption,
  onScope,
  handlers,
}) {
  const [caption, setCaption] = React.useState(asset?.caption || '');
  React.useEffect(() => { setCaption(asset?.caption || ''); }, [asset?.id, asset?.caption]);

  return (
    <Dialog open={Boolean(asset)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-4xl max-h-[88vh] overflow-y-auto" style={{ fontFamily: REPORT_FONT_BODY }}>
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold text-[#1B1A1A]">Image details</DialogTitle>
        </DialogHeader>
        {asset && (
          <div className="grid md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-6">
            <img
              src={asset.file_url}
              alt={asset.caption || 'Project image'}
              className="w-full max-h-[60vh] object-contain rounded-lg border border-[#E5E1D8] bg-[#F5F4F0]"
            />
            <div className="space-y-4 min-w-0">
              <div>
                <label className="block text-[10px] uppercase tracking-[0.12em] text-[#A79E8C] mb-1">Caption</label>
                <Input
                  value={caption}
                  onChange={(event) => setCaption(event.target.value)}
                  onBlur={() => { if (caption !== (asset.caption || '')) onCaption(asset, caption); }}
                  placeholder="Add a caption"
                  className="bg-white border-[#DCDBD6] text-[#1B1A1A]"
                />
              </div>
              {versions.length > 1 && (
                <ImageScopeSelect
                  asset={asset}
                  versions={versions}
                  activeVersionId={activeVersionId}
                  onChange={(key) => onScope(asset, key)}
                />
              )}
              <ImageProposalControls
                asset={asset}
                isCover={isCoverAsset(asset)}
                comparisonGroupOptions={comparisonGroupOptions}
                onUsageChange={(value) => handlers.onUsageChange(asset, value)}
                onSeatingChange={(value) => handlers.onSeatingChange(asset, value)}
                onPresentationChange={(value) => handlers.onPresentationChange(asset, value)}
                onPurposeChange={(value) => handlers.onPurposeChange(asset, value)}
                onSectionTargetChange={(value) => handlers.onSectionTargetChange(asset, value)}
                onFocalChange={(patch) => handlers.onFocalChange(asset, patch)}
                onComparisonChange={(patch) => handlers.onComparisonChange(asset, patch)}
                onCoverChange={(makeCover) => handlers.onCoverChange(asset, makeCover)}
              />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}