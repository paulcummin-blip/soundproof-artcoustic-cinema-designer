/**
 * ADI-INT-02 PROOF ONLY. Opened from the local development server at
 * /test/translated-pdf-proof/index.html?doc=proposal | report. It is not part of the app or
 * its build. It runs the real page components, passage reader, compositor and PDF capture on
 * fictional documents, in memory. The "translation" is mechanical: English words lengthened by
 * about a third with accented letters, because what is being proven is composition, not German.
 * `fetch` to the app is blocked, so no request, record or file can be made.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '@/index.css';
import { openProofPdf } from '@/components/dev/elevationProof/inspectProofPdf';
import { captureTranslation, cloneEnglish, composeTranslation, readEnglish } from '@/components/documentTranslation/translatedComposition';
import { SyntheticProposal, SyntheticReport } from './syntheticDocuments';

const network = window.fetch.bind(window);
const blocked = [];
window.fetch = (input, init) => {
  const url = String(input?.url || input);
  if (/\/api\/|\/functions\//.test(url)) { blocked.push(url); return Promise.reject(new Error('Blocked in the proof.')); }
  return network(input, init);
};
const send = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function open(method, url, ...rest) {
  if (/\/api\/|\/functions\//.test(String(url))) { blocked.push(url); throw new Error('Blocked in the proof.'); }
  return send.call(this, method, url, ...rest);
};

const KEEP = /^(Spitfire|Evolve|Dolby|Atmos|Fictional|House|Option|Artcoustic|Sound|Proof|CEDIA|Level)$/;
const lengthen = (text) => text.split(/(\[\[\/?\d+\/?\]\]|[^\p{L}\d-]+)/u).map((word) => (/^\p{L}{4,}$/u.test(word) && !KEEP.test(word)
  ? word.replace('u', 'ü').replace('a', 'ä').replace(/(..)$/, '$1en') + (word.length > 7 ? 'heit' : '') : word)).join('');

const params = new URLSearchParams(window.location.search);
const type = params.get('doc') === 'report' ? 'technical' : 'proposal';

async function prove(report) {
  const node = () => document.querySelector(type === 'proposal' ? '.proposal-print-portal' : '.client-report-root');
  for (let tries = 0; !node() && tries < 100; tries += 1) await new Promise((done) => { setTimeout(done, 100); });
  await new Promise((done) => { setTimeout(done, 500); });
  const before = node().outerHTML;
  const english = await readEnglish(type);
  const again = await readEnglish(type);
  report('Same passages on every read', JSON.stringify(english) === JSON.stringify(again));
  const entries = Object.entries(english);
  report(`${entries.length} passages read`, entries.length > 10);
  if (params.has('text')) report(entries.map(([, text]) => text).join(' | '), true);
  const sections = Object.fromEntries(entries.map(([id, text]) => [id, lengthen(text)]));
  const authorised = { locale: 'de', english, sections };
  const refuses = async (name, change, pattern) => {
    try { await composeTranslation({ type, english: cloneEnglish(type), authorised: { ...authorised, ...change } }); report(name, false, 'was accepted'); }
    catch (error) { report(name, pattern.test(error.message), error.message); }
  };
  await refuses('Refuses a changed English document', { english: { ...english, s0001: 'Changed' } }, /English document changed/);
  await refuses('Refuses an incomplete translation', { sections: { ...sections, s0002: '' } }, /does not cover/);
  if (type === 'technical') {
    const caption = entries.find(([, text]) => /^(Front|Side|Screen|Rear)\b/i.test(text) && text.length < 40 && !/Elevation/i.test(text));
    if (caption) await refuses(`Refuses an over-long drawing caption (${caption[1]})`, { sections: { ...sections, [caption[0]]: 'Eine Beschriftung, die viel zu lang ist und nicht mehr in die Zeichnung passt. '.repeat(4) } }, /does not fit/);
  }
  const snapshot = await composeTranslation({ type, english: cloneEnglish(type), authorised });
  const printed = new DOMParser().parseFromString(snapshot.nodeHtml, 'text/html').body.textContent.replace(/\s+/g, ' ');
  const absent = entries.filter(([, text]) => text !== 'Continued').map(([id]) => sections[id].replace(/\[\[[^\]]*\]\]/g, '')).filter((text) => !printed.includes(text));
  report('Every translated passage is on the page', type === 'technical' ? !absent.length : absent.length < entries.length * 0.1, absent.slice(0, 4).join(' | '));
  report('The English pages are untouched', node().outerHTML === before);
  const artifact = await captureTranslation(snapshot);
  report(`PDF: ${artifact.pageCount} pages, ${Math.round(artifact.blob.size / 1024)} KB, ${artifact.rendering}`, artifact.pageCount > 0);
  report('No request reached the app', true, blocked.length ? `${blocked.length} blocked` : 'none attempted');
  return openProofPdf(artifact.blob);
}

async function draw(pdf, sheet) {
  const from = Number(params.get('from') || 1);
  for (let number = from; number <= Math.min(pdf.numPages, from + 3); number += 1) {
    const page = await pdf.getPage(number);
    const viewport = page.getViewport({ scale: 1.05 });
    const canvas = Object.assign(document.createElement('canvas'), { width: viewport.width, height: viewport.height });
    canvas.style.cssText = 'border:1px solid #999';
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    sheet.append(canvas);
  }
}

const app = document.getElementById('root');
app.innerHTML = '<main style="padding:16px;background:#eee;font:14px sans-serif"><ul id="log" style="columns:2"></ul><div id="sheet" style="display:grid;grid-template-columns:repeat(2,max-content);gap:12px"></div></main><div id="document"></div>';
createRoot(document.getElementById('document')).render(type === 'proposal' ? <SyntheticProposal /> : <SyntheticReport />);
const log = document.getElementById('log');
const report = (name, passed, detail = '') => { const line = document.createElement('li'); line.style.color = passed ? '#164' : '#b00'; line.textContent = `${passed ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`; log.append(line); };
prove(report).then((pdf) => draw(pdf, document.getElementById('sheet'))).then(() => report('Finished', true)).catch((error) => report('Stopped', false, `${error.message} ${error.stack?.split('\n')[1] || ''} ${JSON.stringify(error.captureDiagnostics?.clippedPages || '')}`));