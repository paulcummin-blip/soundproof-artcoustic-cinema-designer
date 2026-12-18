/**
 * DesignContextDialog.jsx
 * ------------------------
 * The pre-generation Design Context prompt.
 *
 * It appears only when ADI has one meaningful, unanswered question that existing
 * evidence (saved context, the Client Brief, the Installer's Comments, ADI's own
 * applied recommendations) does not already answer. Otherwise report creation
 * proceeds without it.
 *
 *   One concise question.  One optional answer.
 *   A discreet "Add design notes" disclosure.  Skip | Create Report.
 *
 * Skip continues without writing anything. Create Report saves a typed answer
 * and any notes through the verified save. An empty answer is never recorded as
 * an answer, and "no particular reason" is never recorded on the designer's behalf.
 */
import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { ChevronRight } from 'lucide-react';
import {
  REPORT_FONT_HEADING as FONT_HEADING,
  REPORT_FONT_BODY as FONT_BODY,
} from '@/components/report/typography/reportTypography';

const BRAND = '#213428';
const MUTED = '#625143';
const RULE = '#DCDBD6';

const fieldStyle = {
  width: '100%',
  padding: '8px 10px',
  fontSize: 13,
  fontFamily: FONT_BODY,
  color: '#3E4349',
  background: '#FFFFFF',
  border: `1px solid ${RULE}`,
  borderRadius: 6,
  resize: 'vertical',
  outline: 'none',
};

/** Build the one row the dialogue shows, from the question and any saved answer. */
function buildRow(question, savedItems, draftRows) {
  if (!question) return null;
  const saved = savedItems.find((item) => item.question_id === question.question_id);
  // A saved answer is shown so the designer can confirm or edit it. A saved
  // "no particular reason" is never carried forward as an answer on the designer's behalf.
  const keepsAnswer = saved?.status === 'answered';
  const row = {
    question_id: question.question_id,
    question: question.question,
    area: question.area,
    decision_fingerprint: question.decision_fingerprint,
    status: keepsAnswer ? 'answered' : 'unanswered',
    answer: keepsAnswer ? saved.answer || '' : '',
    needs_reconfirmation: saved?.needs_reconfirmation === true,
  };
  const draft = Array.isArray(draftRows)
    ? draftRows.find((item) => item.question_id === row.question_id
      && item.decision_fingerprint === row.decision_fingerprint)
    : null;
  return draft ? { ...row, status: draft.status === 'answered' ? 'answered' : 'unanswered', answer: draft.answer || '' } : row;
}

