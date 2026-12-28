import { guideInk } from '@/components/room/bass/seatingGuide/guideAssessment';

// GRAPH-03: interpolate the *display ink*, not the cancellation score.
// Premultiplied alpha keeps transitions to the transparent plan natural.
// Every sampled node (including an isolated severe trough) retains its exact
// palette colour. No wider convolution, change to the field, or new acoustic
// calculation; only the space between existing samples is visually softened.
export function paintGuide(field, ctx, w, h) {
  const { nx, ny, values } = field;
  const image = ctx.createImageData(w, h);
  const ink = new Float32Array(values.length * 4);
  for (let k = 0; k < values.length; k++) {
    const [r, g, b, alpha] = guideInk(values[k]);
    const p = k * 4, opacity = alpha / 255;
    ink[p] = r * opacity;
    ink[p + 1] = g * opacity;
    ink[p + 2] = b * opacity;
    ink[p + 3] = alpha;
  }
  // Continuous fade throughout each grid interval, with zero slope at its ends
  // so neighbouring cells join smoothly. Colours cannot overshoot the palette
  // of the four surrounding nodes.
  const smooth = t => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;
  const cols = new Int32Array(w), blendX = new Float64Array(w);
  for (let i = 0; i < w; i++) {
    const x = i * nx / Math.max(1, w - 1);
    cols[i] = Math.min(nx - 1, Math.floor(x));
    blendX[i] = smooth(x - cols[i]);
  }
  const stride = (nx + 1) * 4, data = image.data;
  for (let j = 0; j < h; j++) {
    const y = j * ny / Math.max(1, h - 1), row = Math.min(ny - 1, Math.floor(y));
    const ty = smooth(y - row);
    for (let i = 0; i < w; i++) {
      const tx = blendX[i], a = row * stride + cols[i] * 4, b = a + stride;
      const p = (j * w + i) * 4;
      const alpha = mix(mix(ink[a + 3], ink[a + 7], tx), mix(ink[b + 3], ink[b + 7], tx), ty);
      data[p + 3] = alpha;
      if (!data[p + 3]) {
        data[p] = data[p + 1] = data[p + 2] = 255;
        continue;
      }
      const unpremultiply = 255 / alpha;
      for (let c = 0; c < 3; c++) {
        data[p + c] = mix(mix(ink[a+c], ink[a+4+c], tx), mix(ink[b+c], ink[b+4+c], tx), ty) * unpremultiply;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}