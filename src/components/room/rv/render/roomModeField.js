// Display only. Plan-view axial pressure nodes along width and length.
// Experimental SEAT-06 proximity bands, independent of subwoofer output.
export function roomModeField(width, length, height, range = 'standard') {
  if (![width,length,height].every(v => Number.isFinite(v) && v > 0)) return null;
  const low = range === 'focus' ? 30 : 20;
  const high = range === 'focus' ? 60 : range === 'schroeder'
    ? 2000 * Math.sqrt(0.4 / (width * length * height)) : 120;
  function axis(size) {
    const orders = [];
    for (let n = 1; n <= Math.min(256, Math.floor(2 * size * high / 343)); n++) {
      if (n * 343 / (2 * size) >= low) orders.push(n);
    }
    return position => {
      let total = 0;
      for (const n of orders) {
        const phase = position / size * n;
        const distance = Math.abs(phase - Math.floor(phase) - 0.5) * size;
        total += Math.max(0, 1 - distance / 0.42);
      }
      return total;
    };
  }
  const xScore = axis(width), yScore = axis(length);
  return {width, length, low, high, xScore, yScore,
    red: (x,y) => xScore(x) + yScore(y) >= 0.5 - 1e-10};
}

export function paintModeField(field, ctx, w, h) {
  const image = ctx.createImageData(w,h);
  const horizontal = Array.from({length:w}, (_,i) => field.xScore((i+.5)*field.width/w));
  const green = [75,168,142,112], sand = [239,224,181,136], red = [228,85,63,155];
  for (let j=0; j<h; j++) {
    const vertical = field.yScore((j+.5)*field.length/h);
    for (let i=0; i<w; i++) {
      const score = horizontal[i]+vertical;
      const [a,b] = score < .25 ? [green,sand] : [sand,red];
      const t = Math.max(0,Math.min(1,score < .25 ? score/.25 : (score-.25)/.5));
      const smooth = t*t*(3-2*t);
      for(let k=0;k<4;k++) image.data[(j*w+i)*4+k] = a[k]+smooth*(b[k]-a[k]);
    }
  }
  ctx.putImageData(image,0,0);
}
