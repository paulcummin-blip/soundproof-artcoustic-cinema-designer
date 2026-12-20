import { createClientFromRequest } from 'npm:@base44/sdk@0.8.56';
import { Stagehand } from 'npm:@browserbasehq/stagehand@3.7.3';

/**
 * TEMPORARY PROBE — REPORT-05D.2 verification harness.
 * Renders the report masthead in a real Chromium at the capture geometry and
 * measures the logo and first strapline widths before and after the print-time
 * sizing, with and without the web font, and inside a scaled preview wrapper.
 * Deleted once the measurement is recorded.
 */

const LOGO = 'https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/a8e555dac_Screenshot2025-08-31at135313.jpg';

// REPORT_BRANDING as shipped.
const B = {
  logoWidthMm: 58.5, aspect: 1024 / 480, logoGapMm: 1.2,
  titleSizePt: 7.2, titleTrackingEm: 0.1, titleWeight: 600,
  subSizePt: 6.2, subTrackingEm: 0.06, subWeight: 400, subGapMm: 0.6, separationMm: 4.5,
};
const HEADING = "'Futura PT Light', 'Futura PT', 'Century Gothic', 'Didact Gothic', sans-serif";
const BODY = "'Didact Gothic', 'Century Gothic', sans-serif";

function headerCss() {
  return `
  .sound-proof-print-header { text-align: center; break-inside: avoid; padding-bottom: 2mm; border-bottom: 1px solid #DCDBD6; margin-bottom: 3mm; }
  .sound-proof-print-header > img { width: ${B.logoWidthMm}mm; height: ${B.logoWidthMm / B.aspect}mm; max-width: none !important; object-fit: contain; display: block; margin: 0 auto ${B.logoGapMm}mm !important; }
  .sound-proof-print-header > .sound-proof-print-header__strapline { font-family: ${BODY} !important; font-size: ${B.titleSizePt}pt !important; font-weight: ${B.titleWeight} !important; letter-spacing: ${B.titleTrackingEm}em !important; line-height: 1.25 !important; text-transform: uppercase !important; color: #1B1A1A !important; margin: 0 !important; }
  .sound-proof-print-header > .sound-proof-print-header__strapline--sub { font-size: ${B.subSizePt}pt !important; font-weight: ${B.subWeight} !important; letter-spacing: ${B.subTrackingEm}em !important; color: #625143 !important; line-height: 1.25 !important; margin: ${B.subGapMm}mm 0 0 0 !important; }
  .sound-proof-print-header > .sound-proof-print-header__rule { width: 17mm; height: 1px; background: #C1B6AD; margin: ${B.separationMm}mm auto 3mm; }
  .sound-proof-print-header > .sound-proof-print-header__title { font-family: ${HEADING} !important; font-size: 22pt !important; font-weight: 300 !important; line-height: 1.2 !important; letter-spacing: 0.1em !important; text-transform: uppercase !important; color: #213428 !important; margin: 0 0 1.5mm !important; }
  .sound-proof-print-header > .sound-proof-print-header__meta { font-family: ${BODY} !important; font-size: 8pt !important; letter-spacing: 0.05em !important; line-height: 1.4 !important; color: #625143; margin: 0; text-align: center; }`;
}

function headerMarkup() {
  // The stale inline width is what the app document baked (385px) — the value
  // that reached the delivered PDF.
  return `<div class="sound-proof-print-header">
  <img src="${LOGO}" alt="Sound Proof" style="width:385px;height:180.46875px">
  <div class="sound-proof-print-header__strapline"><span style="display:inline-block;white-space:nowrap">Professional Home Cinema Engineering</span></div>
  <div class="sound-proof-print-header__strapline sound-proof-print-header__strapline--sub"><span style="display:inline-block;white-space:nowrap">Powered by Artcoustic Design Intelligence (ADI)</span></div>
  <div class="sound-proof-print-header__rule"></div>
  <div class="sound-proof-print-header__title">Project Report</div>
  <div class="sound-proof-print-header__meta">Genesis AV · Osprey House</div>
</div>`;
}

