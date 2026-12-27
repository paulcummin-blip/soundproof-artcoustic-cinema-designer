import { guideInk } from '@/components/room/bass/seatingGuide/guideAssessment';

// Interpolate the depth, then colour it. Blending colours instead would tint
// areas assessed at 0–3 dB pink beside a deep trough. No neighbourhood blur:
// each sampled location keeps its own colour, including isolated deep troughs.
export function paintGuide(field, ctx, w, h) {
  const { nx, ny, values } = field;
  const image = ctx.createImageData(w, h);
  const smooth = t => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;
  for (let j = 0; j < h; j++) {
    const y = j * ny / Math.max(1, h - 1), row = Math.min(ny - 1, Math.floor(y));
    const ty = smooth(y - row);
    for (let i = 0; i < w; i++) {
      const x = i * nx / Math.max(1, w - 1), col = Math.min(nx - 1, Math.floor(x));
      const tx = smooth(x - col), a = row * (nx + 1) + col, b = a + nx + 1;
      const depth = mix(mix(values[a], values[a+1], tx), mix(values[b], values[b+1], tx), ty);
      image.data.set(guideInk(depth), (j * w + i) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
}