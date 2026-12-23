import React, { useState } from 'react';

const BORDER = '#DCDBD6';
const GREEN = '#213428';
const SUBTEXT = '#3E4349';

/** `classifications` comes from the backend policy, so the interface can only
 *  ever offer the classifications the server will accept. */
export default function GuardianReviewForm({ assessmentId, existing, classifications, busy, onSubmit }) {
  const [classification, setClassification] = useState(existing?.classification || '');
  const [comment, setComment] = useState('');
  const [cause, setCause] = useState('');

  const submit = async () => {
    if (!classification) return;
    const ok = await onSubmit({ assessment_id: assessmentId, classification, comment, established_cause: cause });
    if (ok) { setComment(''); setCause(''); }
  };

  return (
    <div style={{ borderTop: `1px solid ${BORDER}`, marginTop: 12, paddingTop: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: '#737373', marginBottom: 8 }}>
        {existing ? 'Record a further review' : 'Administrator review'}
      </div>
      <p style={{ margin: '0 0 8px', fontSize: 12, color: SUBTEXT, lineHeight: 1.5 }}>
        A review is an appended event. It never changes Guardian's finding, its rules or its permissions.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        {(classifications || []).map((option) => (
          <button
            key={option.key}
            type="button"
            onClick={() => setClassification(option.key)}
            aria-pressed={classification === option.key}
            style={{
              padding: '5px 11px', fontSize: 12, fontWeight: 600, borderRadius: 999, fontFamily: 'inherit',
              border: `1px solid ${classification === option.key ? GREEN : BORDER}`,
              background: classification === option.key ? GREEN : '#FFFFFF',
              color: classification === option.key ? '#FFFFFF' : SUBTEXT, cursor: 'pointer',
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        placeholder="Optional comment on this assessment"
        aria-label="Review comment"
        style={{ width: '100%', minHeight: 54, padding: 9, fontSize: 12, border: `1px solid ${BORDER}`, borderRadius: 8, fontFamily: 'inherit', color: GREEN, resize: 'vertical' }}
      />
      <textarea
        value={cause}
        onChange={(event) => setCause(event.target.value)}
        placeholder="Independently established cause, where known"
        aria-label="Established cause"
        style={{ width: '100%', minHeight: 44, marginTop: 6, padding: 9, fontSize: 12, border: `1px solid ${BORDER}`, borderRadius: 8, fontFamily: 'inherit', color: GREEN, resize: 'vertical' }}
      />
      <button
        type="button"
        disabled={busy || !classification}
        onClick={submit}
        style={{
          marginTop: 8, padding: '8px 16px', fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
          background: GREEN, color: '#FFFFFF', border: 'none', borderRadius: 8,
          cursor: busy || !classification ? 'default' : 'pointer', opacity: busy || !classification ? 0.5 : 1,
        }}
      >
        Record review
      </button>
    </div>
  );
}