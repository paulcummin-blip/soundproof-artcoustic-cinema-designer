/**
 * Durable engineering publication identity.
 * Pure: no SDK, no database, no writes, no engine run.
 *
 * Two consecutive unchanged hosted opens produced different publication keys
 * because the key also hashes derived placed-speaker coordinates (sub-millimetre
 * drift) and a projector value. The durable inputs / report-facts identities
 * stamped into the publication provenance must be unaffected by that drift, and
 * must still move for every genuine change.
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  computeEngineeringInputsFingerprint,
  computeReportFactsFingerprint,
  reportFactsHydrated,
} from '../components/engineering/engineeringIdentity.js';
import { computeEngineeringFingerprint } from '../components/proposal/engineeringAuthority/engineeringFingerprint.js';
import {
  decideAutoPublication, AUTO_PUBLICATION_REASON as R,
} from '../components/engineering/autoPublicationDecision.js';

const P = 'proj1';
const V = 'ver1';
const VERSIONS = { engineVersion: 'e1', rp22Version: '21', algorithmVersion: '34', instanceAuthorityVersion: 4, summarySchemaVersion: 2 };
const BASS = 'cal:v8:c89d5c4f3801f539';

const baseState = () => ({
  name: 'Cinema', clientName: 'Client', projectReference: 'REF-1', versionName: 'Current Design',
  roomDims: { widthM: 4.2, lengthM: 7.1, heightM: 2.6 },
  seatingPositions: [{ id: 's1', x: 2.1, y: 4.2, row: 1, earHeightM: 1.1 }],
  subwooferInstances: [{ id: 'sub1', model: 'SUB3-12', enabled: true, position: { x: 0.3, y: 0.3 }, bottomHeightM: 0 }],
  screen: { visibleWidthInches: 120, aspectRatio: '16:9', manualMode: false, heightFromFloorM: 0.5, mountMode: 'baffle' },
  dolbyLayout: '7.1.4', viewingPriority: 'balanced',
  priceMode: 'incVat', showPrices: true, difficultyMultiplier: 1, manualExtras: [],
  roomElements: [{ id: 'p1', type: 'projector', y_lens_m: 5.64 }],
  placedSpeakers: [{ role: 'LW', model: 'M', position: { x: 0, y: 0.11960147758655108, z: 1 } }],
});
const price = (over = {}) => ({ baseTotal: 1000, finalTotal: 1200, difficultyMultiplier: 1, priceMode: 'incVat', currency: 'GBP', priceListAvailable: true, priceMapLoading: false, breakdown: [{ model: 'M', qty: 2, total: 400 }], ...over });
const inputs = (s) => computeEngineeringInputsFingerprint(s, { ...VERSIONS, publicationContractVersion: 9, bassFingerprint: BASS });
const facts = (s, p = price()) => computeReportFactsFingerprint(s, p);

const stampedPublication = (s, p = price()) => ({
  engineering_fingerprint: 'eng:v1:9ec8d967f3d0ff31',
  report_snapshot: { report_project: { project_id: P, version_id: V } },
  provenance: { bass_fingerprint: BASS, engineering_inputs_fingerprint: inputs(s), report_facts_fingerprint: facts(s, p) },
});
const read = (publication) => ({
  readState: 'success', status: publication ? 'published' : 'not_calculated',
  acknowledgement: publication ? { durably_published: true, complete: true } : null,
  version: { id: V, published_fingerprint: publication?.engineering_fingerprint || null },
  publication,
});
const decide = (publication, s, { p = price(), bass = BASS, explicit = false, hydrated = true, saved } = {}) => decideAutoPublication({
  saved: saved || read(publication), projectId: P, versionId: V, explicit, isLegacy: () => false,
  current: { inputsFingerprint: inputs(s), reportFactsFingerprint: facts(s, p), bassFingerprint: bass, hydrated },
});

test('placement drift moves the publication key but not the durable identities', () => {
  const a = baseState();
  const b = baseState();
  b.placedSpeakers[0].position.y = 0.11947143779747081;
  const key = (s) => computeEngineeringFingerprint(s, { ...VERSIONS, publicationContractVersion: 9, bassFingerprint: BASS });
  // ADI-ARCH-01 Blocker 1 fix: the publication key no longer drifts on derived
  // placed-speaker position noise. The fingerprint binds to authoritative saved
  // overrides (positionSource === 'user') only; this speaker has no override, so
  // its recomputed position is excluded from the key.
  assert.equal(key(a), key(b), 'the full key no longer drifts on placement noise (defect fixed)');
  assert.equal(inputs(a), inputs(b));
  assert.equal(facts(a), facts(b));
});

test('inputs fingerprint ignores report-only facts and equals the existing logic', () => {
  const s = baseState();
  assert.equal(inputs(s), computeEngineeringFingerprint(s, VERSIONS));
});

test('two consecutive unchanged cold opens never publish', () => {
  const prior = stampedPublication(baseState());
  for (let i = 0; i < 2; i += 1) {
    const reopened = baseState();
    reopened.placedSpeakers[0].position.y += 0.0001 * (i + 1);
    const d = decide(prior, reopened);
    assert.equal(d.publish, false);
    assert.equal(d.reason, R.UNCHANGED_REOPEN);
  }
});

test('editing authority acquisition alone does not publish', () => {
  const d = decide(stampedPublication(baseState()), baseState());
  assert.equal(d.publish, false);
});

test('a genuine engineering change publishes', () => {
  const changed = baseState();
  changed.seatingPositions[0].y = 4.6;
  const d = decide(stampedPublication(baseState()), changed);
  assert.equal(d.publish, true);
  assert.equal(d.reason, R.INPUTS_CHANGED);
  const sub = baseState();
  sub.subwooferInstances[0].position.x = 1.2;
  assert.equal(decide(stampedPublication(baseState()), sub).reason, R.INPUTS_CHANGED);
});

test('a changed bass result publishes; an unsettled bass result does not', () => {
  const prior = stampedPublication(baseState());
  assert.equal(decide(prior, baseState(), { bass: BASS + '-new' }).reason, R.BASS_CHANGED);
  assert.equal(decide(prior, baseState(), { bass: null }).publish, false);
});

test('pricing and identity changes refresh the publication', () => {
  const prior = stampedPublication(baseState());
  assert.equal(decide(prior, baseState(), { p: price({ finalTotal: 1300 }) }).reason, R.FACTS_CHANGED);
  const mode = baseState(); mode.priceMode = 'exVat';
  assert.equal(decide(prior, mode).reason, R.FACTS_CHANGED);
  const extras = baseState(); extras.manualExtras = [{ label: 'Cable', price: 50 }];
  assert.equal(decide(prior, extras).reason, R.FACTS_CHANGED);
  const client = baseState(); client.clientName = 'Other Client';
  assert.equal(decide(prior, client).reason, R.FACTS_CHANGED);
  const ref = baseState(); ref.projectReference = 'REF-2';
  assert.equal(decide(prior, ref).reason, R.FACTS_CHANGED);
  const proj = baseState(); proj.roomElements[0].y_lens_m = 5.46;
  assert.equal(decide(prior, proj).reason, R.FACTS_CHANGED);
});

test('facts that are not fully hydrated are never read as a change', () => {
  const prior = stampedPublication(baseState());
  const early = baseState(); early.clientName = null;
  const d = decide(prior, early, { hydrated: false });
  assert.equal(d.publish, false);
  assert.equal(d.reason, R.FACTS_NOT_HYDRATED);
  assert.equal(reportFactsHydrated({ identityLoaded: false, designState: baseState(), priceData: price() }), false);
  assert.equal(reportFactsHydrated({ identityLoaded: true, designState: baseState(), priceData: price({ priceMapLoading: true }) }), false);
  assert.equal(reportFactsHydrated({ identityLoaded: true, designState: baseState(), priceData: null }), false);
  assert.equal(reportFactsHydrated({ identityLoaded: true, designState: baseState(), priceData: price() }), true);
});

test('an unstamped existing publication permits one verified republication', () => {
  const legacy = stampedPublication(baseState());
  delete legacy.provenance.engineering_inputs_fingerprint;
  delete legacy.provenance.report_facts_fingerprint;
  assert.equal(decide(legacy, baseState()).reason, R.UNSTAMPED_PRIOR);
  // After that republication the stamped publication is reused.
  const stamped = stampedPublication(baseState());
  assert.equal(decide(stamped, baseState()).reason, R.UNCHANGED_REOPEN);
});

test('first publication, unverified pointer and failed reads', () => {
  assert.equal(decide(null, baseState(), { saved: read(null) }).reason, R.NO_VERIFIED_PRIOR);
  const wrongPointer = read(stampedPublication(baseState()));
  wrongPointer.version.published_fingerprint = 'eng:v1:other';
  assert.equal(decide(null, baseState(), { saved: wrongPointer }).reason, R.NO_VERIFIED_PRIOR);
  const failed = decide(null, baseState(), { saved: { readState: 'failed', status: 'read_failed', publication: null } });
  assert.equal(failed.publish, false);
  assert.equal(failed.reason, R.READ_NOT_VERIFIED);
});

test('an explicit request publishes over a verified publication', () => {
  assert.equal(decide(stampedPublication(baseState()), baseState(), { explicit: true }).reason, R.EXPLICIT);
});

test('no browser-local publication intent remains', async () => {
  const fs = await import('node:fs');
  assert.equal(fs.existsSync('src/components/engineering/engineeringPublicationIntentStore.js'), false);
  for (const f of [
    'src/components/state/conditionalDesignSave.js',
    'src/components/state/sharedProjectSave.js',
    'src/components/room/bass/durableBassWrite.js',
    'src/components/proposal/engineeringAuthority/useEngineeringPublicationEffect.js',
  ]) assert.equal(/PublicationIntent/.test(fs.readFileSync(f, 'utf8')), false, f);
});