function page({ withFont, scale }) {
  return `<!doctype html><html><head><meta charset="utf-8">
${withFont ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Didact+Gothic&display=swap">` : ''}
<style>
  html, body { margin: 0; padding: 0; background: #fff; }
  body { font-family: 'Didact Gothic', 'Century Gothic', sans-serif; }
  .page { width: 186mm; min-height: 271mm; background: #fff; padding: 0; }
  ${scale ? `.scaled { transform: scale(${scale}); transform-origin: top left; }` : ''}
  ${headerCss()}
</style></head>
<body class="client-report-printing">
<div class="${scale ? 'scaled' : ''}"><div class="page">${headerMarkup()}</div></div>
<script>
window.probe = function () {
  const mm = (px) => Math.round((px / 96 * 25.4) * 100) / 100;
  const header = document.querySelector('.sound-proof-print-header');
  const img = header.querySelector('img');
  const span = header.querySelector('.sound-proof-print-header__strapline span');
  const sub = header.querySelector('.sound-proof-print-header__strapline--sub span');
  const read = () => ({
    logo: img.offsetWidth, logoMm: mm(img.offsetWidth),
    strapline: span.offsetWidth, straplineMm: mm(span.offsetWidth),
    sub: sub.offsetWidth, subMm: mm(sub.offsetWidth),
    rectLogo: Math.round(img.getBoundingClientRect().width * 100) / 100,
    rectStrapline: Math.round(span.getBoundingClientRect().width * 100) / 100,
  });
  const before = read();
  // The shipped helper, verbatim in behaviour: layout width, every header,
  // stale baked width replaced.
  const measure = (el) => {
    if (el.offsetWidth > 0) return el.offsetWidth;
    const r = el.getBoundingClientRect();
    if (r.width > 0) return r.width;
    const cs = getComputedStyle(el);
    const c = el.cloneNode(true); const s = c.style;
    s.fontFamily = cs.fontFamily; s.fontSize = cs.fontSize; s.fontWeight = cs.fontWeight;
    s.letterSpacing = cs.letterSpacing; s.textTransform = cs.textTransform;
    s.whiteSpace = cs.whiteSpace || 'nowrap'; s.display = 'inline-block';
    s.position = 'absolute'; s.left = '-9999px'; s.top = '0'; s.visibility = 'hidden';
    document.body.appendChild(c); const w = c.offsetWidth; document.body.removeChild(c); return w;
  };
  const aspect = 1024 / 480;
  for (const h of Array.from(document.querySelectorAll('.sound-proof-print-header'))) {
    const logo = Array.from(h.children).find((c) => c.tagName === 'IMG');
    if (!logo) continue;
    const line = h.querySelector('.sound-proof-print-header__strapline');
    const sp = line ? line.querySelector('span') : null;
    const w = measure(sp);
    if (!w) continue;
    logo.style.width = w + 'px';
    logo.style.height = (w / aspect) + 'px';
    logo.style.maxWidth = 'none';
  }
  return { before, after: read(), fontLoaded: document.fonts.check('12px "Didact Gothic"') };
};
</script>
</body></html>`;
}

export default async function (req) {
  const client = createClientFromRequest(req);
  const me = await client.auth.me().catch(() => null);
  if (me && me.role !== 'admin') {
    return Response.json({ error: 'forbidden' }, { status: 403 });
  }

  const session = await client.asServiceRole.browser.getSession();
  let stagehand;
  try {
    const { baseURL, token, headers } = client.asServiceRole.aiGateway.connection();
    stagehand = new Stagehand({
      env: 'LOCAL',
      localBrowserLaunchOptions: { cdpUrl: session.connectionUrl },
      model: { modelName: 'openai/gpt_6_luna', apiKey: token, baseURL, headers, openaiEndpointFormat: 'chat' },
      disablePino: true,
    });
    await stagehand.init();
    const page0 = stagehand.context.pages()[0];

    const run = async (name, opts) => {
      const url = 'data:text/html;charset=utf-8,' + encodeURIComponent(page(opts));
      await page0.goto(url, { waitUntil: 'networkidle' });
      await page0.evaluate(async () => {
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        await new Promise((r) => setTimeout(r, 400));
      });
      const result = await page0.evaluate(() => window.probe());
      const row = { scenario: name, ...result };
      if (name === 'A_didact_unscaled') {
        // The rendered page, printed to a real PDF: the same document the
        // capture rasterises, measured as a PDF rather than as live DOM.
        const bytes = await page0.pdf({ format: 'A4', printBackground: true, margin: { top: '0', bottom: '0', left: '0', right: '0' } });
        const file = new File([bytes], 'masthead-probe.pdf', { type: 'application/pdf' });
        const uploaded = await client.asServiceRole.integrations.Core.UploadPrivateFile({ file });
        row.pdf_file_uri = uploaded?.file_uri || null;
      }
      return row;
    };

    const results = [];
    results.push(await run('A_didact_unscaled', { withFont: true, scale: 0 }));
    results.push(await run('B_didact_scaled_1.35', { withFont: true, scale: 1.35 }));
    results.push(await run('C_no_webfont_unscaled', { withFont: false, scale: 0 }));

    return Response.json({ results });
  } finally {
    await stagehand?.close().catch(() => {});
    await session.end();
  }
}