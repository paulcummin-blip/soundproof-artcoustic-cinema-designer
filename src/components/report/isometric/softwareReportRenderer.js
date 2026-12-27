import { Projector, RenderableFace, RenderableLine } from 'three/addons/renderers/Projector.js';

// Orthographic report only. Use the very same scene and camera as the GPU path.
// Projector clips and transforms the triangles and edge segments. A depth buffer
// prevents the floor or a rear wall painting over equipment closer to the viewer.
export function drawReportScene(scene, camera, width, height, pixels) {
  const {elements,lights} = new Projector().projectScene(scene, camera, true, true);
  const depth = new Float32Array(width * height).fill(Infinity);
  const rgb = colour => {
    const hex = colour.getHex();
    return [hex >> 16, (hex >> 8) & 255, hex & 255];
  };
  const bg = rgb(scene.background);
  for (let i=0; i<pixels.length; i+=4) {
    pixels[i]=bg[0]; pixels[i+1]=bg[1]; pixels[i+2]=bg[2]; pixels[i+3]=255;
  }
  const ambient = lights.filter(l=>l.isAmbientLight).reduce((a,l)=>a+l.intensity,0);
  const dirs = lights.filter(l=>l.isDirectionalLight).map(l=>({
    dir:l.position.clone().sub(l.target.position).normalize(), strength:l.intensity
  }));
  const point = ({positionScreen:p}) => ({x:(p.x+1)*width/2, y:(1-p.y)*height/2, z:p.z});
  let filled = 0;
  function paint(x,y,z,colour,alpha,opaque) {
    if(x<0 || x>=width || y<0 || y>=height || !Number.isFinite(z) || z < -1 || z > 1) return;
    const k=y*width+x;
    if(z>depth[k]+1e-6) return;
    if(opaque) { depth[k]=z; filled++; }
    for(let i=0;i<3;i++) pixels[k*4+i] += alpha*(colour[i]-pixels[k*4+i]);
  }
  for(const el of elements) {
    const m=el.material;
    if(!m?.visible || !m.opacity) continue;
    const a=point(el.v1), b=point(el.v2);
    if (el instanceof RenderableLine) {
      const colour=rgb(m.color);
      const n=Math.max(1,Math.ceil(Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y))));
      for(let j=0;j<=n;j++) {
        const t=j/n;
        paint(Math.floor(a.x+(b.x-a.x)*t),Math.floor(a.y+(b.y-a.y)*t),
          a.z+(b.z-a.z)*t-0.0001,colour,m.opacity,false);
      }
      continue;
    }
    if(!(el instanceof RenderableFace)) throw new Error('Unsupported isometric geometry');
    const c=point(el.v3);
    const det=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);
    if(Math.abs(det)<1e-7) continue;
    const lighting=dirs.reduce((sum,l)=>sum+l.strength*Math.max(0,el.normalModel.dot(l.dir)),ambient);
    const colour=rgb(m.color.clone().multiplyScalar(lighting));
    const x0=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))), x1=Math.min(width,Math.ceil(Math.max(a.x,b.x,c.x)));
    const y0=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))), y1=Math.min(height,Math.ceil(Math.max(a.y,b.y,c.y)));
    for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) {
      const dx=x+0.5-c.x, dy=y+0.5-c.y;
      const u=((b.y-c.y)*dx+(c.x-b.x)*dy)/det;
      const v=((c.y-a.y)*dx+(a.x-c.x)*dy)/det;
      if(u>=0 && v>=0 && u+v<=1) paint(x,y,u*a.z+v*b.z+(1-u-v)*c.z,colour,m.opacity,!m.transparent);
    }
  }
  if(!filled) throw new Error('No visible room geometry in the report illustration.');
}

export function softwareReportRenderer() {
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('2d');
  if(!context) return null;
  return {
    domElement:canvas,
    setSize(w,h){canvas.width=w;canvas.height=h;},
    render(scene,camera) {
      const image=context.createImageData(canvas.width,canvas.height);
      drawReportScene(scene,camera,canvas.width,canvas.height,image.data);
      context.putImageData(image,0,0);
    },
    dispose(){canvas.width=0;canvas.height=0;}
  };
}
