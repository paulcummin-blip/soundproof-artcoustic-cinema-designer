/**
 * ADI-ARCH-01 publication identity — independent-verification release blockers.
 * Pure: no SDK, no database, no writes, no engine run. Covers the three
 * blockers raised against candidate 26e950cc973cd7dd8115d9e018a314f2c53b3ce5:
 *
 *  (1) A genuine persisted speaker move (positionSource === 'user') changes the
 *      engineering inputs fingerprint and the publication key; 1 mm of derived
 *      placement drift (positionSource !== 'user') does not. Projector geometry
 *      is represented in the report facts fingerprint.
 *  (2) The same-key compatibility write: an unstamped legacy key is stamped once;
 *      a pricing/identity/projector-only change freezes new report facts using
 *      existing bass evidence; a change that would touch immutable acoustic
 *      authority is refused (authority_conflict), forcing a new fingerprint.
 *  (3) decideAutoPublication fails closed on incomplete hydration, missing
 *      engineering inputs and an ambiguous verified-but-unverified prior; a
 *      stale pointer still recovers; the exact-key fast path no longer bypasses
 *      stamping (an unstamped exact-match prior falls through to UNSTAMPED_PRIOR).
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  computeEngineeringInputsFingerprint,
  computeReportFactsFingerprint,
  reportFactsHydrated,
} from '../src/components/engineering/engineeringIdentity.js';
import { computeEngineeringFingerprint } from '../src/components/proposal/engineeringAuthority/engineeringFingerprint.js';
import {
  decideAutoPublication, AUTO_PUBLICATION_REASON as R,
} from '../src/components/engineering/autoPublicationDecision.js';
import {
  needsCompatibilityStamp,
  authorityCompatibleReportSnapshot,
  applyCompatibilityStamp,
  classifyCompatibilityWrite,
  verifyCompatibilityReadback,
} from '../base44/shared/engineeringPublicationCompatibility.js';
import {
  findPublication, retainPublications,
} from '../base44/shared/publishedEngineeringRead.js';

const P = 'proj1';
const V = 'ver1';
const VERSIONS = { engineVersion: 'e1', rp22Version: '21', algorithmVersion: '34', instanceAuthorityVersion: 4, summarySchemaVersion: 2 };
const BASS = 'cal:v8:c89d5c4f3801f539';

const baseState = () => ({
  name: 'Cinema', clientName: 'Client', projectReference: 'REF-1', versionName: 'Current Design',
  roomDims: { widthM: 4.2, lengthM: 7.1, heightM: 2.6 },
  roomOrientation: 'length_front', screenWall: 'front',
  seatingPositions: [{ id: 's1', x: 2.1, y: 3.5, z: 1.2, row: 1, priority: 'primary', isPrimary: true, earHeightM: 1.2, platformHeightM: 0 }],
  rowSpacingM: 1.8, seatsPerRowByRow: [3], seatingBlockOffset: 0, mlpBasis: 'middle', linkEarPlatformHeights: true,
  selectedSpeakersByRole: { C: { role: 'C', modelKey: 'MC', manufacturer: 'Artcoustic' } },
  globalSurroundModel: null, sevenBedLayoutType: 'rears', enableFrontWides: false, extraSurroundCount: 0,
  subwooferInstances: [{ id: 'sub1', model: 'SUB3-12', enabled: true, position: { x: 1.2, y: 0.8 }, bottomHeightM: 0, rotationDeg: 0, gainDb: 0, delayMs: 0, polarity: 0 }],
  screen: { visibleWidthInches: 120, aspectRatio: '16:9', mountMode: 'baffle', heightFromFloorM: 0.5, manualMode: false, borderThicknessM: 0.08, speakerClearanceM: 0.02 },
  screenFrontPlaneM: 0.1, lcrAimMode: 'flat',
  rsp: { mode: 'auto_from_screen' }, splConfig: { globalPowerW: 200, radiationMode: 'half_space' }, targetSpl: 85,
  assumedP15Level: 'L2', assumedP21Level: 'L2', acousticTreatment: { enabled: false, abfuserQty: 0 },
  aimFrontWidesAtMLP: false, aimSideSurroundsAtMLP: false, aimRearSurroundsAtMLP: false,
  dolbyLayout: '7.1.4', viewingPriority: 'balanced',
  roomElements: [
    { type: 'door', x_m: 0.5, y_m: 1.0 },
    { type: 'projector', y_lens_m: 5.46, x_lens_m: 2.1, z_lens_m: 2.4, body_depth_m: 0.517 },
  ],
  placedSpeakers: [
    { id: 'fl', role: 'FL', model: 'FL-15', positionSource: 'auto', position: { x: 1.2, y: 0.6, z: 1.6 } },
    { id: 'c', role: 'C', model: 'MC', positionSource: 'user', position: { x: 2.1, y: 0.5, z: 1.4 } },
  ],
  priceMode: 'incVat', showPrices: true, difficultyMultiplier: 1.1, manualExtras: [],
});

const stampedPublication = (state, overrides = {}) => ({
  engineering_fingerprint: computeEngineeringFingerprint(state, { ...VERSIONS, publicationContractVersion: 2, bassFingerprint: BASS }),
  engineering_summary: { viewing: {}, project: { reportCounts: { seatResultsByParameter: {} } }, roomResultsByParameter: {} },
  parameter_index: {},
  report_snapshot: { report_project: { project_id: P, version_id: V, version_name: state.versionName } },
  published_at: '2026-12-07T00:00:00.000Z',
  engine_version: 'e1', rp22_version: '21', algorithm_version: '34',
  publication_contract_version: 2,
  provenance: {
    bass_fingerprint: BASS,
    engineering_inputs_fingerprint: computeEngineeringInputsFingerprint(state, VERSIONS),
    report_facts_fingerprint: computeReportFactsFingerprint(state, { priceMode: 'incVat' }),
    ...overrides,
  },
});

const read = (publication, ack) => ({
  readState: 'success',
  status: publication ? 'published' : 'not_calculated',
  acknowledgement: publication ? (ack || { durably_published: true, complete: true, fingerprint_matches: true }) : null,
  version: { id: V, published_fingerprint: publication?.engineering_fingerprint || null },
  publication: publication || null,
});

const currentIds = (state, priceData) => ({
  inputsFingerprint: computeEngineeringInputsFingerprint(state, VERSIONS),
  reportFactsFingerprint: computeReportFactsFingerprint(state, priceData || { priceMode: 'incVat' }),
  bassFingerprint: BASS,
  hydrated: true,
});

// ── Blocker 1: persisted speaker move vs derived drift ──────────────────────

test('1a. a user speaker move changes the engineering inputs fingerprint and the publication key', () => {
  const before = baseState();
  const after = baseState();
  after.placedSpeakers = before.placedSpeakers.map((s) => (
    s.role === 'C' ? { ...s, position: { x: 2.3, y: 0.5, z: 1.4 } } : s
  ));
  assert.notEqual(computeEngineeringInputsFingerprint(before, VERSIONS), computeEngineeringInputsFingerprint(after, VERSIONS));
  assert.notEqual(computeEngineeringFingerprint(before, { ...VERSIONS, publicationContractVersion: 2, bassFingerprint: BASS }),
    computeEngineeringFingerprint(after, { ...VERSIONS, publicationContractVersion: 2, bassFingerprint: BASS }));
});

test('1b. derived placement drift (auto-positioned speaker) does not move the inputs fingerprint or the key', () => {
  const before = baseState();
  const after = baseState();
  after.placedSpeakers = before.placedSpeakers.map((s) => (
    s.role === 'FL' ? { ...s, position: { x: 1.2001, y: 0.6001, z: 1.6 } } : s
  ));
  assert.equal(computeEngineeringInputsFingerprint(before, VERSIONS), computeEngineeringInputsFingerprint(after, VERSIONS));
  assert.equal(computeEngineeringFingerprint(before, { ...VERSIONS, publicationContractVersion: 2, bassFingerprint: BASS }),
    computeEngineeringFingerprint(after, { ...VERSIONS, publicationContractVersion: 2, bassFingerprint: BASS }));
});

test('1c. a legacy speaker (no positionSource) whose position drifts does not move the fingerprint', () => {
  const before = baseState();
  const after = baseState();
  // Both states: C is a legacy speaker with no positionSource. Only its position
  // differs (recomputed placement). No user override, so excluded from the key.
  before.placedSpeakers = before.placedSpeakers.map((s) => (
    s.role === 'C' ? { ...s, positionSource: undefined, position: { x: 2.1, y: 0.5, z: 1.4 } } : s
  ));
  after.placedSpeakers = after.placedSpeakers.map((s) => (
    s.role === 'C' ? { ...s, positionSource: undefined, position: { x: 2.9, y: 0.5, z: 1.4 } } : s
  ));
  assert.equal(computeEngineeringInputsFingerprint(before, VERSIONS), computeEngineeringInputsFingerprint(after, VERSIONS));
  assert.equal(computeEngineeringFingerprint(before, { ...VERSIONS, publicationContractVersion: 2, bassFingerprint: BASS }),
    computeEngineeringFingerprint(after, { ...VERSIONS, publicationContractVersion: 2, bassFingerprint: BASS }));
});

test('1d. projector geometry is represented in the report facts fingerprint', () => {
  const before = baseState();
  const after = baseState();
  after.roomElements = before.roomElements.map((el) => (
    el.type === 'projector' ? { ...el, y_lens_m: 5.64 } : el
  ));
  assert.notEqual(computeReportFactsFingerprint(before, { priceMode: 'incVat' }),
    computeReportFactsFingerprint(after, { priceMode: 'incVat' }));
});

test('1e. a projector-only change does not move the engineering inputs fingerprint', () => {
  const before = baseState();
  const after = baseState();
  after.roomElements = before.roomElements.map((el) => (
    el.type === 'projector' ? { ...el, y_lens_m: 5.64 } : el
  ));
  assert.equal(computeEngineeringInputsFingerprint(before, VERSIONS), computeEngineeringInputsFingerprint(after, VERSIONS));
});

// ── Blocker 2: same-key compatibility write ──────────────────────────────────

test('2a. an unstamped existing publication needs a compatibility stamp', () => {
  const state = baseState();
  const existing = stampedPublication(state);
  existing.provenance = { bass_fingerprint: BASS };
  const incoming = stampedPublication(state);
  assert.equal(needsCompatibilityStamp(existing, incoming), true);
});

test('2b. a stamped publication with matching stamps needs no compatibility write', () => {
  const state = baseState();
  const existing = stampedPublication(state);
  const incoming = stampedPublication(state);
  assert.equal(needsCompatibilityStamp(existing, incoming), false);
  assert.equal(classifyCompatibilityWrite(existing, incoming).kind, 'none');
});

test('2c. a pricing-only change (same engineering fingerprint) needs a compatibility stamp', () => {
  const state = baseState();
  const existing = stampedPublication(state);
  const after = baseState();
  after.priceMode = 'exVat';
  const incoming = stampedPublication(after);
  assert.equal(existing.engineering_fingerprint, incoming.engineering_fingerprint);
  assert.equal(needsCompatibilityStamp(existing, incoming), true);
});

test('2d. applyCompatibilityStamp refreshes only provenance and report_snapshot, preserving immutable authority', () => {
  const state = baseState();
  const existing = stampedPublication(state);
  existing.provenance = { bass_fingerprint: BASS };
  const after = baseState();
  after.priceMode = 'exVat';
  const incoming = stampedPublication(after);
  const merged = applyCompatibilityStamp(existing, incoming);
  assert.ok(merged);
  assert.equal(merged.engineering_summary, existing.engineering_summary);
  assert.equal(merged.parameter_index, existing.parameter_index);
  assert.equal(merged.engineering_fingerprint, existing.engineering_fingerprint);
  assert.equal(merged.published_at, existing.published_at);
  assert.equal(merged.provenance, incoming.provenance);
  assert.equal(merged.report_snapshot, incoming.report_snapshot);
});

test('2e. a report-only change freezes new facts using existing bass evidence (no acoustic calc)', () => {
  const state = baseState();
  const existing = stampedPublication(state);
  existing.provenance = { bass_fingerprint: BASS };
  const after = baseState();
  after.priceMode = 'exVat';
  after.roomElements = state.roomElements.map((el) => (el.type === 'projector' ? { ...el, y_lens_m: 5.64 } : el));
  const incoming = stampedPublication(after);
  const cls = classifyCompatibilityWrite(existing, incoming);
  assert.equal(cls.kind, 'compatibility');
  assert.equal(cls.publication.engineering_summary, existing.engineering_summary);
  assert.equal(cls.publication.provenance.report_facts_fingerprint, incoming.provenance.report_facts_fingerprint);
});

test('2f. an authority-bound report change (placedSpeakers moved) is refused as authority_conflict', () => {
  const state = baseState();
  const existing = stampedPublication(state);
  existing.report_snapshot = { ...existing.report_snapshot, placedSpeakers: state.placedSpeakers };
  const after = baseState();
  after.placedSpeakers = state.placedSpeakers.map((s) => (
    s.role === 'C' ? { ...s, position: { x: 2.3, y: 0.5, z: 1.4 } } : s
  ));
  const incoming = stampedPublication(after);
  incoming.report_snapshot = { ...incoming.report_snapshot, placedSpeakers: after.placedSpeakers };
  assert.equal(authorityCompatibleReportSnapshot(existing, incoming), false);
  assert.equal(classifyCompatibilityWrite(existing, incoming).kind, 'authority_conflict');
});

test('2g. a compatibility write is idempotent across two cold opens', () => {
  const state = baseState();
  const existing = stampedPublication(state);
  const incoming = stampedPublication(state);
  assert.equal(classifyCompatibilityWrite(existing, incoming).kind, 'none');
  const merged = applyCompatibilityStamp({ ...existing, provenance: { bass_fingerprint: BASS } }, incoming);
  assert.equal(classifyCompatibilityWrite(merged, incoming).kind, 'none');
});

test('2h. the compatibility write lands in the publication map and reads back durably (server persistence simulation)', () => {
  const state = baseState();
  const existing = stampedPublication(state);
  existing.provenance = { bass_fingerprint: BASS }; // unstamped legacy
  const cacheRecord = { engineering_publications: { [existing.engineering_fingerprint]: existing } };
  assert.ok(findPublication(cacheRecord, existing.engineering_fingerprint));
  const after = baseState();
  after.priceMode = 'exVat';
  after.roomElements = state.roomElements.map((el) => (el.type === 'projector' ? { ...el, y_lens_m: 5.64 } : el));
  const incoming = stampedPublication(after);
  const cls = classifyCompatibilityWrite(existing, incoming);
  assert.equal(cls.kind, 'compatibility');
  // Server existing-key branch: replace only this key's entry with the merged
  // publication, then bound the map (current pointer always retained).
  const retained = retainPublications(cacheRecord, existing.engineering_fingerprint);
  const publications = { ...retained.publications, [existing.engineering_fingerprint]: cls.publication };
  const stored = { engineering_publications: publications };
  const readBack = findPublication(stored, existing.engineering_fingerprint);
  assert.ok(readBack, 'the merged publication reads back by the same fingerprint');
  // Immutable acoustic authority preserved.
  assert.equal(readBack.engineering_summary, existing.engineering_summary);
  assert.equal(readBack.engineering_fingerprint, existing.engineering_fingerprint);
  assert.equal(readBack.published_at, existing.published_at);
  // New stamps + report facts frozen.
  assert.equal(readBack.provenance.engineering_inputs_fingerprint, incoming.provenance.engineering_inputs_fingerprint);
  assert.equal(readBack.provenance.report_facts_fingerprint, incoming.provenance.report_facts_fingerprint);
  // A second identical request needs no further write (durably acknowledged once).
  assert.equal(classifyCompatibilityWrite(readBack, incoming).kind, 'none');
});

// ── Blocker 3: fail-closed decideAutoPublication ─────────────────────────────

test('3a. incomplete hydration fails closed, even for an explicit request', () => {
  const state = baseState();
  const saved = read(stampedPublication(state));
  const current = { ...currentIds(state), hydrated: false };
  assert.equal(decideAutoPublication({ saved, projectId: P, versionId: V, explicit: false, current }).publish, false);
  assert.equal(decideAutoPublication({ saved, projectId: P, versionId: V, explicit: false, current }).reason, R.FACTS_NOT_HYDRATED);
  assert.equal(decideAutoPublication({ saved, projectId: P, versionId: V, explicit: true, current }).publish, false);
});

test('3b. missing engineering inputs fails closed', () => {
  const state = baseState();
  const saved = read(stampedPublication(state));
  const current = { ...currentIds(state), inputsFingerprint: null };
  const out = decideAutoPublication({ saved, projectId: P, versionId: V, explicit: false, current });
  assert.equal(out.publish, false);
  assert.equal(out.reason, R.INPUTS_NOT_AVAILABLE);
});

test('3c. an ambiguous verified-but-unverified prior fails closed (not treated as absence)', () => {
  const state = baseState();
  const saved = read(stampedPublication(state), { durably_published: false, complete: false, fingerprint_matches: false });
  const current = currentIds(state);
  const out = decideAutoPublication({ saved, projectId: P, versionId: V, explicit: false, current });
  assert.equal(out.publish, false);
  assert.equal(out.reason, R.PRIOR_UNVERIFIED);
});

test('3d. a stale pointer (publication present, pointer names a different fingerprint) recovers', () => {
  const state = baseState();
  const saved = read(stampedPublication(state));
  saved.version.published_fingerprint = 'eng:v1:other';
  const current = currentIds(state);
  const out = decideAutoPublication({ saved, projectId: P, versionId: V, explicit: false, current });
  assert.equal(out.publish, true);
  assert.equal(out.reason, R.NO_VERIFIED_PRIOR);
});

test('3e. an unstamped exact-match prior requests a publish (fast path no longer bypasses stamping)', () => {
  const state = baseState();
  const pub = stampedPublication(state);
  pub.provenance = { bass_fingerprint: BASS };
  const saved = read(pub);
  const current = currentIds(state);
  const out = decideAutoPublication({ saved, projectId: P, versionId: V, explicit: false, current });
  assert.equal(out.publish, true);
  assert.equal(out.reason, R.UNSTAMPED_PRIOR);
});

test('3f. a fully stamped matching prior is unchanged on reopen', () => {
  const state = baseState();
  const saved = read(stampedPublication(state));
  const current = currentIds(state);
  const out = decideAutoPublication({ saved, projectId: P, versionId: V, explicit: false, current });
  assert.equal(out.publish, false);
  assert.equal(out.reason, R.UNCHANGED_REOPEN);
});

test('3g. a report-facts-only change requests a publish (FACTS_CHANGED), not UNCHANGED', () => {
  const state = baseState();
  const saved = read(stampedPublication(state));
  const after = baseState();
  after.priceMode = 'exVat';
  const current = currentIds(after);
  const out = decideAutoPublication({ saved, projectId: P, versionId: V, explicit: false, current });
  assert.equal(out.publish, true);
  assert.equal(out.reason, R.FACTS_CHANGED);
});

test('3h. a failed durable read fails closed', () => {
  const state = baseState();
  const saved = { readState: 'failed', status: 'read_failed', publication: null, version: null };
  const current = currentIds(state);
  const out = decideAutoPublication({ saved, projectId: P, versionId: V, explicit: false, current });
  assert.equal(out.publish, false);
  assert.equal(out.reason, R.READ_NOT_VERIFIED);
});

test('3i. reportFactsHydrated gates on identity, version name and settled price data', () => {
  const state = baseState();
  assert.equal(reportFactsHydrated({ identityLoaded: true, designState: state, priceData: { priceMode: 'incVat' } }), true);
  assert.equal(reportFactsHydrated({ identityLoaded: false, designState: state, priceData: { priceMode: 'incVat' } }), false);
  assert.equal(reportFactsHydrated({ identityLoaded: true, designState: { ...state, name: 'Untitled Room' }, priceData: { priceMode: 'incVat' } }), false);
  assert.equal(reportFactsHydrated({ identityLoaded: true, designState: state, priceData: { priceMapLoading: true } }), false);
});

// ── Blocker 2 (release): rejected admission boundary + stale readback ───────
// These cover the narrow correction on candidate 4264a2d2: the deterministic
// compatibility classification must run BEFORE any shared admission or cache
// creation, and a same-key compatibility write must read back the EXACT intended
// stamp and report_snapshot — the old publication never proves a fresh write.

test('2r. an authority_conflict classification is deterministic and refuses before any admission', () => {
  // The pre-admission gate is pure: it depends only on existing + incoming and
  // has no side effects. A rejected authority_conflict therefore reaches no
  // shared admission and creates no pending save — the deterministic-purity
  // property is what makes pre-admission gating safe.
  const state = baseState();
  const existing = stampedPublication(state);
  existing.report_snapshot = { ...existing.report_snapshot, placedSpeakers: state.placedSpeakers };
  const after = baseState();
  after.placedSpeakers = state.placedSpeakers.map((s) => (
    s.role === 'C' ? { ...s, position: { x: 2.3, y: 0.5, z: 1.4 } } : s
  ));
  const incoming = stampedPublication(after);
  incoming.report_snapshot = { ...incoming.report_snapshot, placedSpeakers: after.placedSpeakers };
  const cls = classifyCompatibilityWrite(existing, incoming);
  assert.equal(cls.kind, 'authority_conflict');
  // Re-classifying is stable and never mutates the inputs (no state left behind).
  assert.equal(classifyCompatibilityWrite(existing, incoming).kind, 'authority_conflict');
  assert.equal(existing.report_snapshot.placedSpeakers, state.placedSpeakers);
  assert.equal(existing.provenance.bass_fingerprint, BASS);
});

test('2s. a compatibility write whose intended stamp did not persist is not verified (stale readback)', () => {
  // The stored publication is found by the unchanged fingerprint, but its
  // provenance is still the OLD unstamped value — the intended stamp never
  // landed. verifyCompatibilityReadback must fail, so the handler reports
  // PUBLICATION_UNVERIFIED instead of claiming the old entry proves the write.
  const state = baseState();
  const existing = stampedPublication(state);
  existing.provenance = { bass_fingerprint: BASS }; // unstamped legacy
  const after = baseState();
  after.priceMode = 'exVat';
  const incoming = stampedPublication(after);
  const merged = applyCompatibilityStamp(existing, incoming);
  const staleStored = { ...existing }; // stamp refresh did not persist
  assert.equal(verifyCompatibilityReadback(merged, staleStored), false);
});

test('2t. a compatibility write whose intended report_snapshot did not persist is not verified', () => {
  // The stamp persisted but the report_snapshot refresh (priceData/identity)
  // did not — the stored snapshot is still the old one. Not durable.
  const state = baseState();
  const existing = stampedPublication(state);
  existing.provenance = { bass_fingerprint: BASS };
  const after = baseState();
  after.priceMode = 'exVat';
  after.clientName = 'Renamed Client';
  const incoming = stampedPublication(after);
  incoming.report_snapshot = { ...incoming.report_snapshot, priceData: { priceMode: 'exVat' }, report_project: { ...incoming.report_snapshot.report_project, client_name: 'Renamed Client' } };
  const merged = applyCompatibilityStamp(existing, incoming);
  const staleStored = { ...merged, report_snapshot: existing.report_snapshot };
  assert.equal(verifyCompatibilityReadback(merged, staleStored), false);
});

test('2u. a fully persisted compatibility write verifies (positive control)', () => {
  const state = baseState();
  const existing = stampedPublication(state);
  existing.provenance = { bass_fingerprint: BASS };
  const after = baseState();
  after.priceMode = 'exVat';
  const incoming = stampedPublication(after);
  const merged = applyCompatibilityStamp(existing, incoming);
  const stored = JSON.parse(JSON.stringify(merged));
  assert.equal(verifyCompatibilityReadback(merged, stored), true);
});

test('2v. the old publication never proves a fresh same-key write (stale readback is not durable)', () => {
  // The standard audit would find the publication by fingerprint and pass, but
  // the intended stamp differs from the stored stamp — verifyCompatibilityReadback
  // is the guard that prevents the old entry being read as fresh truth.
  const state = baseState();
  const existing = stampedPublication(state);
  const after = baseState();
  after.priceMode = 'exVat';
  const incoming = stampedPublication(after);
  // Stored publication kept its OLD stamps (no refresh happened).
  assert.equal(verifyCompatibilityReadback(incoming, existing), false);
});