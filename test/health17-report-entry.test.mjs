import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {transformSync} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const page=fs.readFileSync('src/pages/RP22ClientReport.jsx','utf8');
const start=page.indexOf('export default function RP22ClientReport');
const end=page.indexOf('\n}',start);
assert.ok(start>=0 && end>start,'the report entry component must exist');
const source=page.slice(start,end+2);
const js=transformSync(source,{loader:'jsx',format:'cjs'}).code;
const owner={id:'owner'},recipient={id:'recipient'};
const lease={projectId:'p',status:'editing',designerEntry:'controlled',session:'fixture',fence:3,expiresAt:Date.now()+120000};
function render(user,state,intent={autoStore:true}) {
 let requested;
 const deps={React,useCallback:React.useCallback,useSearchParams:()=>[new URLSearchParams('projectId=p&versionId=v')],
 useConsumedReportActionIntent:()=>({intent,consumed:true}),readRequestedVersionId:()=> 'v',
 useAuth:()=>({user,isLoadingAuth:false}),useEditingControl:(id,opts)=>{requested=id;assert.equal(opts.designerUser,user);return state},
 GenerateClientReport:()=> 'generate',StoredTechnicalReport:()=> 'read',module:{exports:{}}};
 const Page=new Function(...Object.keys(deps),js+';return module.exports.default')(...Object.values(deps));
 return [renderToStaticMarkup(React.createElement(Page)),requested];
}
for(const user of [owner,recipient]){
 test(user.id+' generation acquires the correct project before mounting',()=>{
   assert.deepEqual(render(user,lease),['generate','p']);
   for(const change of [{status:'acquiring'},{status:'in_use'},{session:null},{projectId:'x'},{fence:null},{expiresAt:1},{designerEntry:'unavailable'}]){
     assert.doesNotMatch(render(user,{...lease,...change})[0],/generate/);
   }
 });
 test(user.id+' reading a stored PDF never requests editing',()=>assert.deepEqual(render(user,{}, {exportPdf:true}),['read',null]));
}
test('ordinary owner can generate without a collaborative session',()=>assert.deepEqual(render(owner,{designerEntry:'ordinary'}),['generate','p']));
