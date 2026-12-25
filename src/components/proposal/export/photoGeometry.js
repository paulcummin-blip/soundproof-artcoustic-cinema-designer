// A single scale and a clipping rectangle, including for capture engines
// without CSS object-fit support. Drawings always use a whole-image fit.
export function photoBox(sw,sh,w,h,fit='cover',x=50,y=50,zoom=1){
  if(![sw,sh,w,h].every(n=>Number.isFinite(n)&&n>0))throw Error('A proposal photograph has not loaded.');
  const bound=n=>Math.max(0,Math.min(100,n))/100;
  const scale=fit==='contain'?Math.min(w/sw,h/sh):Math.max(w/sw,h/sh)*Math.min(2,Math.max(1,zoom));
  return {width:sw*scale,height:sh*scale,left:(w-sw*scale)*bound(x),top:(h-sh*scale)*bound(y)};
}
export function frameProposalPhotos(root){
  const win=root.ownerDocument.defaultView;
  for(const img of root.querySelectorAll('img')){
    const style=win.getComputedStyle(img);
    const w=parseFloat(style.width)||img.offsetWidth,h=parseFloat(style.height)||img.offsetHeight;
    if(!w||!h)continue;
    if(!img.naturalWidth || !img.naturalHeight)throw Error('A proposal image was unavailable. Check the selection and try again.');
    const [x,y]=style.objectPosition.split(' ').map(v=>v.endsWith('%')?parseFloat(v):50);
    const fit=style.objectFit==='cover'&&img.dataset.crops!=='no'?'cover':'contain';
    const b=photoBox(img.naturalWidth,img.naturalHeight,w,h,fit,x,y,Number(img.dataset.zoom)||1);
    const box=img.ownerDocument.createElement('span');
    for(const key of ['display','position','top','bottom','left','right','margin','alignSelf','verticalAlign','borderRadius','flex','opacity','zIndex','backgroundColor'])box.style[key]=style[key];
    if(style.position==='static')box.style.position='relative';
    if(style.display==='inline')box.style.display='inline-block';
    box.style.overflow='hidden';
    box.style.width=style.width;box.style.height=style.height;
    box.style.maxWidth='none';
    img.replaceWith(box);box.appendChild(img);
    for(const [k,v] of Object.entries({position:'absolute',display:'block',margin:0,padding:0,transform:'none','clip-path':'none','max-width':'none','max-height':'none','min-width':0,'min-height':0,right:'auto',bottom:'auto',width:b.width+'px',height:b.height+'px',left:b.left+'px',top:b.top+'px'}))img.style.setProperty(k,String(v),'important');
  }
}
