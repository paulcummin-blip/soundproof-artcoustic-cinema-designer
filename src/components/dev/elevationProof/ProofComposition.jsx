import React from 'react';
import { OriginalArtworkProofContext } from '../../report/elevation/useBalancedArtwork.js';
import { AppStateContext } from '@/components/AppStateProvider';
import ReportPrintStyles from '@/components/report/ReportPrintStyles';
import ReportTypographyStyles from '@/components/report/typography/ReportTypographyStyles';
import ClientReportPrintStyles from '@/components/report/client/ClientReportPrintStyles';
import TechnicalReportDrawings from '@/components/report/technical/TechnicalReportDrawings';

/** The Technical Report's own elevation sheets, given a disposable design. */
export default function ProofComposition({ design, originalArtwork = false }) {
  const app = {
    dolbyLayout: '9.1.6',
    speakerSystem: { placedSpeakers: design.speakers },
    subwoofers: [...design.frontSubs, ...design.rearSubs],
    roomElements: [],
    getSpeakerVisibility: () => true,
  };
  return (
    <OriginalArtworkProofContext.Provider value={originalArtwork}>
    <AppStateContext.Provider value={app}>
      <div className="client-report-root" data-proof-composition="true">
        <ReportTypographyStyles scope=".client-report-root" profile="a4" includeBodyRole={false} />
        <div className="print-only print-keep-layout">
          <div className="print-root">
            <div className="print-container rp22-report">
              <ReportTypographyStyles scope=".rp22-report" profile="a4" />
              <TechnicalReportDrawings
                section="elevations"
                project={{ name: 'Publication proof', client_name: design.label }}
                app={app}
                stableDimensions={design.dimensions}
                screen={design.screen}
                placedSpeakers={design.speakers}
                frontSubs={design.frontSubs}
                frontSubsCfg={{}}
                rearSubsCfg={{}}
                seats={[{ id: 'proof-seat', rowNumber: 1, ...design.seat }]}
                primarySeatingPosition={design.seat}
                canRenderSightlinePage={false}
                sightlineRowData={[]}
              />
            </div>
          </div>
        </div>
      </div>
      <ReportPrintStyles />
      <ClientReportPrintStyles />
    </AppStateContext.Provider>
    </OriginalArtworkProofContext.Provider>
  );
}