import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReportFrame, restoreReportDrawingStyles, setReportPaper } from '../src/components/library/reportRasterFidelity.js';

function fake(attrs = {}) {
  const css = new Map();
  return { css, getAttribute:key=>attrs[key]??null,
    style: { setProperty:(k,v)=>css.set(k,v), removeProperty:k=>css.delete(k) } };
}

test('WebKit zoom must not replace the actual seat coordinates or size', () => {
  for (const zoom of [0.75, 0.85, 1, 1.25]) {
    const circle = fake({cx:'217.142857',cy:'360',r:'11.2'});
    for (const [k,v] of [['cx',217.142857],['cy',360],['r',11.2]]) circle.css.set(k,v/zoom+'px');
    circle.css.set('transform','rotate(90deg)');
    restoreReportDrawingStyles(circle, []);
    assert.deepEqual([...circle.css],[['transform','rotate(90deg)']]);
    assert.equal(circle.getAttribute('cx'),'217.142857');
  }
});

test('SVG room bounds cannot be overridden by copied logical sizes', () => {
  const rect = fake({x:'12',y:'-10',width:'500',height:'600'});
  for (const k of ['width','height','x','y','inline-size','block-size']) rect.css.set(k,'800px');
  restoreReportDrawingStyles(rect, []);
  assert.equal(rect.css.size,0);
});

test('authored styles and percentages survive, numeric label size uses the SVG', () => {
  const node = fake({'data-report-geometry':'0',x:'25',width:'50%','font-size':'12'});
  node.css.set('width','180px');
  node.css.set('font-size','16px');
  restoreReportDrawingStyles(node,[new Map([['x',['35px','']]])]);
  assert.deepEqual([...node.css],[['width','180px'],['x','35px']]);
});

test('both the cover and percentage-width appendix use the print width', () => {
  const doc = {body:fake(),documentElement:fake()};
  setReportPaper(doc,186);
  for (const n of Object.values(doc)) assert.equal(n.css.get('width'),'186mm');
});

test('a valid original frame cannot authorise an enlarged, shrunken or stretched clone', () => {
  const source={offsetWidth:703,offsetHeight:1024};
  const box=(width,height)=>({getBoundingClientRect:()=>({width,height})});
  checkReportFrame(box(702.98,1024.25),source);
  for (const b of [box(938,1366),box(1248,1371),box(527,768),box(703,1366),box(0,0)])
    assert.throws(()=>checkReportFrame(b,source),/scale changed/);
});


import { normaliseCapturePresentation } from '../src/components/library/captureGeometry.js';

test('the Speaker Design clone clears scaled page coordinates at the 178 mm schedule width', () => {
  const doc = {body:fake(),documentElement:fake(), defaultView:{getComputedStyle:n=>Object.fromEntries(n.css)}};
  doc.body.ownerDocument = doc.documentElement.ownerDocument = doc;
  doc.body.parentElement = doc.documentElement;
  doc.body.css.set('transform','scale(1.3333333)');
  const page = {parentElement:doc.body,offsetWidth:673,offsetHeight:403,
    getBoundingClientRect:()=>({width:doc.body.css.get('transform')==='none'?673:897,height:403})};
  doc.querySelectorAll = ()=>[page];
  assert.throws(()=>checkReportFrame(page), /scale changed/);
  normaliseCapturePresentation(doc,'.speaker-design-page');
  setReportPaper(doc,178);
  checkReportFrame(page);
  assert.equal(doc.body.css.get('width'),'178mm');
});
