import React from 'react';
import { guardianTime } from './GuardianMonitoringPanel';

const GREEN = '#213428';
const SUBTEXT = '#3E4349';
const EMAIL = { sent: 'Alert email sent', failed: 'Alert email failed', skipped: 'No alert email needed', not_required: 'No alert email needed', pending: 'Alert email pending' };

function Line({ label, children }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 10px', fontSize: 13, lineHeight: 1.6 }}>
      <span style={{ width: 110, flexShrink: 0, color: '#737373' }}>{label}</span>
      <span style={{ flex: '1 1 220px', color: SUBTEXT }}>{children}</span>
    </div>
  );
}

export default function GuardianBriefingItem({ item, onOpen }) {
  const action = item.level === 'action';
  const where = [item.dealer, item.project].filter(Boolean).join(' · ') || 'Dealer not recorded';
  return (
    <li style={{ border: '1px solid #DCDBD6', borderRadius: 10, padding: '14px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 15, color: GREEN, flex: '1 1 260px' }}>{item.what}</strong>
        <span style={{ fontSize: 12, fontWeight: 700, color: action ? '#B23A3A' : '#7A4E12' }}>{action ? 'Needs attention' : 'Worth reviewing'}</span>
      </div>
      <p style={{ margin: '2px 0 8px', fontSize: 13, color: SUBTEXT }}>{where} · {guardianTime(item.at)}</p>
      <Line label="Dealer impact">{item.impact}</Line>
      <Line label="Recovery">{item.recovery}</Line>
      <Line label="Recurring">{item.recurrence}</Line>
      <Line label="Likely cause">{item.cause || 'Not established.'}</Line>
      {item.uncertain && <Line label="Uncertain">{item.uncertain}</Line>}
      <Line label="Next step">{item.next}</Line>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginTop: 10, fontSize: 12, color: '#737373' }}>
        {item.incident_id && (
          <button type="button" onClick={() => onOpen(item)} style={{ padding: '8px 14px', fontSize: 13, fontWeight: 600, background: '#FFFFFF', color: GREEN, border: `1px solid ${GREEN}`, borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit' }}>
            View original evidence
          </button>
        )}
        <span>{[item.reference, EMAIL[item.email]].filter(Boolean).join(' · ')}</span>
      </div>
    </li>
  );
}