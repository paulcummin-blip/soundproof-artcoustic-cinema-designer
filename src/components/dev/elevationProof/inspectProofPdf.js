/**
 * REPORT-09B. Reads a finished proof PDF back: which image objects it holds, where
 * each is placed, and how it actually renders. Measures the file, not the plan.
 */
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
const PT_TO_MM = 25.4 / 72;
const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

export async function openProofPdf(blob) {
  return pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
}

/** Every painted image of one page: pixel size, placed size and box in PDF points. */
export async function listPageImages(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber);
  const { fnArray, argsArray } = await page.getOperatorList();
  const { OPS } = pdfjsLib;
  const images = [];
  const stack = [];
  let matrix = [1, 0, 0, 1, 0, 0];
  fnArray.forEach((fn, index) => {
    if (fn === OPS.save) stack.push(matrix);
    else if (fn === OPS.restore) matrix = stack.pop() || matrix;
    else if (fn === OPS.transform) matrix = multiply(matrix, argsArray[index]);
    else if (fn === OPS.paintImageXObject) {
      const [id, width, height] = argsArray[index];
      const xs = [0, matrix[0], matrix[2], matrix[0] + matrix[2]].map((v) => v + matrix[4]);
      const ys = [0, matrix[1], matrix[3], matrix[1] + matrix[3]].map((v) => v + matrix[5]);
      images.push({
        id, width, height,
        wMm: Math.hypot(matrix[0], matrix[1]) * PT_TO_MM,
        hMm: Math.hypot(matrix[2], matrix[3]) * PT_TO_MM,
        angle: Math.round(Math.atan2(matrix[1], matrix[0]) * 180 / Math.PI),
        box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      });
    }
  });
  return images;
}

/** Render one area of a page, in PDF points, at `scale` CSS px per 1/96 inch. */
export async function renderArea(pdf, pageNumber, scale, box = null) {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: scale * 96 / 72 });
  const [left, top, right, bottom] = box
    ? viewport.convertToViewportRectangle(box)
    : [0, 0, viewport.width, viewport.height];
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(Math.abs(right - left));
  canvas.height = Math.round(Math.abs(bottom - top));
  const canvasContext = canvas.getContext('2d', { willReadFrequently: true });
  await page.render({ canvasContext, viewport, transform: [1, 0, 0, 1, -Math.min(left, right), -Math.min(top, bottom)] }).promise;
  return canvas;
}

/** Ink centre and amount of a rendered area, to compare two versions of one drawing. */
export function measureInk(canvas) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  let ink = 0;
  let sumX = 0;
  let sumY = 0;
  let darkest = 255;
  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    const weight = 255 - luma;
    const pixel = i / 4;
    ink += weight;
    sumX += weight * (pixel % width);
    sumY += weight * Math.floor(pixel / width);
    if (luma < darkest) darkest = luma;
  }
  return { mean: ink / (width * height), x: sumX / ink, y: sumY / ink, darkest };
}