/**
 * ADI-INT-02 PROOF ONLY. The real review screen over a synthetic proposal, with its server
 * answers scripted in memory. The server's own rules are proven by the offline test suite.
 * Drives the screen by its visible buttons, up to the step named in ?step=.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { base44 } from '@/api/base44Client';
import { AuthProvider } from '@/lib/AuthContext';
import TranslationDialog from '@/components/documentTranslation/TranslationDialog';

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

export async function showReviewScreen({ step, lengthen, report }) {
  let sections = null, status = null, problems = {};
  const asked = [];
  base44.functions.invoke = async (name, body) => {
    if (name === 'adiInternational') return { data: { effective: { proposal: 'de' } } };
    if (name !== 'documentTranslation') throw new Error('Blocked in the proof.');
    asked.push(body.action);
    await wait(150);
    const ids = Object.keys(body.passages || {});
    if (body.action === 'languages') return { data: { languages: { de: 'German', fr: 'French' } } };
    if (body.action === 'assemble') {
      sections = Object.fromEntries(ids.map((id) => [id, lengthen(body.passages[id])]));
      status = 'draft';
      problems = { [ids[5]]: ['Missing or changed: 108dBC.'] };
    }
    if (body.action === 'edit') { sections = { ...sections, ...body.changes }; problems = {}; }
    if (body.action === 'approve') status = 'approved';
    if (body.action === 'export') return { data: { revision_id: 'r', master_revision: 'm', locale: 'de', english: body.passages, sections } };
    return { data: { terminology_approved: true, batches: 2, pending: status ? [] : [0, 1], history: status ? [{ id: 'r', status, created_date: '2026-01-01T10:00:00Z', actor_name: 'Test Person', current_english: true }] : [],
      current: status && { id: 'r', status, sections, problems, terminology_changed: false } } };
  };
  const host = document.createElement('div');
  document.body.append(host);
  createRoot(host).render(
    <AuthProvider>
      <TranslationDialog onClose={() => report('Closed', true)} document={{ type: 'proposal', projectId: 'proof', proposalId: 'proof', filename: async () => 'Fictional House', accountId: 'dealer-a', resolveSource: async () => ({ versionId: 'version-a', selectedVersionIds: ['version-a'], sourceRecordId: 'proof', sourceFingerprints: { engineeringFingerprint: 'proof' }, sourceStatusAtExport: 'current' }) }} />
    </AuthProvider>,
  );
  const button = async (label) => {
    for (let tries = 0; tries < 300; tries += 1) {
      const found = [...document.querySelectorAll('[role=dialog] button, [role=dialog] a')].find((item) => item.textContent.trim() === label && !item.disabled);
      if (found) return found;
      await wait(100);
    }
    throw new Error(`No “${label}” button. ${document.querySelector('[role=dialog] [role=alert]')?.textContent || ''}`);
  };
  const translate = await button('Translate into German');
  if (step === '1') return;
  translate.click();
  await button('Needs attention (1)');
  if (step === '2') return;
  const field = document.querySelector('[role=dialog] textarea');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, `${field.value} 108 dBC`);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  (await button('Save edits')).click();
  (await button('Approve translation')).click();
  (await button('Create German PDF')).click();
  await button('Open PDF');
  if (step === '3') return;
  // An in-memory file and record: the real save path, with no storage behind it.
  const stored = { files: new Map(), rows: [] };
  base44.integrations = { Core: {
    UploadPrivateFile: async ({ file }) => { const uri = `memory/${stored.files.size}`; stored.files.set(uri, file); return { file_uri: uri }; },
    CreateFileSignedUrl: async ({ file_uri }) => ({ signed_url: URL.createObjectURL(stored.files.get(file_uri)) }),
  } };
  const table = { get: async () => ({ id: 'proof', account_id: 'dealer-a' }), filter: async () => [] };
  base44.entities = { Project: table, ProjectAssetExport: {
    filter: async (query) => stored.rows.filter((row) => Object.entries(query).every(([key, value]) => row[key] === value)),
    create: async (row) => { const saved = { ...row, id: 'asset' }; stored.rows.push(saved); return saved; },
  } };
  (await button('Save to Project Library')).click();
  for (let tries = 0; tries < 200 && !/Saved to Project Library/.test(document.querySelector('[role=dialog]').textContent) && !document.querySelector('[role=dialog] [role=alert]'); tries += 1) await wait(100);
  const [row] = stored.rows;
  const result = document.createElement('pre');
  result.style.cssText = 'position:fixed;inset:0;z-index:99;background:white;padding:24px;font-size:13px;white-space:pre-wrap;pointer-events:none';
  result.textContent = [
    `${/Saved to Project Library/.test(document.querySelector('[role=dialog]').textContent) ? 'PASS' : 'FAIL'} saved ${document.querySelector('[role=dialog] [role=alert]')?.textContent || ''}`,
    `${asked.join() === 'languages,open,translate,translate,assemble,edit,approve,export,export' ? 'PASS' : 'FAIL'} requests: ${asked.join(', ')}`,
    `${stored.files.size === 1 && stored.rows.length === 1 ? 'PASS' : 'FAIL'} one private file, one record`,
    `App requests blocked: ${JSON.stringify(window.blockedRequests.map((url) => url.replace(/^https?:\/\/[^/]+/, '').slice(0, 90)))}`,
    JSON.stringify(row, null, 2),
  ].join('\n');
  document.body.append(result);
}