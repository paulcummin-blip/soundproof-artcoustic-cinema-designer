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
 async function run(keys){
 try{for(const key of keys){
 const n=key==='K'?2:key==='R'?0:1
 const [id,fp]=cases[n]
 setState('Reading '+key)
 if(!mem.has(id))mem.set(id,await base44.entities.ProposalGeneration.get(id))
 const g=mem.get(id),s=g.gpt_input,pack=s.evidence_pack
 if(g.status!=='valid_generated'||pack.options[0].facts.fingerprints.engineering!==fp)throw Error('Invalid fixture')
 const note=notes['ABCD'.indexOf(key)]||''
 const proposal={client_brief:key==='A'?'':s.editorial_brief.client_brief,metadata:{design_rationale:note}}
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
 {['ABCD','A','B','C','D','KR','K','R'].map(x=><button type="button" style={{padding:8}} key={x} disabled={/Reading|Writing/.test(state)} onClick={()=>run(x)}>Run {x}</button>)}
 {out.map((x,i)=><p style={{maxWidth:650}} key={i}>Receipt05 {JSON.stringify(x)} End05</p>)}</details>
}
