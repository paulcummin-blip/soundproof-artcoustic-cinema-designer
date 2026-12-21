import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {resolve} from 'node:path';
import {beginReportRetry} from '../src/components/library/reportRetry.js';
import {sanitizeExportDiagnostics} from '../base44/shared/systemHealth/exportDiagnostics.js';
import {describeExportTiming} from '../src/components/admin/system-health/exportTimingBrief.js';

const code=buildSync({stdin:{contents:`
export * from './src/components/library/elevationDrawingAssets.js';
export * from './src/components/library/exportDiagnostics.js';
export * from './src/components/library/drawingCaptureRaster.js';`,resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',alias:{'@':resolve('src')}}).outputFiles[0].text;
const mod={exports:{}};
new Function('module','exports',code.replaceAll('record = null;', 'record = null; if (typeof error !== "undefined") console.error(error.message);'))(mod,mod.exports);
const {prepareElevationDrawings,rasteriseDrawingPage,beginExportDiagnostics,readLatestDrawingRun}=mod.exports;
const ids=['front','left','right'].map(x=>'pdf-elevation-'+x);
let encoded, revoked, canvas, fail, markup;
const rect=()=>({width:500,height:300});
const style=()=>({setProperty(){},removeProperty(){}});
function fixture(art='FACE'){
 const pages={};
 const doc={defaultView:{getComputedStyle:()=>({getPropertyValue:k=>k==='stroke-width'?'0.4':''})},
 getElementById:id=>pages[id],createElement:()=>({style:{},setAttribute(){},getBoundingClientRect:rect}),createElementNS:()=>({})};
 for(const id of [...ids,'pdf-other']){
 const root={ownerDocument:doc,outerHTML:'<svg><defs><clipPath/></defs><svg transform="rotate(90)"><image href="'+art+'"/></svg><text/></svg>',
 getBoundingClientRect:rect,querySelectorAll:()=>[{}],replaceWith(img){page.node=img},
 cloneNode(){return {style:style(),content:this.outerHTML,querySelectorAll:()=>[{style:style()}],querySelector:()=>true,insertBefore(face){this.font=face.textContent},getAttribute(){},setAttribute(k,v){this[k]=v}}}};
 const page=pages[id]={id,node:root,ownerDocument:doc,getBoundingClientRect:rect,querySelectorAll:()=>page.node===root?[root]:[]};
 }
 return {doc,pages};
}
function browser(t){
 encoded=revoked=0;fail=false;
 const set=(name,value)=>{const old=globalThis[name];globalThis[name]=value;t.after(()=>{if(old===undefined)delete globalThis[name];else globalThis[name]=old})};
 set('XMLSerializer',class{serializeToString(c){markup=c;return c.content}});
 set('Image',class{set src(v){if(fail)this.onerror();else this.onload()}});
 t.mock.method(URL,'revokeObjectURL',()=>{revoked++});
 set('document',{createElement:()=>canvas={getContext:()=>({fillRect(){},drawImage(){}}),toDataURL(){encoded++;return 'data:image/png;base64,AAAA'}}});
}
const snap=()=>({bodyClass:'client-report-printing',nodeHtml:'a',styles:'b',pageSelector:'section'});
const retry=s=>beginReportRetry(s,ids,{aborted:false});
test('prepare once, 3x, preserve nested markup and font, remove SVG from subsequent drawing pass',async t=>{
 browser(t);const {doc,pages}=fixture();
 const r=await prepareElevationDrawings(doc);
 assert.equal(r.prepared,3);assert.equal(encoded,3);assert.equal(revoked,3);
 assert.equal(canvas.width+canvas.height,0);
 assert.deepEqual(r.drawings.map(x=>[x.rw,x.rh]),ids.map(()=>[1500,900]));
 assert.match(markup.font,/font-face/);assert.match(markup.content,/clipPath.*rotate.*FACE/);
 for(const id of ids){assert.equal(pages[id].querySelectorAll('svg').length,0);assert.equal(await rasteriseDrawingPage(pages[id],pages[id]),0)}
 assert.equal(pages['pdf-other'].querySelectorAll('svg').length,1);
});
test('retry restricted to same snapshot, style and artwork, released on success',async t=>{
 browser(t);const s=snap();
 const run=(art='FACE')=>prepareElevationDrawings(fixture(art).doc,{assets:retry(s).drawings});
 await run();assert.equal((await run()).reused,3);assert.equal(encoded,3);
 assert.equal((await run('BACK')).prepared,3);
 assert.equal(retry({...s}).drawings.size,0);s.styles='changed';assert.equal(retry(s).drawings.size,0);
 await run();retry(s).complete();assert.equal(retry(s).drawings.size,0);
});
test('decode failure keeps original drawings and revokes URLs',async t=>{
 browser(t);fail=true;const {doc,pages}=fixture();assert.equal((await prepareElevationDrawings(doc)).failed,3);
 assert.equal(revoked,3);for(const id of ids)assert.ok(pages[id].node.outerHTML);
});
test('diagnostic path retains drawing timings, through registration, no drawing content',async t=>{
 browser(t);const d=beginExportDiagnostics({});const token=d.begin('drawing_prepare');
 await prepareElevationDrawings(fixture().doc);d.end(token);
 for(const stage of ['clone_style_copy','drawing_raster','upload','register'])d.end(d.begin(stage));
 const data=d.finish();assert.equal(readLatestDrawingRun(),data);
 const safe=sanitizeExportDiagnostics({...data,dr:[...data.dr,{id:'private'}]});
 assert.equal(safe.dr.length,3);const text=describeExportTiming(safe).join(' ');
 assert.match(text,/pdf-elevation-left/);assert.match(text,/registration/);assert.doesNotMatch(text,/FACE|private/);
});
