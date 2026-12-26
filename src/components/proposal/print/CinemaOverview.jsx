import React from 'react';
import ProposalProductTable from './ProposalProductTable';
import { cinemaOverview } from './cinemaOverview.js';
import { APPROVED_DEALER_BRANDING } from '@/components/account/defaultDealerBranding';

export default function CinemaOverview({ number, projectName, base, snapshot }) {
  const {facts, notes, rows} = cinemaOverview(base, snapshot);
  return <section className="proposal-print-section pp-page pp-page--glance pp-cinema">
    <header className="pp-cinema-top">
      <div className="pp-cinema-tag"><span>{number}　 /　 At a glance</span><span>{projectName}</span></div>
      <h2 className="pp-header__title">Your cinema</h2>
      {facts.length > 0 && <div className="pp-cinema-facts">{facts.join('　·　')}</div>}
    </header>
    <figure className="pp-cinema-photo">
      <div><img src={APPROVED_DEALER_BRANDING.hero_background_url} data-photo-slot="slot-glance-interior"
        data-crops="yes" alt="Illustrative cinema by Artcoustic" /></div>
      <figcaption>Illustrative cinema by Artcoustic</figcaption>
    </figure>
    <div className="pp-cinema-details">
      <div className="pp-cinema-room" hidden>
        <div className="pp-cinema-tag">Room layout</div>
        <div className="pp-cinema-view" />
        <div className="pp-cinema-key">Loudspeakers and listening positions</div>
      </div>
      <div className="pp-cinema-notes">
        {notes.map(([title, body]) => <div key={title}>
          <h3 className="pp-cinema-tag">{title}</h3>
          <p>{body}</p>
        </div>)}
      </div>
    </div>
    <ProposalProductTable rows={rows} compact className="pp-cinema-list" />
  </section>;
}
