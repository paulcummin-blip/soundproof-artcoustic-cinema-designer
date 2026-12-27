import { guideInk } from '@/components/room/bass/seatingGuide/guideAssessment';

// Interpolate ink only, after classification. No neighbourhood blur: each
// sampled location retains its full colour, including isolated deep troughs.
export function paintGuide(field, ctx, w, h) {
  const { nx, ny, values } = field;
  const ink = Array.from(values, guideInk);
  const image = ctx.createImageData(w, h);
  const smooth = t => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;
  for (let j = 0; j < h; j++) {
    const y = j * ny / Math.max(1, h - 1), row = Math.min(ny - 1, Math.floor(y));
    const ty = smooth(y - row);
    for (let i = 0; i < w; i++) {
      const x = i * nx / Math.max(1, w - 1), col = Math.min(nx - 1, Math.floor(x));
      const tx = smooth(x - col), a = row * (nx + 1) + col, b = a + nx + 1;
      const k = (j * w + i) * 4;
      for (let c = 0; c < 4; c++) {
        image.data[k + c] = mix(mix(ink[a][c], ink[a+1][c], tx), mix(ink[b][c], ink[b+1][c], tx), ty);
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}