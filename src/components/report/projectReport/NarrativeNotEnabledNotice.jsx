import React from 'react';

const FONT_BODY = 'Didact Gothic, Century Gothic, sans-serif';

/**
 * NarrativeNotEnabledNotice
 * -------------------------
 * Screen-only disclosure shown on the Project Summary when the Astra narrative is
 * not enabled for the signed-in login. The report uses its own deterministic design
 * summary instead, and says so. Never printed, so the issued PDF stays client-ready.
 */
export default function NarrativeNotEnabledNotice({ onRetry = null }) {
  return (
    <div
      role="status"
      style={{
        marginTop: 16,
        padding: '12px 16px',
        background: '#FFFFFF',
        border: '1px solid #C1B6AD',
        borderLeft: '4px solid #625143',
        borderRadius: 8,
        fontFamily: FONT_BODY,
      }}
    >
      <div style={{ fontSize: 13, fontWeight: 700, color: '#213428' }}>
        ADI narrative not included
      </div>
      <div style={{ fontSize: 12.5, color: '#625143', marginTop: 4, lineHeight: 1.5 }}>
        The ADI writer is not enabled for this login, so no narrative was requested. This report uses
        its standard design summary, written from the saved design. The report is complete and can be exported.
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          style={{
            marginTop: 10,
            fontFamily: FONT_BODY,
            fontSize: 12,
            color: '#213428',
            background: 'transparent',
            border: '1px solid #213428',
            borderRadius: 6,
            padding: '5px 14px',
            cursor: 'pointer',
          }}
        >
          Try ADI narrative again
        </button>
      )}
    </div>
  );
}