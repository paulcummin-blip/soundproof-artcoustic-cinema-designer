import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import Shell from '../src/components/state/ProjectLoadingShell.jsx';
import Notice from '../src/components/projects/SharedListUnavailableNotice.jsx';

const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));
const words=html=>html.replace(/<[^>]+>/g,'');
for(const phase of ['restoring','still-restoring']) test('just Loading during '+phase,()=>{
 const html=render(Shell,{phase,projectName:'Cinema',lines:[{label:'Room and seating'}],onRetry:()=>{}});
 assert.equal(words(html),'Loading');
 assert.match(html,/role="status"/);
 assert.doesNotMatch(html,/button/);
});
test('offer recovery only when available',()=>{
 const props={phase:'still-restoring',retryAvailable:true};
 assert.equal(words(render(Shell,props)),'Loading');
 assert.match(render(Shell,{...props,onRetry:()=>{}}),/Try again/);
});
for(const stale of [true,false]) test('shared refresh and settled failure, stale='+stale,()=>{
 const props={stale,onRetry:()=>{}};
 assert.equal(words(render(Notice,{...props,retrying:true})),'Loading');
 const html=render(Notice,props);
 assert.match(html,stale?/out of date/:/load shared projects/);
 assert.match(html,/Try again/);
});
