// Document creation readiness: the Technical Report / Speaker Design buttons are enabled only for
// a complete installed 5.1-or-greater system with complete, current engineering evidence.
// Run: node --import ./test/_alias-register.mjs --test test/document-creation-readiness.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const { resolveMinimumSystem } = await import('@/components/documentWorkflow/minimumSystemCompleteness');
const { resolveDocumentCreation, CREATION_STATUS } = await import('@/components/documentWorkflow/documentCreationReadiness');
const { deriveReportReadiness, REPORT_STATE } = await import('@/components/report/reportReadinessAuthority');

const spk = (role, model = 'M1', x = 1, y = 1) => ({ role, model, position: { x, y } });
const room = { widthM: 4.5, lengthM: 6, heightM: 2.4 };
const seats = [{ id: 's1', x: 2, y: 3 }];
const sub = { id: 'sub1', model: 'SUB2-12', enabled: true };

const system = (over = {}) => resolveMinimumSystem({
  placedSpeakers: [spk('FL'), spk('FC'), spk('FR'), spk('SL'), spk('SR')],
  subwooferInstances: [sub],
  roomDims: room,
  seatingPositions: seats,
  ...over,
});

test('empty room is incomplete', () => {
  assert.equal(system({ placedSpeakers: [], subwooferInstances: [] }).complete, false);
});

test('a selected layout with no installed models is incomplete', () => {
  const placeholders = ['FL', 'FC', 'FR', 'SL', 'SR'].map((r) => spk(r, 'off'));
  assert.equal(system({ placedSpeakers: placeholders }).complete, false);
  assert.equal(system({ placedSpeakers: ['FL', 'FC', 'FR', 'SL', 'SR'].map((r) => spk(r, '')) }).hasLcr, false);
});

test('LCR only is incomplete', () => {
  const s = system({ placedSpeakers: [spk('FL'), spk('FC'), spk('FR')], subwooferInstances: [] });
  assert.equal(s.complete, false);
  assert.equal(s.hasSurrounds, false);
});

test('LCR and surrounds without a subwoofer is incomplete', () => {
  const s = system({ subwooferInstances: [] });
  assert.equal(s.hasSubwoofer, false);
  assert.equal(s.complete, false);
  assert.equal(system({ subwooferInstances: [{ model: 'SUB2-12', enabled: false }] }).complete, false);
  assert.equal(system({ subwooferInstances: [{ model: 'off', enabled: true }] }).complete, false);
});

test('one surround is not a pair', () => {
  assert.equal(system({ placedSpeakers: [spk('FL'), spk('FC'), spk('FR'), spk('SL')] }).complete, false);
});

test('complete 5.1 is complete; Atmos speakers are not required', () => {
  assert.equal(system().complete, true);
});

test('Atmos system is complete; rear pair and aliases are accepted', () => {
  const atmos = [spk('FL'), spk('FC'), spk('FR'), spk('LS'), spk('RS'), spk('SBL'), spk('SBR'), spk('TFL'), spk('TFR')];
  assert.equal(system({ placedSpeakers: atmos }).complete, true);
  assert.equal(system({ placedSpeakers: [spk('FL'), spk('FC'), spk('FR'), spk('SBL'), spk('SBR')] }).complete, true);
});

test('dual centre pair and integrated LCR satisfy the front stage', () => {
  const dual = [spk('FL'), spk('FCL'), spk('FCR'), spk('FR'), spk('SL'), spk('SR')];
  assert.equal(system({ placedSpeakers: dual }).hasLcr, true);
});

test('room and seating are required', () => {
  assert.equal(system({ roomDims: { widthM: 0, lengthM: 6, heightM: 2.4 } }).complete, false);
  assert.equal(system({ seatingPositions: [] }).complete, false);
});

const readyReadiness = deriveReportReadiness({
  roomDims: room,
  placedSpeakers: [spk('FL')],
  engineeringSummary: { ok: true },
  bassPerformance: { ok: true },
  assessment: { reportComplete: true },
  pricingStatus: 'ok',
});

test('incomplete system disables creation with the design hint', () => {
  const r = resolveDocumentCreation({ systemComplete: false, readiness: { ...readyReadiness, loading: false } });
  assert.equal(r.canCreate, false);
  assert.equal(r.status, CREATION_STATUS.INCOMPLETE);
  assert.match(r.message, /Complete your system design/);
});

test('assessment still calculating or loading disables creation', () => {
  assert.equal(resolveDocumentCreation({ systemComplete: true, readiness: { state: REPORT_STATE.PREPARING, missing: [] } }).canCreate, false);
  assert.equal(resolveDocumentCreation({ systemComplete: true, readiness: { ...readyReadiness, loading: true } }).status, CREATION_STATUS.CALCULATING);
  assert.equal(resolveDocumentCreation({ systemComplete: true, readiness: null }).canCreate, false);
});

test('incomplete or outdated evidence disables creation for a complete system', () => {
  const notReady = deriveReportReadiness({
    roomDims: room,
    placedSpeakers: [spk('FL')],
    assessment: { reportComplete: false, status: 'stale_pointer', reason: 'Saved publication stale' },
  });
  const r = resolveDocumentCreation({ systemComplete: true, readiness: { ...notReady, loading: false } });
  assert.equal(notReady.state, REPORT_STATE.NOT_READY);
  assert.equal(r.canCreate, false);
  assert.equal(r.status, CREATION_STATUS.BLOCKED);
});

test('complete system with complete, current evidence enables creation', () => {
  const r = resolveDocumentCreation({ systemComplete: true, readiness: { ...readyReadiness, loading: false } });
  assert.equal(readyReadiness.state, REPORT_STATE.READY);
  assert.equal(r.canCreate, true);
  assert.equal(r.message, null);
});

test('lower RP22 performance does not affect readiness: only completeness and currency are read', () => {
  const lowPerformance = deriveReportReadiness({
    roomDims: room,
    placedSpeakers: [spk('FL')],
    engineeringSummary: { overallLevel: 'L1', failedParameters: [3, 12] },
    bassPerformance: { level: 'L1' },
    assessment: { reportComplete: true },
    pricingStatus: 'ok',
  });
  assert.equal(resolveDocumentCreation({ systemComplete: true, readiness: { ...lowPerformance, loading: false } }).canCreate, true);
});

test('unpriced products give a pricing message, not an assessment list', () => {
  const unpriced = deriveReportReadiness({
    roomDims: room,
    placedSpeakers: [spk('FL')],
    engineeringSummary: {},
    bassPerformance: {},
    assessment: { reportComplete: true },
    pricingStatus: 'incomplete',
  });
  const r = resolveDocumentCreation({ systemComplete: true, readiness: { ...unpriced, loading: false } });
  assert.equal(r.canCreate, false);
  assert.match(r.message, /pricing/i);
});

test('an enabled decision always corresponds to the report page initial READY state', () => {
  // The decision is READY only when deriveReportReadiness itself is READY, so the report
  // page (which validates with the same function) cannot reject it at its initial check.
  for (const state of Object.values(REPORT_STATE)) {
    const r = resolveDocumentCreation({ systemComplete: true, readiness: { state, missing: [], loading: false } });
    assert.equal(r.canCreate, state === REPORT_STATE.READY);
  }
});