import { jsPDF } from 'jspdf';
import { appendReportPage } from './appendReportPage.js';

// Only the isolated per-attempt worker receives rasters. No storage or SDK access.
let pdf, next = 0, artworkMs = 0;
self.onmessage = ({data}) => {
  try {
    if (data.index !== next) throw Error('Incomplete report sequence');
    if (data.end) {
      if (!pdf || next < 1) throw Error('Empty report');
      const buffer = pdf.output('arraybuffer');
      self.postMessage({ buffer, count: next, artworkMs }, [buffer]);
      return;
    }
    pdf ??= new jsPDF({unit:'mm',format:'a4',orientation:'portrait'});
    artworkMs += appendReportPage(pdf, data.raster, data.paper, next++);
  } catch {
    self.postMessage({failed:true});
    self.close();
  }
};