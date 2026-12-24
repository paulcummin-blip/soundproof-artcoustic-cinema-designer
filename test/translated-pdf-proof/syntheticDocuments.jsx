// ADI-INT-02 PROOF ONLY. Fictional documents in the shape the real page components read.
// No project, client, provider or stored file is involved.
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import ProposalPackDocument from '@/components/proposal/print/ProposalPackDocument';
import ProposalPrintStyles from '@/components/proposal/export/ProposalPrintStyles';
import ProofComposition from '@/components/dev/elevationProof/ProofComposition';
import { PROOF_DESIGNS } from '@/components/dev/elevationProof/proofDesigns';

const picture = (label, colour) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="${colour}"/><circle cx="800" cy="450" r="300" fill="none" stroke="white" stroke-width="12"/></svg>`)}#${label}`;
const paragraph = (...sentences) => `<p>${sentences.join(' ')}</p>`;

const SECTIONS = [
  ['system_design_summary', 'System Design Summary', `<h2>Design Summary</h2>${paragraph('This fictional cinema seats four people in one comfortable row, with the screen filling a generous part of the view.', 'Every decision here belongs to an invented room, written only to test how a translated page is composed.')}<h2>Design Overview</h2>${paragraph('Three <strong>Spitfire Q6-3</strong> loudspeakers stand behind an acoustic screen, so voices come from the people who are speaking.', 'Four overhead loudspeakers add height, and two SUB3-12 subwoofers carry the lowest effects.')}<h2>Why This Specification</h2>${paragraph('The room is 5.2 m long and 4.1 m wide, which leaves space behind the seats for the surround field to open out.', 'The specification uses that space rather than fighting it.')}`],
  ['key_performance_highlights', 'Key Performance Highlights', paragraph('The table states the predicted results for this invented design.')],
  ['spatial_resolution', 'Spatial Resolution', paragraph('Sound moves around the seats without obvious gaps, because the surround loudspeakers are spaced evenly along both side walls.', 'A car crossing the screen can carry on past the listener and disappear behind the room.') + paragraph('The overhead layer in Dolby Atmos gives rain, aircraft and open spaces a believable height.')],
  ['dynamic_range', 'Dynamic Range', paragraph('The screen loudspeakers are predicted to reach 108 dBC at the reference seat, which meets Level 4.', 'Quiet dialogue stays clear, and sudden effects arrive without strain.') + paragraph('The two subwoofers are predicted to reach 114 dBC, which meets Level 3.')],
  ['timbre_matching', 'Timbre Matching', paragraph('Matched loudspeakers across the front of the room mean a voice keeps its character as it moves.', 'The same family of drivers is used at the sides, so the change from screen to room is hard to notice.')],
  ['conclusion', 'Conclusion', paragraph('This invented cinema is ready for the first film.', 'The next step would be a visit to confirm the finishes, the seating and the wiring.')],
];
const ROWS = [
  ['screen_size', 'Screen', '120" 2.35:1'], ['system_layout', 'System layout', '7.2.4'], ['p2', 'Discrete channels', 'L3 · 11 speakers'], ['p5', 'Horizontal spacing', 'L2 · 78°'],
  ['p12', 'Screen Dynamic Range', 'L4 · 108 dBC'], ['p14', 'LFE and subwoofer Dynamic Range', 'L3 · 114 dBC'], ['p18', 'Bass extension', 'L2 · 22 Hz'], ['p16', 'Screen timbre', 'L4 · ±0.5 dB'],
].map(([key, area, result]) => ({ key, area, result }));

export function SyntheticProposal() {
  const names = { project_name: 'Fictional House', client_name: 'Mr Fictional', project_reference: 'TEST-1' };
  const proposal = {
    id: 'proof', project_id: 'proof', proposal_type: 'system_summary', status: 'generated', title: 'Fictional House', selected_version_ids: ['proof'],
    engineering_snapshot: {
      available: true, identity: { projectId: 'proof', versionId: 'proof', ...names, dealer_name: null, engineeringFingerprint: 'proof', generatedAt: '2026-01-01T09:00:00Z' },
      project: { name: names.project_name, client_name: names.client_name, project_reference: names.project_reference }, version: { id: 'proof', name: 'Option One' },
      room: { dimensions: { length_m: 5.2, width_m: 4.1, height_m: 2.5 }, classification: { statement: 'rectangular room' } },
      system: { channel_layout: { bed_channels: 7, overhead_channels: 4, dolby_subwoofer_channels: 2, total_discrete: 11, subwoofer_count: 2, configuration_text: '7.2.4 Dolby Atmos configuration (7 bed channels, 2 subwoofers, 4 overhead channels)' }, configuration: { dolby_config: '7.1.4' } },
      rp22: { parameter_headlines: [{ parameter_id: 12, level: 'L4', formatted_value: '108 dBC' }, { parameter_id: 14, level: 'L3', formatted_value: '114 dBC' }] },
    },
  };
  const images = [['cover', '#213428'], ['image_1', '#625143'], ['image_2', '#3E4349']].map(([slot, colour]) => ({ id: slot, slot, file_url: picture(slot, colour), caption: slot === 'cover' ? '' : 'The seating row', image_presentation: 'full_width', image_purpose: 'whole_room' }));
  return (
    <MemoryRouter>
      <ProposalPackDocument proposal={proposal} projectName={names.project_name} projectReference={names.project_reference} versionNames={['Option One']} logoUrl={picture('logo', '#213428')} heroImageUrl={null} coverImageUrl={images[0].file_url}
        projectImages={images} sections={SECTIONS.map(([section_type, title, body], index) => ({ id: section_type, proposal_id: 'proof', section_type, section_key: section_type, title, body, is_enabled: true, order_index: index, metadata: section_type === 'key_performance_highlights' ? { highlight_rows: ROWS } : {} }))} />
      <ProposalPrintStyles />
    </MemoryRouter>
  );
}

/** The report's own elevation drawings, with one flowing page of prose long enough to continue. */
export function SyntheticReport() {
  const page = React.useRef(null);
  React.useEffect(() => { document.querySelector('.client-report-root')?.prepend(page.current); }, []);
  return (
    <MemoryRouter>
      <ProofComposition design={Object.values(PROOF_DESIGNS)[0]} />
      <div ref={page} className="client-report-page" data-page-id="proof-prose">
        <div className="client-report-page__print-content client-report-print-only">
          <div data-print-flow>
            <div data-print-heading className="client-report-print-heading"><h1 data-print-heading-title className="client-report-print-heading__title">Project Summary</h1><p data-print-heading-subtitle className="client-report-print-heading__subtitle">An invented room, for testing only</p></div>
            {Array.from({ length: 17 }, (_, index) => (
              <p key={index} style={{ fontSize: '10.5pt', lineHeight: 1.5, margin: '0 0 8px' }}>Paragraph {index + 1}. The front loudspeakers are predicted to reach <strong>108 dBC</strong> at the reference seat, and the design keeps the seating clear of the rear wall so that the surround field can develop properly.</p>
            ))}
          </div>
        </div>
      </div>
    </MemoryRouter>
  );
}