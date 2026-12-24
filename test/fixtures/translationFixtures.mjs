// ADI-INT-02. Synthetic documents, an in-memory store and a scripted provider. No network,
// no database, no storage. Nothing here belongs to a real project or client.
import { createHash } from 'node:crypto';

export function memoryTable(...rows) {
  const matches = (row, query) => Object.entries(query).every(([key, want]) => (want?.$in ? want.$in.includes(row[key]) : row[key] === want));
  return {
    rows,
    async create(row) {
      const saved = { ...structuredClone(row), id: `r${rows.length + 1}`, created_date: new Date(1.8e12 + rows.length * 1000).toISOString() };
      rows.unshift(saved);
      return structuredClone(saved);
    },
    async filter(query) { return structuredClone(rows.filter((row) => matches(row, query))); },
    async get(id) {
      const row = rows.find((item) => item.id === id);
      if (!row) throw Object.assign(new Error('Not found'), { status: 404 });
      return structuredClone(row);
    },
  };
}

const TEXT = {
  technical: [
    'Technical Report', 'Prepared for Mr Fictional', 'Your cinema at a glance',
    'The room measures 6.25 m by 4.2 m and seats four people. Every seat is predicted to reach Level 3 for RP22 parameter P14 at 114 dBC.',
    'Three [[1]]Spitfire Q8-5[[/1]] loudspeakers stand behind the acoustic screen, and two SUB3-12 subwoofers support the lowest octave.',
    'The Level 4 target is not achieved at the back row.', 'L3', 'P14', '114 dBC', 'Seating position', 'Left surround', 'Continued',
  ],
  proposal: [
    'Client Proposal', 'Cinema for Mr Fictional',
    'We chose four overhead speakers so that films in Dolby Atmos surround every seat with height and movement.',
    'The complete system is £48,500 including installation.', 'Comfortable seating for four', 'Evolve 4-2', 'Next steps',
  ],
};
export const passagesOf = (type) => Object.fromEntries(TEXT[type].map((text, index) => [`s${String(index + 1).padStart(4, '0')}`, text]));

export const GERMAN = {
  'Technical Report': 'Technischer Bericht', 'Prepared for Mr Fictional': 'Erstellt für Mr Fictional', 'Your cinema at a glance': 'Ihr Heimkino im Überblick',
  [TEXT.technical[3]]: 'Der Raum misst 6.25 m mal 4.2 m und bietet vier Personen Platz. Für jeden Sitzplatz wird Level 3 beim RP22-Parameter P14 mit 114 dBC vorhergesagt.',
  [TEXT.technical[4]]: 'Drei [[1]]Spitfire Q8-5[[/1]] Lautsprecher stehen hinter der akustischen Leinwand, und zwei SUB3-12 Subwoofer stützen die tiefste Oktave.',
  [TEXT.technical[5]]: 'Das Ziel Level 4 wird in der hinteren Reihe nicht erreicht.',
  'Seating position': 'Sitzposition', 'Left surround': 'Surround links', Continued: 'Fortsetzung',
  'Client Proposal': 'Kundenangebot', 'Cinema for Mr Fictional': 'Heimkino für Mr Fictional',
  [TEXT.proposal[2]]: 'Wir haben vier Deckenlautsprecher gewählt, damit Filme in Dolby Atmos jeden Sitzplatz mit Höhe und Bewegung umgeben.',
  [TEXT.proposal[3]]: 'Das vollständige System kostet £48,500 einschließlich Installation.',
  'Comfortable seating for four': 'Bequeme Plätze für vier', 'Next steps': 'Nächste Schritte',
};
export const TERMS = { subwoofer: 'Subwoofer', loudspeaker: 'Lautsprecher', 'overhead speaker': 'Deckenlautsprecher', 'seating position': 'Sitzposition' };

/** The premium writer's shape: a function carrying its identity and call evidence. */
export function scriptedWriter({ translations = GERMAN, issues = () => [], fail = () => false } = {}) {
  const requests = [];
  const make = () => {
    const write = async ({ prompt, response_json_schema }) => {
      const kind = response_json_schema.properties.translations ? 'translate' : 'review';
      const items = JSON.parse(prompt.slice(prompt.lastIndexOf('PASSAGES\n') + 9));
      requests.push({ kind, items, prompt });
      write.calls.push({ failure: null });
      if (fail(kind, requests)) throw new Error('Document translator unavailable (timeout).');
      if (kind === 'review') return { issues: issues(items, requests) };
      return { translations: items.map((item) => ({ id: item.id, text: typeof translations === 'function' ? translations(item) : translations[item.english] })) };
    };
    write.identity = { provider: 'scripted', model: 'none' };
    write.calls = [];
    return write;
  };
  return { requests, make };
}

const fingerprint = createHash('sha256').update('fixture').digest('hex');
export function world() {
  const intent = { status: 'accepted', text: `${TEXT.technical[3]} ${TEXT.technical[4].replace(/\[\[[^\]]*\]\]/g, '')} ${TEXT.technical[5]}`, evidence_fingerprints: { engineeringFingerprint: fingerprint } };
  const own = { account_id: 'dealer-a', client_name: 'Mr Fictional' };
  const caller = {
    Project: memoryTable({ id: 'project-a', name: 'Fictional House', ...own }, { id: 'project-shared', name: 'Shared', ...own, controlled_save: true }),
    ProjectVersion: memoryTable({ id: 'version-a', project_id: 'project-a', version_name: 'One', published_fingerprint: fingerprint }),
    ReportSnapshot: memoryTable({ id: 'report-a', project_id: 'project-a', version_id: 'version-a', report_type: 'project', source_fingerprints: { engineeringFingerprint: fingerprint }, payload: { design_intent: intent } }),
    Proposal: memoryTable({ id: 'proposal-a', project_id: 'project-a', version_id: 'version-a', account_id: 'dealer-a' }),
  };
  const layer = {
    document_revision: 'd1', approval: { all_approved: true },
    document_validation: { valid: true, image_revision: 'i1', document_sections: [{ section_type: 'spatial_resolution', title: 'Sound', body: `<p>${TEXT.proposal[2]}</p><p>${TEXT.proposal[3]}</p>`, order_index: 1 }] },
  };
  return {
    caller, layer, store: { AdiTranslationRevision: memoryTable(), AdiTerminologyRevision: memoryTable({ locale: 'de', revision: 'g1', terms: TERMS }) },
    dealer: { allowed: true, capabilities: { soundProof: true }, account: { id: 'dealer-a' } },
    stranger: { allowed: true, capabilities: { soundProof: true }, account: { id: 'dealer-b' } },
    admin: { allowed: true, isMasterAdmin: true, capabilities: { soundProof: true }, user: { id: 'admin' } },
  };
}