export default function DesignContextDialog({
  open = false,
  isDiscovering = false,
  isSaving = false,
  questions = [],
  savedItems = [],
  draftRows = null,
  projectContext = '',
  error = null,
  onProceed = null,
  onSkip = null,
  onCancel = null,
}) {
  const [row, setRow] = React.useState(null);
  const [notes, setNotes] = React.useState('');
  const [notesOpen, setNotesOpen] = React.useState(false);

  // Notes are synced from the saved value when the dialogue opens. Existing notes
  // keep the field open so they are never hidden from the designer.
  React.useEffect(() => {
    if (!open) return;
    const saved = typeof projectContext === 'string' ? projectContext : '';
    setNotes(saved);
    setNotesOpen(saved.trim().length > 0);
  }, [open, projectContext]);

  React.useEffect(() => {
    if (!open) return;
    setRow(buildRow(questions[0], savedItems, draftRows));
  }, [open, questions, savedItems, draftRows]);

  const handleAnswer = React.useCallback((value) => {
    setRow((prev) => (prev ? { ...prev, answer: value, status: value.trim() ? 'answered' : 'unanswered' } : prev));
  }, []);

  const handleCreate = React.useCallback(() => {
    if (typeof onProceed === 'function') onProceed(row ? [row] : [], notes);
  }, [row, notes, onProceed]);

  const handleSkip = React.useCallback(() => {
    if (typeof onSkip === 'function') onSkip();
  }, [onSkip]);

  const loadFailed = !row && !isDiscovering && !!error;
  const busy = isSaving || isDiscovering;
  const friendlyError = error
    ? (/request failed with status code|network error|failed to fetch|timeout|axioserror/i.test(String(error))
      ? 'We couldn’t confirm your answers were saved.' : error)
    : null;

  return (
    <Dialog open={open} onOpenChange={(openState) => { if (!openState && !isSaving && typeof onCancel === 'function') onCancel(); }}>
      <DialogContent style={{ maxWidth: 520, fontFamily: FONT_BODY }}>
        <DialogHeader>
          <DialogTitle style={{ fontFamily: FONT_HEADING, color: BRAND, fontWeight: 300 }}>
            Design Context
          </DialogTitle>
          <DialogDescription className="sr-only">
            An optional question about this design before the report is created.
          </DialogDescription>
        </DialogHeader>

        {isDiscovering && (
          <div style={{ padding: '20px 0', color: MUTED, fontFamily: FONT_BODY, fontSize: 13 }}>
            Reviewing the design...
          </div>
        )}

        {row && !isDiscovering && (
          <fieldset disabled={isSaving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <label
              htmlFor="design-context-answer"
              style={{ display: 'block', fontSize: 14, lineHeight: 1.5, color: BRAND, fontFamily: FONT_BODY }}
            >
              {row.question}
            </label>
            {row.needs_reconfirmation && (
              <div style={{ fontSize: 11.5, color: '#C77F0E', fontFamily: FONT_BODY, marginTop: 4 }}>
                The design has changed since this was last answered.
              </div>
            )}
            <textarea
              id="design-context-answer"
              value={row.answer}
              onChange={(e) => handleAnswer(e.target.value)}
              placeholder="Optional"
              rows={3}
              style={{ ...fieldStyle, marginTop: 10, minHeight: 64 }}
            />

            <button
              type="button"
              onClick={() => setNotesOpen((v) => !v)}
              aria-expanded={notesOpen}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                marginTop: 12,
                padding: 0,
                fontSize: 12,
                fontFamily: FONT_BODY,
                color: MUTED,
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <ChevronRight style={{ width: 13, height: 13, transform: notesOpen ? 'rotate(90deg)' : 'none', transition: 'transform 120ms' }} />
              Add design notes
            </button>
            {notesOpen && (
              <textarea
                aria-label="Design notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional"
                rows={3}
                style={{ ...fieldStyle, marginTop: 8, minHeight: 64 }}
              />
            )}
          </fieldset>
        )}

        {friendlyError && (
          <p role="alert" style={{ color: '#8B4A2B', fontSize: 13, margin: 0 }}>{friendlyError}</p>
        )}

        <DialogFooter style={{ marginTop: 8 }}>
          {loadFailed ? (
            <button
              type="button"
              onClick={onCancel}
              style={{ fontFamily: FONT_BODY, fontSize: 13, color: BRAND, background: 'transparent', border: `1px solid ${RULE}`, borderRadius: 6, padding: '8px 18px', cursor: 'pointer' }}
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSkip}
              disabled={busy}
              style={{
                fontFamily: FONT_BODY,
                fontSize: 13,
                color: BRAND,
                background: 'transparent',
                border: `1px solid ${RULE}`,
                borderRadius: 6,
                padding: '8px 18px',
                cursor: busy ? 'not-allowed' : 'pointer',
                opacity: busy ? 0.6 : 1,
              }}
            >
              Skip
            </button>
          )}
          <button
            type="button"
            onClick={handleCreate}
            disabled={busy}
            style={{
              fontFamily: FONT_BODY,
              fontSize: 13,
              color: '#FFFFFF',
              background: BRAND,
              border: `1px solid ${BRAND}`,
              borderRadius: 6,
              padding: '8px 18px',
              cursor: busy ? 'progress' : 'pointer',
              opacity: busy ? 0.7 : 1,
            }}
          >
            {isSaving ? 'Saving...' : error ? 'Try again' : 'Create Report'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}