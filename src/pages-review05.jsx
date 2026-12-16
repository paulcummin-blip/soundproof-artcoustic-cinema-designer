import {requestPassage,checkPassage} from '../base44/shared/proposalEdit/passageReview.js'
import DesignNotes from './components/proposal/wizard/DesignNotes'
import {readWizardDraft,writeWizardDraft,clearWizardDraft} from './components/proposal/wizard/proposalWizardDraft'
import {unsafeLine,makeBrief,writingBrief} from '../base44/shared/clientBrief.js'
const testProject='6b22d6987dc4534c2da598c4',testVersion='6b22d6996609856e70b1c5f4'
const scope={projectId:testProject,versionId:testVersion}
const readNote=()=>readWizardDraft(scope)?.designRationale||''
const enquiry="Hi, quick one after a site visit. They want a proper family cinema for films on Fridays, but most nights it's a drama on TV after the kids have gone up. They keep rewinding to catch the words and don't want the whole house to hear it. Four of them usually take the back row. Seven seats in total. They have an old projector. Can we keep it? The door opens inwards at the back and they want to keep the left passage clear. I wondered about 5.1.2 and a single sub, just my first thought. I haven't measured the ceiling yet. Would a bigger picture work?\nPrivate dealer note: check margin before quoting."
import React,{useState} from 'react'
import {base44} from '@/api/base44Client'
import {buildWriterInput} from '../base44/shared/proposalWriter/writerInputBuilder.js'
import {buildEditorialBrief} from '../base44/shared/proposalWriter/writerDesignContext.js'
import {buildClarificationAnswers} from '../base44/shared/proposalClarification/clarificationAnswers.js'
import {callWriterProvider} from '../base44/shared/proposalWriter/writerProvider.js'
import {validateWriterOutput} from '../base44/shared/proposalWriter/writerOutputValidator.js'
import {assertWriterInputCarriesNoLiveState} from '../base44/shared/proposalWriter/writerPromptBuilder.js'
const cases=[["6b2185bc4e20ef70086f9ba7","eng:v1:0b531bf1ac66b72f"],["6b21843ae33415c0d441d149","eng:v1:a465acf618ffb90c"],["6b217f8c4cd091590a5f83ed","eng:v1:f3d723bb19254399"]]
const notes=["","","Important they can follow dialogue at normal listening levels in both rows. We wanted a proper cinema experience for films but it will get used regularly for TV as well. Particular attention to the back row.","We've used an acoustically transparent screen so we can place three matching front speakers behind the picture. Four of the seven seats are in the back row, so we've paid particular attention to the output and balance of the front speakers at those positions. We want conversation to feel natural at everyday volume and the change of pace in an action scene to come through."]
const mem=new Map()
export default function Review05(){
 const [state,setState]=useState('Ready'),[out,setOut]=useState([])
 const [noteText,setNote]=useState(readNote),[mail,setMail]=useState(null)
 const change=text=>{setNote(text);const prev=readWizardDraft();if(prev&&!readWizardDraft(scope))return
 if(!text){clearWizardDraft();return}
 if(!unsafeLine(text)&&text.length<=1500)writeWizardDraft({...scope,selectedVersionIds:[testVersion],step:3,designRationale:text})}
 const [result,setResult]=useState(null)
 async function rewrite(){
 try{const s=mem.get(cases[1][0]).gpt_input
 const old=out.find(x=>x.key==='C').copy[0].split('\n')[0]
 const request=requestPassage('personal',old,s.editorial_brief.client_brief,s.evidence_pack.options.map(x=>x.facts),notes[2])
 const start=Date.now()
 const r=await base44.integrations.Core.InvokeLLM(request)
 setResult({old,text:r.text,ms:Date.now()-start,issue:checkPassage(old,r.text)})
 }catch(e){setResult({error:e.message})}}
 async function extract(){const start=Date.now();try{const r=await base44.functions.invoke('manageClientBrief',{action:'interpret',fictional:true,source:enquiry})
 if(!r.data?.additions)throw Error('No interpretation')
 const approved=writingBrief(makeBrief(r.data.additions),{})
 setMail({ms:Date.now()-start,approved,review:r.data.review,writer:buildEditorialBrief({proposal:{client_brief:approved}}).client_brief})
 }catch(e){setMail({failed:String(e.message).slice(0,100)})}}
 async function run(keys){
 try{for(const key of keys){
 const n=key==='K'?2:key==='R'?0:1
 const [id,fp]=cases[n]
 setState('Reading '+key)
 if(!mem.has(id))mem.set(id,await base44.entities.ProposalGeneration.get(id))
 const g=mem.get(id),s=g.gpt_input,pack=s.evidence_pack
 if(g.status!=='valid_generated'||pack.options[0].facts.fingerprints.engineering!==fp)throw Error('Invalid fixture')
 const note=key==='N'?readNote():notes['ABCD'.indexOf(key)]||''
 if(unsafeLine(note))throw Error('Unsafe note');const proposal={client_brief:key==='A'?'':s.editorial_brief.client_brief,metadata:{design_rationale:note}}
 const input=buildWriterInput({pack,designContext:{...s,editorial_brief:buildEditorialBrief({proposal}),clarification_answers:buildClarificationAnswers({proposal})},narrativeSteer:s.narrative_steer})
 assertWriterInputCarriesNoLiveState(input)
 if((input.clarification_answers.design_rationale||'')!==note||!!input.editorial_brief.client_brief!==(key!=='A'))throw Error('Context mismatch')
 setState('Writing '+key)
 let sent=false
 const r=await callWriterProvider({input,model:g.model,invokeLLM:req=>{sent=!note||req.prompt.includes(note.slice(0,22));return base44.integrations.Core.InvokeLLM(req)}})
 if(!r.output)throw Error(r.provider_error||'No draft')
 const v=validateWriterOutput({input,output:r.output})
 const receipt={key,ms:r.duration_ms,model:r.model,sent,fp,pack:pack.pack_fingerprint,input:input.input_fingerprint,valid:v.valid,errors:v.violations?.map(x=>x.detail||x.code).slice(0,6),copy:r.output.sections.filter(x=>['decision_summary','what_stays_same'].includes(x.section)).map(x=>x.text)}
 setOut(old=>[...old,receipt])
 }setState('Done')}catch(e){setState('Stopped '+String(e.message).slice(0,145))}}
 return <details style={{background:'white',padding:10}}><summary>Private editorial replay</summary><div>Replay status {state}</div>
 {['ABCDKRB','ABCD','B','N','KR','K','R'].map(x=><button type="button" style={{padding:8}} key={x} disabled={/Reading|Writing/.test(state)} onClick={()=>run(x)}>Run {x}</button>)}
 {out.some(x=>x.key==='C')&&<button onClick={rewrite}>Test paragraph</button>}{result&&<p>Rewrite05 {JSON.stringify(result)} EndRewrite</p>}
 <div style={{maxWidth:680,padding:16}}><button onClick={extract}>Interpret fictional enquiry</button>
 {mail&&<p>Mail05 {JSON.stringify(mail)} EndMail</p>}
 <DesignNotes rationale={noteText} noteProblem={unsafeLine(noteText)} onChange={change}/>
 <button onClick={()=>setNote(readNote())}>Reopen draft</button> · <button onClick={()=>change('')}>Remove test note</button>
 <p>Saved note length {readNote().length} · Other version {readWizardDraft({...scope,versionId:'alternate'})?.designRationale?.length||0}</p>
 </div>
 {out.map((x,i)=><p style={{maxWidth:650}} key={i}>Receipt05 {JSON.stringify(x)} End05</p>)}</details>
}
