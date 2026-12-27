// SEAT-03. Same fixed pre-EQ thresholds as SEAT-02B. No quota per colour.
// Input is the normalised 96 PPO response from the built-in bass simulator.
const clip=x=>Math.max(0,Math.min(1,x))
function median(v){
 const a=v.slice().sort((a,b)=>a-b)
 return (a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2
}
const knots=[[20,.55],[27,.55],[30,1],[60,1],[65,.6],[80,.6],[86,.4],[120,.4]]
function weight(h){
 if(h<20||h>120)return 0
 const i=knots.findIndex(([hz])=>hz>=h)
 if(!i)return .55
 const [x,y]=knots[i-1], [u,v]=knots[i]
 return y+(v-y)*(h-x)/(u-x)
}
export function grader(f){
 if(f.length<330 || Math.abs(f[192]-60)>1e-6 || Math.abs(f[288]-120)>1e-6)throw Error('Expected 15–200 Hz at 96 PPO')
 const weights=f.map(weight), start=f.findIndex(h=>h>=25), end=f.findIndex(h=>h>100)
 const power=new Float64Array(f.length), sm=new Float64Array(f.length)
 const avg=(i,r)=>{
   let sum=0
   for(let j=i-r;j<=i+r;j++)sum+=power[j]
   return 10*Math.log10(sum/(2*r+1))
 }
 return v=>{
   if(v.length!==f.length || !v.every(Number.isFinite)) throw Error('Incomplete response')
   for(let i=0;i<v.length;i++)power[i]=10**(v[i]/10)
   for(let i=4;i<=312;i++)sm[i]=avg(i,4)
   const ref=median(Array.from(sm.subarray(start,end)))
   let wide=-Infinity,low=-Infinity,hi=-Infinity,thin=-Infinity,local=0,lowHz,hiHz
   let sum=0
   for(let i=4;i<=288;i++){
     if(!weights[i])continue
     const dip=ref-sm[i]
     wide=Math.max(wide,dip*weights[i])
     if(f[i]>=30&&f[i]<=60){
       sum+=sm[i]
       if(dip>low){low=dip;lowHz=f[i]}
     }
     if(f[i]<=60)continue
     if(dip>hi){hi=dip;hiHz=f[i]}
     thin=Math.max(thin,ref-avg(i,2))
     if(dip>=4){
       let l=-Infinity,r=-Infinity
       for(let k=1;k<=24;k++){l=Math.max(l,sm[i-k]);r=Math.max(r,sm[i+k])}
       local=Math.max(local,Math.min(l,r)-sm[i])
     }
   }
   let variance=0
   for(let i=96;i<=192;i++)variance+=(sm[i]-sum/97)**2/97
   const guard=Math.max(hi,thin-2,local-2)
   const score=Math.max(wide,1.25*Math.sqrt(variance),hi*.4)
   return {low,lowHz,hi,hiHz,thin,local,guard,ref,wide,score}
 }
}
// Distances are metres. Coordinates are integer millimetres for deduplication.
export function assessGrid({x,y,z,f,v},sample){
 const nx=x.length,ny=y.length
 if(nx<3||ny<3||v.length!==nx*ny||[x,y].some(a=>a.some((h,i)=>i&&Math.abs(h-a[i-1]-.1)>1e-6)))throw Error('Expected a complete 100 mm grid')
 const grade=grader(f),points=v.map(grade),baseline=median(points.map(p=>p.ref))
 for(const p of points)p.wide=Math.max(p.wide,baseline-p.ref)
 const fine=new Map(),rows=[]
 for(let j=1;j<ny-1;j++)for(let i=1;i<nx-1;i++){
   const a=j*nx+i,p=points[a]
   const cell={x:x[i],y:y[j],zone:0,opacity:0,...p}
   rows.push(cell)
   if(p.wide>=10){
     cell.zone=-1;cell.opacity=.2+.6*clip((p.wide-10)/10);continue
   }
   if(p.score>6||baseline-p.ref>4||p.guard>=8)continue
   if([1,-1,nx,-nx].some(t=>points[a+t].wide>8))continue
   if([-nx,0,nx].some(t=>[-1,0,1].some(u=>points[a+t+u].guard>=10)))continue
   cell.probes=[]
   for(const dx of [-50,0,50])for(const dy of [-50,0,50]){
     if(!dx&&!dy)continue
     const xx=Math.round(x[i]*1000)+dx,yy=Math.round(y[j]*1000)+dy,id=xx+'_'+yy
     fine.set(id,{id,x:xx/1000,y:yy/1000,z});cell.probes.push(id)
   }
 }
 if(fine.size){
   const probes=[...fine.values()],values=sample(probes)
   if(values.length!==probes.length)throw Error('Incomplete 50 mm check')
   values.forEach((v,i)=>{const p=grade(v);fine.set(probes[i].id,Math.max(p.hi,p.thin,p.local))})
 }
 for(const p of rows)if(p.probes){
   p.near=Math.max(...p.probes.map(id=>fine.get(id)));delete p.probes
   if(p.near<10){p.zone=1;p.opacity=.2+.6*clip((6-p.score)/4)*clip((8-p.guard)/3)}
 }
 const avoid=rows.filter(p=>p.zone===-1).length,prefer=rows.filter(p=>p.zone===1).length
 return {rows,stats:{positions:rows.length,avoid,neutral:rows.length-avoid-prefer,prefer,offsets:fine.size,outsideAvoid:1-avoid/rows.length}}
}

