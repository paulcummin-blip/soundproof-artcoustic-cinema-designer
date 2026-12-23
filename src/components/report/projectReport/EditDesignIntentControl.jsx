/**
 * EditDesignIntentControl.jsx
 * ---------------------------
 * The Edit action for a saved Project Report's commercial narrative.
 *
 * ADI-LANG-02: the report carries six commercial sections, written together. This
 * control is their COORDINATED REVIEW: one dialog listing every section the report
 * prints, with the wording each one currently holds. The designer moves between
 * sections, edits any one of them on its own, and saves the set in one explicit
 * act of acceptance.
 *
 *   Save   → persists the edited sections against the correct Project Report and
 *            design version (only the narrative field is touched), then the
 *            report reloads. No provider is called.
 *   Cancel → discards every edit; the report is unchanged.
 *
 * A section with no wording is shown as such rather than as an error: an optional
 * section the writer returned empty is a legitimate answer, and the designer may
 * write one, or leave it out of the document.
 *
 * Available only when the Project Report already contains an accepted narrative. A
 * save failure retains the designer's entries and shows the reason. Existing PDF
 * assets are never touched by this control.
 */
import React from 'react';
import { Edit3, AlertCircle } from 'lucide-react';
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
import { COMMERCIAL_SECTION_CATALOGUE } from './commercialSectionCatalogue';

const BRAND = '#213428';
const MUTED = '#625143';
const RULE = '#DCDBD6';

function wordCount(value) {
  const text = String(value || '').trim();
  return text ? text.split(/\s+/).length : 0;
}

