import React from 'react';

const BORDER = '#DCDBD6';
const GREEN = '#213428';
const SUBTEXT = '#3E4349';

function List({ title, rows, permitted }) {
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: permitted ? GREEN : '#B23A3A', marginBottom: 8 }}>
        {title}
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {(rows || []).map((row) => (
          <li key={row.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, color: SUBTEXT, lineHeight: 1.45 }}>
            <span>{row.label}</span>
            <span style={{ flexShrink: 0, fontWeight: 700, color: permitted ? GREEN : '#B23A3A' }}>
              {permitted ? 'Permitted' : 'Prohibited'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Informational only. Every line is generated from the enforced policy, and
 *  there is no control here that could grant a prohibited operation. */
export default function GuardianPermissions({ status }) {
  if (!status) return null;
  return (
    <section style={{ background: '#FFFFFF', border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20, marginBottom: 16 }}>
      <h2 style={{ margin: 0, fontSize: 17, color: GREEN }}>Guardian permissions</h2>
      <p style={{ margin: '4px 0 14px', fontSize: 13, color: SUBTEXT, maxWidth: 720 }}>
        This summary describes the capability policy that is actually enforced, not a set of preferences. Guardian has no tools, no generic database access and no execution route, so a prohibited operation cannot be enabled from here.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
        <List title="Permitted" rows={status.permitted} permitted />
        <List title="Prohibited" rows={status.prohibited} permitted={false} />
      </div>
    </section>
  );
}