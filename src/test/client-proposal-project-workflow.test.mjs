import { test, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  createProposalPath,
  projectProposalsPath,
  regenerateProposalPath,
} from '../components/proposal/proposalRoutes.js';

const read = (file) => fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');

test('the sidebar no longer offers a standalone Proposal Centre', () => {
  const layout = read('src/Layout.jsx');
  expect(layout).not.toContain('"/ProposalCentre"');
  expect(layout).not.toContain('Proposal Centre');
  expect(layout).toContain('"/ProjectProposalAssets"');
});

test('the create flow carries the project and version, and the project library holds proposals', () => {
  expect(createProposalPath({ projectId: 'p1', versionId: 'v1' })).toBe('/ProposalCentre?create=1&projectId=p1&versionId=v1');
  expect(createProposalPath({ projectId: 'p1', shared: true })).toContain('shared=1');
  expect(projectProposalsPath('p1')).toBe('/ProjectProposalAssets?tab=proposals&projectId=p1');
  expect(regenerateProposalPath({ proposalId: 'a1', projectId: 'p1' })).toBe('/ProposalCentre?regenerateFrom=a1&projectId=p1');
});

test('the create flow never shows a project picker and bare links open the library', () => {
  const host = read('src/pages/ProposalCentre.jsx');
  expect(host).toContain('<Navigate to={entryProjectId ? libraryPath');
  expect(host).not.toContain('ProposalLibraryTab');
  const wizard = read('src/components/proposal/CreateProposalWizard.jsx');
  expect(wizard).toContain('const projectLocked = !!initialProjectId || !!regenerateFrom;');
  expect(wizard).toContain('visibleStepIndexes.map((i) => STEPS[i])');
  expect(wizard).toContain('previousVisibleStep !== undefined');
});

test('the retained wizard steps and the editor are untouched', () => {
  const wizard = read('src/components/proposal/CreateProposalWizard.jsx');
  for (const key of ["key: 'type'", "key: 'versions'", "key: 'brief'", "key: 'clarify'", "key: 'generate'"]) {
    expect(wizard).toContain(key);
  }
  expect(wizard).toContain("base44.functions.invoke('generateProposal'");
});

test('drafts and issued proposals are reachable from the project, and brand assets from Dealer Branding', () => {
  const panel = read('src/components/library/ProjectLibraryProposalsPanel.jsx');
  expect(panel).toContain('<ProposalLibraryTab projectId={projectId}');
  expect(panel).toContain('<ProjectLibraryProposalsSection');
  expect(read('src/components/projects/ProjectCardPrototype.jsx')).toContain('projectProposalsPath(p.id)');
  expect(read('src/pages/DealerBranding.jsx')).toContain('<BrandAssetsPanel');
  expect(read('src/App.jsx')).toContain('path="/ProposalCentre"');
  expect(read('src/App.jsx')).toContain('path="/proposal/:proposalId"');
});