/**
 * RewriteDesignIntentControl.jsx
 * ------------------------------
 * The deliberate "Rewrite with ADI" action for a saved Project Report (REPORT-07E).
 *
 * It sits beside Edit Design Intent and does a different job: Edit lets the
 * designer change the finished wording by hand, with no provider call; Rewrite
 * asks ADI for a fresh Design Intent from this report's published evidence and
 * the latest approved guidance, then shows the proposal for review.
 *
 * The proposal is never saved on its own. The designer can accept it, edit it
 * before accepting, ask for another version, or cancel and keep the accepted
 * wording exactly as it stands. Screen only — never in the printed PDF.
 */
import React from 'react';
import { Sparkles, Loader2, AlertCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  REPORT_FONT_HEADING as FONT_HEADING,
  REPORT_FONT_BODY as FONT_BODY,
} from '@/components/report/typography/reportTypography';

const BRAND = '#213428';
const MUTED = '#625143';
const RULE = '#DCDBD6';

const secondaryButton = {
  fontFamily: FONT_BODY,
  fontSize: 13,
  color: BRAND,
  background: '#F8F8F7',
  border: `1px solid ${BRAND}`,
  borderRadius: 6,
  padding: '8px 18px',
  cursor: 'pointer',
};

export default function RewriteDesignIntentControl({
  isOpen = false,
  isGenerating = false,
  isReviewing = false,
  isSaving = false,
  isFailed = false,
  draft = '',
  error = null,
  onOpen = null,
  onDraftChange = null,
  onAccept = null,
  onRewriteAgain = null,
  onCancel = null,
}) {
  const busy = isGenerating || isSaving;

  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        disabled={busy}
        title="Ask ADI to write a new Design Intent for this report"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          fontFamily: FONT_BODY,
          fontSize: 11,
          color: '#FFFFFF',
          background: BRAND,
          border: `1px solid ${BRAND}`,
          borderRadius: 6,
          padding: '4px 10px',
          cursor: busy ? 'progress' : 'pointer',
          opacity: busy ? 0.7 : 1,
          whiteSpace: 'nowrap',
        }}
      >
        <Sparkles style={{ width: 12, height: 12, color: '#FFFFFF' }} />
        Rewrite with ADI
      </button>

      <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !busy) onCancel?.(); }}>
        <DialogContent style={{ maxWidth: 780, fontFamily: FONT_BODY }}>
          <DialogHeader>
            <DialogTitle style={{ fontFamily: FONT_HEADING, color: BRAND, fontWeight: 300 }}>
              Rewrite with ADI
            </DialogTitle>
            <DialogDescription style={{ fontFamily: FONT_BODY, color: MUTED }}>
              ADI will write a new Design Intent from this report's published evidence. Nothing
              changes until you accept it: your current wording stays in place while you review.
            </DialogDescription>
          </DialogHeader>

          {isGenerating && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              minHeight: 180,
              justifyContent: 'center',
              fontFamily: FONT_BODY,
              fontSize: 13,
              color: MUTED,
            }}>
              <Loader2 className="animate-spin" style={{ width: 18, height: 18, color: BRAND }} />
              ADI is writing a new Design Intent…
            </div>
          )}

          {isFailed && (
            <div style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              padding: '14px 16px',
              background: '#FBF7F7',
              border: '1px solid #C1B6AD',
              borderLeft: '4px solid #8A1A1A',
              borderRadius: 6,
              fontFamily: FONT_BODY,
              fontSize: 12.5,
              lineHeight: 1.5,
              color: '#8A1A1A',
            }}>
              <AlertCircle style={{ width: 16, height: 16, flexShrink: 0, marginTop: 1 }} />
              <span>{error || 'ADI could not write a new Design Intent just now.'}</span>
            </div>
          )}

          {isReviewing && (
            <>
              <textarea
                value={draft}
                onChange={(e) => onDraftChange?.(e.target.value)}
                disabled={isSaving}
                style={{
                  width: '100%',
                  minHeight: 260,
                  padding: 14,
                  fontSize: 13.5,
                  lineHeight: 1.6,
                  fontFamily: FONT_BODY,
                  color: '#1B1A1A',
                  background: '#FAFAF8',
                  border: `1px solid ${RULE}`,
                  borderRadius: 8,
                  resize: 'vertical',
                  outline: 'none',
                }}
              />
              <div style={{ marginTop: 8, fontSize: 11.5, color: MUTED, fontFamily: FONT_BODY }}>
                You can edit the wording before accepting it. Accepting replaces the Design Intent on
                this report; the engineering evidence, RP22 results and drawings are untouched.
              </div>
              {error && (
                <div style={{
                  marginTop: 12,
                  padding: '10px 12px',
                  background: '#FBF7F7',
                  border: '1px solid #C1B6AD',
                  borderLeft: '4px solid #8A1A1A',
                  borderRadius: 6,
                  fontSize: 12,
                  color: '#8A1A1A',
                  fontFamily: FONT_BODY,
                }}>
                  {error}
                </div>
              )}
            </>
          )}

          <DialogFooter style={{ marginTop: 16, gap: 8 }}>
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              style={{ ...secondaryButton, cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? 0.6 : 1 }}
            >
              Cancel
            </button>
            {isFailed && (
              <button
                type="button"
                onClick={onRewriteAgain}
                style={{ ...secondaryButton, color: '#FFFFFF', background: BRAND, borderColor: BRAND }}
              >
                Try again
              </button>
            )}
            {isReviewing && (
              <>
                <button
                  type="button"
                  onClick={onRewriteAgain}
                  disabled={isSaving}
                  style={{ ...secondaryButton, cursor: isSaving ? 'not-allowed' : 'pointer', opacity: isSaving ? 0.6 : 1 }}
                >
                  Try another version
                </button>
                <button
                  type="button"
                  onClick={onAccept}
                  disabled={isSaving}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    fontFamily: FONT_BODY,
                    fontSize: 13,
                    color: '#FFFFFF',
                    background: BRAND,
                    border: `1px solid ${BRAND}`,
                    borderRadius: 6,
                    padding: '8px 18px',
                    cursor: isSaving ? 'progress' : 'pointer',
                    opacity: isSaving ? 0.7 : 1,
                  }}
                >
                  {isSaving && <Loader2 className="animate-spin" style={{ width: 14, height: 14 }} />}
                  {isSaving ? 'Saving…' : 'Use this version'}
                </button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}