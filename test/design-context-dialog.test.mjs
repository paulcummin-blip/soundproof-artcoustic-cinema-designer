import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transformSync} from 'esbuild';
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
const require=createRequire(import.meta.url);

async function loadDialog(){
let source=await fs.readFile('src/components/adi/designContext/DesignContextDialog.jsx','utf8');
source=source.replace("import React from 'react';","import React from "+JSON.stringify(pathToFileURL(require.resolve('react')).href)+";");
source=source.replace(/import \{[\s\S]*?\} from '@\/components\/ui\/dialog';/,"const Plain=({children})=>React.createElement('div',null,children); const Dialog=Plain,DialogContent=Plain,DialogHeader=Plain,DialogTitle=Plain,DialogDescription=Plain,DialogFooter=Plain;");
source=source.replace(/import \{[^}]*\} from 'lucide-react';/,"const ChevronRight=()=>null;");
source=source.replace(/import \{[\s\S]*?\} from '@\/components\/report\/typography\/reportTypography';/,"const FONT_HEADING='test',FONT_BODY='test';");
const compiled=transformSync(source,{loader:'jsx',format:'esm'}).code;
return (await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'))).default;
}

const question={question_id:'seating',question:'Is there a reason for the space behind the seating?',area:'seating',decision_fingerprint:'fp'};
const text=n=>n.children.filter(c=>typeof c==='string').join('');

test('shows one concise question, one optional answer, discreet notes, and only Skip and Create Report',async()=>{
const Dialog=await loadDialog();let view;
await act(async()=>{view=Renderer.create(React.createElement(Dialog,{open:true,questions:[question],savedItems:[]}));});
const buttons=view.root.findAllByType('button').map(text);
assert.deepEqual(buttons,['Add design notes','Skip','Create Report']);
assert.equal(view.root.findAllByType('textarea').length,1,'notes stay hidden until asked for');
assert.equal(view.root.findAllByType('input').length,0,'no checkboxes');
assert.equal(view.root.findAll(n=>n.type==='label').length,1,'the question is the only label');
await act(async()=>view.unmount());
});

test('only the first of several questions is shown',async()=>{
const Dialog=await loadDialog();let view;
await act(async()=>{view=Renderer.create(React.createElement(Dialog,{open:true,questions:[question,{...question,question_id:'other',question:'Another?'}],savedItems:[]}));});
assert.equal(view.root.findAllByType('textarea').length,1);
assert.equal(view.root.findAll(n=>n.type==='label').length,1);
await act(async()=>view.unmount());
});

test('Create Report submits the typed answer and notes; Skip submits nothing',async()=>{
const Dialog=await loadDialog();let view,submitted,notes,skipped=0;
const props={open:true,questions:[question],savedItems:[],onProceed:(r,n)=>{submitted=r;notes=n;},onSkip:()=>{skipped+=1;}};
await act(async()=>{view=Renderer.create(React.createElement(Dialog,props));});
const button=name=>view.root.findAllByType('button').find(n=>text(n)===name);
const answer=()=>view.root.findByProps({id:'design-context-answer'});
await act(async()=>answer().props.onChange({target:{value:'Reserve space for a bar.'}}));
await act(async()=>button('Add design notes').props.onClick());
const noteField=view.root.findByProps({'aria-label':'Design notes'});
await act(async()=>noteField.props.onChange({target:{value:'Client hosts film nights.'}}));
await act(async()=>button('Create Report').props.onClick());
assert.equal(submitted[0].status,'answered');assert.equal(submitted[0].answer,'Reserve space for a bar.');assert.equal(notes,'Client hosts film nights.');
await act(async()=>button('Skip').props.onClick());
assert.equal(skipped,1,'Skip is a separate action');
await act(async()=>view.unmount());
});

test('an empty answer is never recorded as an answer, and no reason is never invented',async()=>{
const Dialog=await loadDialog();let view,submitted;
const props={open:true,questions:[question],savedItems:[{question_id:'seating',status:'no_reason',answer:null}],onProceed:r=>{submitted=r;}};
await act(async()=>{view=Renderer.create(React.createElement(Dialog,props));});
await act(async()=>view.root.findAllByType('button').find(n=>text(n)==='Create Report').props.onClick());
assert.equal(submitted[0].status,'unanswered','a saved no-reason is not carried forward on the designer\'s behalf');
assert.equal(submitted[0].answer,'');
await act(async()=>view.unmount());
});

test('a saved answer for a changed design is shown for review; existing notes stay visible',async()=>{
const Dialog=await loadDialog();let view;
const props={open:true,questions:[question],projectContext:'Family use.',savedItems:[{question_id:'seating',status:'answered',answer:'A bar sits behind.',needs_reconfirmation:true}]};
await act(async()=>{view=Renderer.create(React.createElement(Dialog,props));});
assert.equal(view.root.findByProps({id:'design-context-answer'}).props.value,'A bar sits behind.');
assert.equal(view.root.findByProps({'aria-label':'Design notes'}).props.value,'Family use.','saved notes are never hidden');
await act(async()=>view.unmount());
});

test('typed edits survive a failed save; errors are plain; retry resubmits the same answer; saving locks the form',async()=>{
const Dialog=await loadDialog();let view,submitted;
const props={open:true,questions:[question],savedItems:[],onProceed:rows=>submitted=rows};
await act(async()=>{view=Renderer.create(React.createElement(Dialog,props));});
const answer=()=>view.root.findByProps({id:'design-context-answer'});
await act(async()=>answer().props.onChange({target:{value:'Reserve space for a bar.'}}));
await act(async()=>view.update(React.createElement(Dialog,{...props,isSaving:true})));
assert.equal(view.root.findByType('fieldset').props.disabled,true);
await act(async()=>view.update(React.createElement(Dialog,{...props,error:'Request failed with status code 500'})));
assert.equal(view.root.findByProps({role:'alert'}).children.join(''),'We couldn’t confirm your answers were saved.');
assert.equal(answer().props.value,'Reserve space for a bar.','failed save retains typed answer');
await act(async()=>view.root.findAllByType('button').find(n=>text(n)==='Try again').props.onClick());
assert.equal(submitted[0].answer,'Reserve space for a bar.');
await act(async()=>view.unmount());
});

test('a failed question load offers Cancel and Try again, not Skip',async()=>{
const Dialog=await loadDialog();let view;
await act(async()=>{view=Renderer.create(React.createElement(Dialog,{open:true,questions:[],savedItems:[],error:'We couldn’t load the questions.'}));});
assert.deepEqual(view.root.findAllByType('button').map(text),['Cancel','Try again']);
await act(async()=>view.unmount());
});