export default function EditDesignIntentControl({
  status,
  hasAcceptedNarrative = false,
  isBusy = false,
  isEditing = false,
  draft = '',
  drafts = {},
  activeKey = null,
  // ADI-WRITER-03B: the product explanations this report carries, reviewed here too.
  productSubjects = [],
  error = null,
  existingText = null,
  onOpen = null,
  onDraftChange = null,
  onSectionDraftChange = null,
  onSelectSection = null,
  onSave = null,
  onCancel = null,
  onDismissError = null,
}) {
  if (!hasAcceptedNarrative) return null;

  const saving = status === 'saving';
  const sections = [...COMMERCIAL_SECTION_CATALOGUE, ...productSubjects];
  const current = activeKey || sections[0].key;
  const currentEntry = sections.find((entry) => entry.key === current) || sections[0];
  const written = sections.filter((entry) => String(drafts?.[entry.key] || '').trim().length > 0).length;
  const handleDraftChange = onSectionDraftChange
    ? (value) => onSectionDraftChange(current, value)
    : onDraftChange;

  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        disabled={isBusy}
        title="Review and edit the finished commercial narrative"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          fontFamily: FONT_BODY,
          fontSize: 11,
          color: BRAND,
          background: 'transparent',
          border: `1px solid ${RULE}`,
          borderRadius: 6,
          padding: '4px 10px',
          cursor: isBusy ? 'progress' : 'pointer',
          opacity: isBusy ? 0.7 : 1,
          whiteSpace: 'nowrap',
        }}
      >
        <Edit3 style={{ width: 12, height: 12, color: BRAND }} />
        Review &amp; edit narrative
      </button>

      {error && !isEditing && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            bottom: 24,
            right: 24,
            zIndex: 60,
            maxWidth: 360,
            padding: '12px 16px',
            background: '#FFFFFF',
            border: '1px solid #C1B6AD',
            borderLeft: '4px solid #8A1A1A',
            borderRadius: 8,
            boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
            fontFamily: FONT_BODY,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <AlertCircle style={{ width: 16, height: 16, color: '#8A1A1A', flexShrink: 0, marginTop: 1 }} />
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#8A1A1A' }}>
                Could not save the edited narrative.
              </div>
              <div style={{ fontSize: 12, color: MUTED, marginTop: 4, lineHeight: 1.5 }}>
                {error}
              </div>
              <button
                type="button"
                onClick={onDismissError}
                style={{
                  marginTop: 8,
                  fontFamily: FONT_BODY,
                  fontSize: 11,
                  color: BRAND,
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  padding: 0,
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      <Dialog open={isEditing} onOpenChange={(open) => { if (!open && !saving) onCancel?.(); }}>
        <DialogContent style={{ maxWidth: 860, fontFamily: FONT_BODY }}>
          <DialogHeader>
            <DialogTitle style={{ fontFamily: FONT_HEADING, color: BRAND, fontWeight: 300 }}>
              Review &amp; edit the commercial narrative
            </DialogTitle>
            <DialogDescription style={{ fontFamily: FONT_BODY, color: MUTED }}>
              {written} of {sections.length} sections carry wording. Edit any section on its own; saving stores your wording against this report and design version. The engineering evidence, RP22 results, drawings and every other report section are preserved, and the original generated Design Intent is retained for recovery.
            </DialogDescription>
          </DialogHeader>

          {/* The section list: every section the document prints, in reading
              order, each stating whether this design carries it. */}
          <div
            role="tablist"
            aria-label="Commercial sections"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
              margin: '12px 0 14px 0',
              paddingBottom: 12,
              borderBottom: `1px solid ${RULE}`,
            }}
          >
            {sections.map((entry) => {
              const selected = entry.key === current;
              const count = wordCount(drafts?.[entry.key]);
              return (
                <button
                  key={entry.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onSelectSection?.(entry.key)}
                  disabled={saving}
                  style={{
                    fontFamily: FONT_BODY,
                    fontSize: 11.5,
                    lineHeight: 1.2,
                    padding: '6px 10px',
                    borderRadius: 999,
                    cursor: saving ? 'not-allowed' : 'pointer',
                    border: `1px solid ${selected ? BRAND : RULE}`,
                    background: selected ? BRAND : '#FFFFFF',
                    color: selected ? '#FFFFFF' : count > 0 ? BRAND : MUTED,
                    opacity: saving ? 0.7 : 1,
                  }}
                >
                  {entry.label}
                  <span style={{ marginLeft: 6, opacity: 0.75 }}>{count > 0 ? count : '—'}</span>
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
            <div style={{ fontFamily: FONT_HEADING, fontSize: 14, color: BRAND }}>
              {currentEntry.label}
            </div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 11, color: MUTED }}>
              {currentEntry.max
                ? `${String(draft || '').trim().length} of ${currentEntry.max} characters`
                : `${wordCount(draft)} words`}
            </div>
          </div>

          <textarea
            value={draft}
            onChange={(e) => handleDraftChange?.(e.target.value)}
            disabled={saving}
            placeholder={currentEntry.key === 'design_intent'
              ? 'The commercial opening of this report.'
              : 'Leave empty to omit this section from the document.'}
            style={{
              width: '100%',
              minHeight: 220,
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

          {currentEntry.key !== 'design_intent' && !String(draft || '').trim() && (
            <div style={{ marginTop: 8, fontFamily: FONT_BODY, fontSize: 11.5, color: MUTED }}>
              {currentEntry.max
                ? 'This page carries no product explanation. Its products and result are still printed.'
                : 'This section carries no wording, so the report omits it. That is a legitimate answer where the design has no eligible observation for it.'}
            </div>
          )}

          {error && isEditing && (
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

          <DialogFooter style={{ marginTop: 16 }}>
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              style={{
                fontFamily: FONT_BODY,
                fontSize: 13,
                color: BRAND,
                background: '#F8F8F7',
                border: `1px solid ${BRAND}`,
                borderRadius: 6,
                padding: '8px 18px',
                cursor: saving ? 'not-allowed' : 'pointer',
                opacity: saving ? 0.6 : 1,
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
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
                cursor: saving ? 'progress' : 'pointer',
                opacity: saving ? 0.7 : 1,
              }}
            >
              {saving && <Edit3 className="animate-spin" style={{ width: 14, height: 14 }} />}
              {saving ? 'Saving…' : 'Accept & save'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}